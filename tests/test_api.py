"""Cross-role API regression tests. Test fixtures always run in a temporary database."""
from concurrent.futures import ThreadPoolExecutor
import base64
import hashlib
import hmac
import json
import unittest
from support import Server, STUDENT, TEACHER, ADMIN, INITIAL, CHANGED, future, next_day

class Workflows(unittest.TestCase):
    def setUp(self):
        self.s = self.enter_server()
        self.student = self.s.login(STUDENT)
        self.teacher = self.s.login(TEACHER)
        self.admin = self.s.login(ADMIN)

    def enter_server(self):
        s = Server()
        self.addCleanup(s.__exit__,None,None,None)
        return s.start()

    def get(self, path, token=None, status=200, code=None):
        return self.s.expect("GET",path,token=token or self.student,status=status,code=code)

    def write(self,path,body=None,token=None,status=200,code=None,method="POST"):
        return self.s.expect(method,path,body or {},token or self.student,status,code)

    def leave(self):
        return self.write("leaves",{"leaveType":"事假","startTime":future(4)+" 08:00",
            "endTime":future(4)+" 12:00","reason":"测试关联课程","scheduleIds":[2,3]})["leaveId"]

    def test_session_profile_and_jwt(self):
        parts=self.student.split(".");self.assertEqual(len(parts),3)
        secret=self.s.one("SELECT value FROM t_system_config WHERE key='jwtSecret'")
        signature=hmac.new(secret.encode(),".".join(parts[:2]).encode(),hashlib.sha256).digest()
        self.assertEqual(parts[2],base64.urlsafe_b64encode(signature).decode().rstrip("="))
        payload=json.loads(base64.urlsafe_b64decode(parts[1]+"==="));self.assertEqual(payload["exp"]-payload["iat"],28800)
        saved=self.s.one("SELECT password_hash FROM t_user WHERE username=?",(STUDENT,));salt,digest=saved.split("$")
        self.assertEqual(digest,hashlib.pbkdf2_hmac("sha256",CHANGED.encode(),salt.encode(),12000).hex())
        old=self.s.login(STUDENT,CHANGED)
        self.write("users/me",{"phone":"13812345678","email":"class@example.edu"},method="PUT")
        self.assertEqual(self.get("users/me")["email"],"class@example.edu")
        self.write("users/me",{"phone":"123"},status=400,code=40001,method="PUT")
        self.write("users/me/password",{"oldPassword":CHANGED,"newPassword":"Revised-123"},method="PUT")
        self.get("dashboard",old,401,10004)
        self.get("dashboard")
        self.write("auth/logout");self.get("dashboard",status=401,code=10004)

    def test_role_and_first_password_gate(self):
        self.get("admin/users",status=403,code=40003)
        self.write("approvals/L1/approve",status=403,code=40003)
        self.get("teacher/students",status=403,code=40003)
        other=self.s.login("2023080909002",change=False)
        self.get("dashboard",other,403,10005)
        self.assertTrue(self.get("bootstrap",other)["user"]["mustChangePassword"])
        self.s.expect("GET","dashboard",status=401,code=10004)
        self.assertGreater(self.get("admin/logs?result="+self.quoted("失败"),self.admin)["total"],0)

    @staticmethod
    def quoted(value):
        from urllib.parse import quote
        return quote(value)

    def test_personnel_and_password_reset(self):
        def add(): return self.write("admin/users",{"name":"接口学生","number":"2026000111","role":"student","departmentId":1,"classId":1},self.admin)
        u=add()["user"];uid=u["id"];self.assertTrue(u["mustChangePassword"])
        self.write("admin/users",{"name":"重名","number":u["number"],"role":"student"},self.admin,409,40004)
        self.write("admin/users/"+str(uid),{"name":"接口学生甲","classId":2,"studentStatus":"SUSPENDED"},self.admin,method="PUT")
        self.assertEqual(self.get("admin/users/"+str(uid),self.admin)["classId"],2)
        t=self.s.login(u["number"]);self.write("enrollments",{"scheduleId":1},t,409,40004)
        self.write(f"admin/users/{uid}/disable",token=self.admin);self.get("dashboard",t,401,10004)
        self.write("auth/login",{"username":u["number"],"password":CHANGED},status=403,code=10002)
        self.write(f"admin/users/{uid}/enable",token=self.admin);self.write(f"admin/users/{uid}/reset-password",token=self.admin)
        new=self.s.login(u["number"],change=False);self.assertTrue(self.get("users/me",new)["mustChangePassword"])

    def test_teaching_scope_and_leave_approval(self):
        lid=self.leave()
        self.assertIn(lid,[x["id"] for x in self.get("teacher/leaves?read=0",self.teacher)["items"]])
        rows=self.get("teacher/leaves?keyword="+self.quoted("林知远"),self.teacher)["items"]
        self.assertEqual(rows[0]["courses"],"数据结构与算法")
        self.write("teacher/leaves/"+lid+"/read",token=self.teacher)
        self.assertNotIn(lid,[x["id"] for x in self.get("teacher/leaves?read=0",self.teacher)["items"]])
        other=self.s.login("2023080909004");self.get("leaves/"+lid,other,403,40003)
        self.write("approvals/"+lid+"/reject",token=self.admin,status=400,code=40001)
        self.write("approvals/"+lid+"/approve",{"comment":"批准外出"},self.admin)
        self.assertEqual(self.get("leaves/"+lid)["approvalComment"],"批准外出")
        self.assertIn(lid,self.get("notices?filter=unread")["items"][0]["content"])
        self.write("approvals/"+lid+"/approve",token=self.admin,status=409,code=40004)

    def test_reservation_recheck_and_decision_race(self):
        b={"room":"C301","useDate":next_day(7),"slot":"3-4","people":4,"purpose":"教研活动"}
        rid=self.write("reservations",b,self.teacher)["reservationId"]
        self.write(f"reservations/{rid}",{"purpose":"研讨修改","peopleCount":5},self.teacher,method="PUT")
        self.write("admin/classrooms/3/status",{"status":"MAINTENANCE"},self.admin)
        self.write("approvals/"+rid+"/approve",token=self.admin,status=409,code=40004)
        self.write("admin/classrooms/3/status",{"status":"NORMAL"},self.admin)
        with ThreadPoolExecutor(2) as pool:
            statuses=sorted(pool.map(lambda _:self.s.call("POST","approvals/"+rid+"/approve",{},self.admin)[0],range(2)))
        self.assertEqual(statuses,[200,409])
        self.assertEqual([l["action"] for l in self.get("reservations/"+rid,self.teacher)["history"]],["提交","修改","通过"])
        self.assertEqual(self.s.one("SELECT count(*) FROM t_approval_record WHERE request_id=?",(rid,)),1)

    def test_schedule_change_and_stale_version(self):
        b={"scheduleId":1,"changeType":"both","newWeekday":7,"newPeriodStart":3,"newPeriodEnd":4,"newClassroomId":3,"reason":"教学研讨"}
        cid=self.write("schedule-changes",b,self.teacher)["changeId"];self.assertTrue(cid.startswith("S"))
        self.assertIn(cid,[r["id"] for r in self.get("approvals/pending",self.admin)["items"]])
        self.write("approvals/"+cid+"/approve",token=self.admin)
        self.assertEqual(self.s.sql("SELECT weekday,period_start,classroom_id FROM t_course_schedule WHERE schedule_id=1"),[(7,3,3)])
        b["newWeekday"]=6;cid2=self.write("schedule-changes",b,self.teacher)["changeId"]
        self.write("admin/schedules",{"scheduleId":1,"weekday":5,"periodStart":7,"periodEnd":8},self.admin)
        self.write("approvals/"+cid2+"/approve",token=self.admin,status=409,code=40004)
        self.write("approvals/"+cid2+"/reject",{"comment":"原安排已更新"},self.admin)
        self.write("schedule-changes",{**b,"scheduleId":3},self.teacher,403,40003)

    def test_concurrent_last_seat(self):
        self.s.sql("UPDATE t_course SET capacity=enrolled_count+1 WHERE course_id=1")
        other=self.s.login("2023080909004")
        with ThreadPoolExecutor(2) as pool:
            responses=list(pool.map(lambda t:self.s.call("POST","enrollments",{"scheduleId":1},t),[self.student,other]))
        self.assertEqual(sorted(x[0] for x in responses),[200,409]);self.assertEqual(self.s.one("SELECT capacity-enrolled_count FROM t_course WHERE course_id=1"),0)

    def test_notice_lifecycle(self):
        self.write("notices",{"title":"全校","content":"测试","scopeType":"all"},self.teacher,403,40003)
        self.write("notices",{"title":"外课","content":"测试","scopeType":"course","scopeValue":3},self.teacher,403,40003)
        b={"title":"课程阅读","content":"周二作业安排","scopeType":"course","scopeValue":2}
        n=self.write("notices",b,self.teacher);nid=n["noticeId"];self.assertEqual(n["receiverCount"],3)
        self.write("notices/"+nid+"/read");self.write("notices/"+nid+"/read")
        self.assertEqual(self.get("notices/"+nid+"/receipts",self.teacher)["readCount"],1)
        self.get("notices/"+nid+"/receipts",status=403,code=40003)
        outside=self.s.login("2023080909003");self.write("notices/"+nid+"/read",token=outside,status=403,code=40003)
        self.s.sql("UPDATE t_notice SET deadline=datetime('now','localtime','-1 minute') WHERE notice_id=?",(nid,))
        self.write("notices/"+nid+"/withdraw",token=self.teacher,status=409,code=40004)
        self.write("notices/"+nid+"/withdraw",token=self.admin)
        self.assertNotIn(nid,[x["id"] for x in self.get("notices")["items"]])
        n=self.write("notices",{**b,"publishTime":future(1)+" 08:00"},self.teacher)
        self.assertNotIn(n["noticeId"],[x["id"] for x in self.get("notices")["items"]])

    def test_catalog_conflicts_search_and_paging(self):
        room=self.write("admin/classrooms",{"roomNo":"Z999","building":"测试楼","capacity":35,"roomType":"机房"},self.admin)["classroomId"]
        c=self.write("admin/courses",{"courseNo":"Q101","courseName":"接口实验","teacherId":1,"credit":1,"capacity":20,
            "enrollStart":future(-1)+" 00:00","enrollEnd":future(10)+" 22:00"},self.admin)["courseId"]
        details={"courseId":c,"classroomId":room,"weekday":1,"periodStart":1,"periodEnd":2,"weeks":"1-6"}
        self.write("admin/schedules",details,self.admin,409,40004)
        s=self.write("admin/schedules",{**details,"weekday":7},self.admin)["scheduleId"]
        self.assertIn("接口实验",[x["title"] for x in self.get("search?keyword="+self.quoted("接口实验"))["items"]])
        self.assertEqual(self.get("admin/courses?page_size=1&page=2&sort=courseNo",self.admin)["page"],2)
        self.write("admin/courses/1",{"capacity":1},self.admin,409,40004,method="PUT")
        self.write("admin/courses/1",token=self.admin,status=409,code=40004,method="DELETE")
        self.write("admin/classrooms/"+str(room),token=self.admin,status=409,code=40004,method="DELETE")
        self.write("admin/courses/"+str(c),token=self.admin,method="DELETE")
        self.write("admin/classrooms/"+str(room),token=self.admin,method="DELETE")
        self.assertEqual(self.s.sql("PRAGMA foreign_key_check"),[])

    def test_settings_backup_restore_and_clear(self):
        original=self.get("admin/settings",self.admin)
        backup=self.write("admin/settings/backup",token=self.admin)["filename"]
        self.write("admin/settings",{"semester":"校历测试","termStart":original["termStart"]},self.admin,method="PUT")
        self.write("admin/settings/restore",{"filename":backup},self.admin,400,40001)
        self.write("admin/settings/restore",{"filename":backup,"confirm":True},self.admin)
        self.get("dashboard",self.admin,401,10004)
        self.admin=self.s.login(ADMIN,CHANGED)
        new=self.get("admin/settings",self.admin);self.assertEqual(new["semester"],original["semester"])
        self.assertEqual(self.s.one("PRAGMA journal_mode"),"wal")
        self.assertTrue(any(r["kind"]=="恢复前自动备份" for r in new["backups"]))
        custom=self.write("admin/users",{"role":"student","name":"需保留","number":"keep0001","classId":1,"departmentId":1},self.admin)["user"]
        self.write("admin/settings/clear-demo",{},self.admin,400,40001)
        self.write("admin/settings/clear-demo",{"confirm":True},self.admin)
        self.assertEqual(self.get("admin/users/"+str(custom["id"]),self.admin)["name"],"需保留")
        self.assertEqual(self.s.sql("PRAGMA foreign_key_check"),[])
        self.assertEqual(self.s.one("SELECT count(*) FROM t_notice WHERE demo=1"),0)

    def test_restart_and_storage(self):
        lid=self.leave();tokens={self.student}
        for _ in range(4):
            self.s.stop();self.s.start();tok=self.s.login(STUDENT,CHANGED);tokens.add(tok)
            self.assertEqual(self.get("leaves/"+lid,tok)["status"],"PENDING")
        self.assertEqual(len(tokens),5)
        self.assertEqual(self.s.one("PRAGMA journal_mode"),"wal")
        self.assertEqual(self.s.one("SELECT count(*) FROM sqlite_master WHERE type='table' AND name LIKE 't_%'"),24)

    def test_login_rate_limit(self):
        # setUp has already made three successful login attempts from this address.
        for _ in range(27): self.s.expect("POST","auth/login",{"username":"unknown","password":"wrong"},status=401,code=10001)
        self.s.expect("POST","auth/login",{"username":STUDENT,"password":CHANGED},status=429,code=40029)

if __name__=="__main__":unittest.main(verbosity=2)

