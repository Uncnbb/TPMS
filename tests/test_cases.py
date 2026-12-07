"""Executable cases TC-W-01..44 and TC-H-01..35 from the supplied test design."""
from support import Server, STUDENT, TEACHER, ADMIN, INITIAL, future, next_day
from datetime import datetime
import sys
import time
import traceback

def login_case(s, condition):
    who, pw, status, code = STUDENT, INITIAL, 200, 0
    if condition == "missing": who,status,code="2099000000000",401,10001
    elif condition == "locked":
        who,status,code=TEACHER,423,10003
        s.sql("UPDATE t_user SET locked_until=? WHERE username=?", (int(time.time())+600,who))
    elif condition == "disabled":
        who,status,code=ADMIN,403,10002
        s.sql("UPDATE t_user SET status='DISABLED' WHERE username=?", (who,))
    elif condition == "wrong": pw,status,code="654321",401,10001
    elif condition == "fifth":
        pw,status,code="654321",423,10003
        for _ in range(4): s.expect("POST","auth/login",{"account":who,"password":pw},status=401,code=10001)
    elif condition == "empty-account": who,status,code="",400,40001
    elif condition == "empty-password": pw,status,code="",400,40001
    elif condition == "short": pw,status,code="abcde",401,10001
    elif condition == "six": who,pw,status,code=TEACHER,"abcdef",401,10001
    elif condition == "long": who,status,code="A"*33,401,10001
    reply = s.expect("POST","auth/login",{"username":who,"password":pw},status=status,code=code)
    if status == 200:
        assert reply["user"]["mustChangePassword"] is True and reply["token"] and reply["serverTime"]
    if condition == "wrong": assert s.one("SELECT fail_count FROM t_user WHERE username=?",(who,)) == 1
    if condition == "fifth":
        count, until = s.sql("SELECT fail_count,locked_until FROM t_user WHERE username=?",(who,))[0]
        assert count == 0 and 597 <= until-time.time() <= 601
    if condition in ("wrong","missing","short","long"): assert reply["message"]=="账号或密码错误"

def enroll_case(s, condition):
    token=s.login(STUDENT)
    schedule,status,code=1,200,0
    if condition == "suspended":
        s.sql("UPDATE t_student SET school_status='SUSPENDED' WHERE student_id=1")
        status,code=409,40004
    elif condition == "missing": schedule,status,code=9999,404,40002
    elif condition == "zero": schedule,status,code=0,400,40001
    elif condition == "closed":
        s.sql("UPDATE t_course SET status='CLOSED' WHERE course_id=1");status,code=409,40004
    elif condition == "early":
        s.sql("UPDATE t_course SET enroll_start=datetime('now','localtime','+1 minute') WHERE course_id=1");status,code=409,40004
    elif condition == "window-start":s.sql("UPDATE t_course SET enroll_start=datetime('now','localtime') WHERE course_id=1")
    elif condition == "one-seat":s.sql("UPDATE t_course SET capacity=enrolled_count+1 WHERE course_id=1")
    elif condition == "full":
        s.sql("UPDATE t_course SET capacity=enrolled_count WHERE course_id=1");status,code=409,40004
    elif condition in ("overlap","adjacent"):
        s.sql("UPDATE t_course_schedule SET weekday=2,period_start=?,period_end=? WHERE schedule_id=1",(3,4) if condition=="overlap" else (1,2))
        if condition == "overlap":status,code=409,40004
    post=lambda: s.expect("POST","enrollments",{"scheduleId":schedule},token,status,code)
    before=s.one("SELECT enrolled_count FROM t_course WHERE course_id=1")
    reply=post()
    if status==200:
        eid=reply["enrollmentId"]
        if condition == "duplicate": assert post()["enrollmentId"]==eid
        if condition == "reselect":
            s.expect("POST","enrollments/drop",{"enrollmentId":eid},token)
            assert s.one("SELECT enrolled_count FROM t_course WHERE course_id=1")==before
            assert post()["enrollmentId"]==eid
        assert s.one("SELECT enrolled_count FROM t_course WHERE course_id=1")==before+1
        assert s.one("SELECT count(*) FROM t_audit_log WHERE user_id=1 AND action='选课'")>=1
        if condition=="one-seat":assert s.one("SELECT capacity-enrolled_count FROM t_course WHERE course_id=1")==0
    else:
        messages={"full":"课程名额已满","suspended":"当前学籍状态不允许选课","early":"选课尚未开始","overlap":"时间冲突","closed":"课程未开放选课","missing":"排课记录不存在"}
        if condition in messages: assert messages[condition] in reply["message"]
        assert s.one("SELECT enrolled_count FROM t_course WHERE course_id=1")==before

def reserve_case(s, condition):
    token=s.login(TEACHER)
    b={"room":"C301","useDate":next_day(3),"periodStart":3,"periodEnd":4,"purpose":"教研活动","peopleCount":20}
    status,code=200,0
    if condition=="zero":b.update(periodStart=0,periodEnd=0);status,code=400,40001
    elif condition=="eleven":b["periodStart"]=11;status,code=400,40001
    elif condition=="past":b["useDate"]=future(-1);status,code=400,40001
    elif condition=="empty":b.update(purpose="",peopleCount=0);status,code=400,40001
    elif condition=="maintenance":
        s.sql("UPDATE t_classroom SET status='MAINTENANCE' WHERE room_no='C301'");status,code=409,40004
    elif condition=="too-many":b["peopleCount"]=31;status,code=409,40004
    elif condition=="missing":b["room"]="NOT-A-ROOM";status,code=404,40002
    elif condition=="scheduled":
        # Put week 1 on the Monday of the test week, so this remains valid across semester boundaries.
        s.sql("UPDATE t_course SET term_start=date(?,'-2 days') WHERE course_id=1",(b["useDate"],))
        s.sql("UPDATE t_course_schedule SET weekday=3,period_start=3,period_end=4,classroom_id=3 WHERE schedule_id=1")
        status,code=409,40004
    elif condition=="occupied":s.expect("POST","reservations",b,token);status,code=409,40004
    reply=s.expect("POST","reservations",b,token,status,code)
    if status==200:
        rid=reply["reservationId"];assert rid.startswith("R")
        assert s.one("SELECT status FROM t_classroom_reservation WHERE reservation_id=?",(rid,))=="PENDING"
        assert s.one("SELECT action FROM t_reservation_log WHERE reservation_id=?",(rid,))=="提交"

def leave_case(s, condition):
    tok=s.login(STUDENT);day=future(3)
    b={"leaveType":"事假","reason":"参加家庭事务","startTime":day+" 08:00","endTime":day+" 17:00","scheduleIds":[2,3]}
    status,code=200,0
    if condition=="sick":b.update(leaveType="病假",scheduleIds=[2])
    elif condition=="official":b.update(leaveType="公假",scheduleIds=[2])
    elif condition=="equal":b["endTime"]=b["startTime"];status,code=400,40001
    elif condition=="past":b.update(startTime=future(-1)+" 08:00",endTime=future(-1)+" 17:00");status,code=400,40001
    elif condition=="no-reason":b["reason"]="";status,code=400,40001
    elif condition=="no-courses":b["scheduleIds"]=[];status,code=400,40001
    elif condition=="other-course":b["scheduleIds"]=[1];status,code=400,40001
    elif condition=="overlap":s.expect("POST","leaves",b,tok);status,code=409,40004
    elif condition=="custom":b["leaveType"]="婚假"
    reply=s.expect("POST","leaves",b,tok,status,code)
    if status==200:
        lid=reply["leaveId"];assert lid.startswith("L")
        assert s.one("SELECT leave_type FROM t_leave_request WHERE leave_id=?",(lid,))==b["leaveType"]
        if condition=="cancel":
            s.expect("POST","leaves/"+lid+"/cancel",{},tok)
            assert s.one("SELECT status FROM t_leave_request WHERE leave_id=?",(lid,))=="CANCELLED"
            lid=s.expect("POST","leaves",b,tok)["leaveId"]
            admin=s.login(ADMIN);s.expect("POST","approvals/"+lid+"/approve",{},admin)
            s.expect("POST","leaves/"+lid+"/cancel",{},tok,409,40004)

W_LOGIN=["ok","missing","locked","disabled","wrong","fifth"]*2
W_ENROLL=["ok","suspended","missing","closed","early","duplicate","full","overlap","ok","suspended","missing","closed","early","duplicate","full","adjacent"]
W_ROOM=["ok","zero","past","empty","maintenance","too-many","scheduled","occupied","ok","eleven","past","empty","missing","too-many","scheduled","occupied"]
H_LOGIN=["ok","missing","wrong","fifth","locked","disabled","empty-account","empty-password","short","six","long","ok"]
H_ENROLL=["ok","missing","zero","suspended","closed","early","window-start","one-seat","full","duplicate","overlap","reselect"]
H_LEAVE=["ok","sick","official","equal","past","no-reason","no-courses","other-course","overlap","custom","cancel"]

if __name__=="__main__":
    passed=failed=0
    suites=[("W",[(login_case,W_LOGIN),(enroll_case,W_ENROLL),(reserve_case,W_ROOM)]),
            ("H",[(login_case,H_LOGIN),(enroll_case,H_ENROLL),(leave_case,H_LEAVE)])]
    for prefix,sections in suites:
        no=0
        for function,cases in sections:
            for condition in cases:
                no+=1;name=f"TC-{prefix}-{no:02d}"
                try:
                    with Server() as server:function(server,condition)
                    print("PASS",name,condition,flush=True);passed+=1
                except Exception:
                    print("FAIL",name,condition,flush=True);traceback.print_exc();failed+=1
    print(f"TOTAL {passed} PASS / {failed} FAIL")
    sys.exit(bool(failed))

