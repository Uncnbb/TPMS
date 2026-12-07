#include "tpms.h"
#include <cmath>
namespace tpms {
J checked_slot(const J &b, const string &first, const string &last) {
    int a = num(b, first), z = num(b, last);
    if (!a && !z && !str(b, "slot").empty()) {
        string s = str(b, "slot");
        auto sep = s.find('-');
        if (sep != string::npos) {
            a = integer(s.substr(0, sep));
            z = integer(s.substr(sep + 1));
        }
    }
    if (a < 1 || z < a || z > 10)
        bad("节次范围不合法（1-2 至 9-10）");
    return {{"periodStart", a}, {"periodEnd", z}};
}
J resolve_room(Db &d, const string &v) {
    auto room = d.one("SELECT * FROM v_room WHERE classroomId=? OR roomNo=?", {v, v});
    if (room.is_null())
        missing("教室不存在");
    return room;
}
void check_room_date(Db &d, int room, const string &date, int a, int z, const string &exclude) {
    auto course = d.one("SELECT courseName FROM v_schedule WHERE classroomId=? AND periodStart<=? AND "
                        "periodEnd>=? AND on_day(?,termStart,weeks,weekday) LIMIT 1",
                        {room, z, a, date});
    if (!course.is_null())
        conflict("所选时间与课程《" + str(course, "courseName") + "》排课冲突，请选择其他时间");
    if (d.count(
            "SELECT count(*) FROM t_classroom_reservation WHERE classroom_id=? AND use_date=? AND "
            "period_start<=? AND period_end>=? AND status IN ('PENDING','APPROVED') AND reservation_id<>?",
            {room, date, z, a, exclude}))
        conflict("所选时间段已被其他借用申请占用");
}
void check_schedule(Db &d, const J &s, int exclude) {
    auto room = resolve_room(d, str(s, "classroomId"));
    if (str(room, "status") != "NORMAL")
        conflict("所选教室已停用");
    auto slot = checked_slot(s);
    int day = num(s, "weekday");
    if (day < 1 || day > 7)
        bad("星期须在 1 至 7 之间");
    weeks_mask(str(s, "weeks"));
    Args params = {exclude,        day,        slot["periodEnd"], slot["periodStart"],
                   s["termStart"], s["weeks"], s["teacherId"],    s["classroomId"],
                   s["courseId"]};
    auto clash = d.one("SELECT courseName FROM v_schedule WHERE scheduleId<>? AND weekday=? AND "
                       "periodStart<=? AND periodEnd>=? AND overlap_weeks(termStart,weeks,?,?)"
                       " AND (teacherId=? OR classroomId=? OR courseId=?) LIMIT 1",
                       params);
    if (!clash.is_null())
        conflict("教师、课程或教室与《" + str(clash, "courseName") + "》的排课冲突");
    if (d.count(
            "SELECT count(*) FROM t_classroom_reservation WHERE classroom_id=? AND period_start<=? AND "
            "period_end>=? AND status IN('PENDING','APPROVED') AND on_day(use_date,?,?,?)",
            {s["classroomId"], slot["periodEnd"], slot["periodStart"], s["termStart"], s["weeks"], day}))
        conflict("教室在拟排课时段已有借用申请");
    if (exclude &&
        d.count("SELECT count(*) FROM t_enrollment me JOIN t_enrollment other ON "
                "other.student_id=me.student_id AND other.schedule_id<>me.schedule_id"
                " JOIN v_schedule x ON x.scheduleId=other.schedule_id WHERE me.schedule_id=? AND "
                "me.status='ENROLLED' AND other.status='ENROLLED'"
                " AND x.weekday=? AND x.periodStart<=? AND x.periodEnd>=? AND "
                "overlap_weeks(x.termStart,x.weeks,?,?)",
                {exclude, day, slot["periodEnd"], slot["periodStart"], s["termStart"], s["weeks"]}))
        conflict("新排课与已选学生的其他课程时间冲突");
}
J schedule_list(Ctx &c, J q, bool mine) {
    string sql;
    Args a;
    if (c.role() == "student") {
        sql =
            "SELECT v.*,e.enrollment_id enrollmentId,coalesce(e.status,'') enrollmentStatus FROM "
            "v_schedule v LEFT JOIN t_enrollment e ON e.schedule_id=v.scheduleId AND e.student_id=? WHERE ";
        a = {c.sid()};
        sql += mine ? "e.status='ENROLLED'" : "(v.status='OPEN' OR e.status='ENROLLED')";
    } else {
        sql = "SELECT * FROM v_schedule WHERE 1=1";
        if (c.role() == "teacher") {
            sql += " AND teacherId=?";
            a = {c.tid()};
        }
    }
    if (str(q, "term") != "all") {
        sql += " AND semester=?";
        a.push_back(str(q, "semester", config(c.db, "semester")));
    }
    return page(c.db, sql, a, q,
                {"courseName", "courseNo", "teacherName", "roomNo", "weekday", "periodStart", "credit",
                 "remaining", "weeks", "capacity", "enrolledCount"},
                "weekday,periodStart,scheduleId", {"courseId", "status"});
}
static void window(const J &s) {
    if (str(s, "status") != "OPEN")
        conflict("课程未开放选课");
    string t = now();
    if (t < str(s, "enrollStart"))
        conflict("选课尚未开始");
    if (t > str(s, "enrollEnd"))
        conflict("选课已结束");
}
J enroll(Ctx &c, const J &b, bool drop) {
    c.allow({"student"});
    auto &d = c.db;
    if (drop) {
        auto rec = d.one("SELECT * FROM t_enrollment WHERE enrollment_id=?", {num(b, "enrollmentId")});
        if (rec.is_null())
            missing("选课记录不存在");
        if (num(rec, "student_id") != c.sid())
            denied("只能操作本人的选课记录");
        if (str(rec, "status") != "ENROLLED")
            conflict("该课程已经退选");
        window(d.one("SELECT * FROM v_schedule WHERE scheduleId=?", {rec["schedule_id"]}));
        d.write("UPDATE t_enrollment SET status='DROPPED',version=version+1,demo=0 WHERE enrollment_id=?",
                {rec["enrollment_id"]});
        audit(c, "退课", "选课", str(rec, "enrollment_id"));
        return {{"enrollmentId", rec["enrollment_id"]}, {"message", "已退选该课程"}};
    }
    int id = num(b, "scheduleId");
    if (id <= 0)
        bad("请选择排课记录");
    if (str(c.user, "studentStatus") != "ENROLLED")
        conflict("当前学籍状态不允许选课");
    auto s = d.one("SELECT * FROM v_schedule WHERE scheduleId=?", {id});
    if (s.is_null())
        missing("排课记录不存在");
    window(s);
    auto e = d.one("SELECT * FROM t_enrollment WHERE student_id=? AND schedule_id=?", {c.sid(), id});
    if (str(e, "status") == "ENROLLED")
        return {{"enrollmentId", e["enrollment_id"]}, {"message", "已选该课程，无需重复提交"}};
    if (num(s, "remaining") <= 0)
        conflict("课程名额已满");
    auto other =
        d.one("SELECT v.courseName FROM t_enrollment e JOIN v_schedule v ON v.scheduleId=e.schedule_id "
              "WHERE e.student_id=? AND e.status='ENROLLED'"
              " AND v.weekday=? AND v.periodStart<=? AND v.periodEnd>=? AND "
              "overlap_weeks(v.termStart,v.weeks,?,?) LIMIT 1",
              {c.sid(), s["weekday"], s["periodEnd"], s["periodStart"], s["termStart"], s["weeks"]});
    if (!other.is_null())
        conflict("与已选课程《" + str(other, "courseName") + "》时间冲突");
    long long eid;
    if (e.is_null())
        eid = d.write("INSERT INTO t_enrollment(student_id,schedule_id) VALUES(?,?)", {c.sid(), id});
    else {
        eid = e["enrollment_id"];
        d.write("UPDATE t_enrollment SET status='ENROLLED',enrolled_at=?,version=version+1,demo=0 WHERE "
                "enrollment_id=?",
                {now(), eid});
    }
    audit(c, "选课", "排课", std::to_string(id));
    return {{"enrollmentId", eid}, {"message", "已成功选修《" + str(s, "courseName") + "》"}};
}
J course_save(Ctx &c, const J &b, int id) {
    c.allow({"admin"});
    J v = id ? c.db.one("SELECT * FROM v_course WHERE courseId=?", {id}) : J::object();
    if (v.is_null())
        missing("课程不存在");
    J before = v;
    v.update(b);
    auto no = required(v, "courseNo", "请填写课程编号", 48),
         name = required(v, "courseName", "请填写课程名称", 128);
    double credit = 0;
    try {
        auto raw = str(v, "credit");
        size_t end = 0;
        credit = std::stod(raw, &end);
        if (end != raw.size())
            credit = 0;
    } catch (...) {
    }
    if (!std::isfinite(credit) || credit < 0.5 || credit > 20)
        bad("学分必须在 0.5 至 20 之间");
    int cap = num(v, "capacity");
    if (cap < 1 || cap > 500)
        bad("课程容量须为 1 至 500 人");
    if (cap < num(before, "enrolledCount"))
        conflict("容量不能低于已选人数");
    auto t = pick(v, {"teacherId", "teacherNo", "teacher"});
    int tid = c.db.count("SELECT t.teacher_id FROM t_teacher t JOIN t_user u USING(user_id) WHERE "
                         "(t.teacher_id=? OR t.teacher_no=? OR t.name=?) AND u.status='ACTIVE'",
                         {t, t, t});
    if (!tid)
        missing("任课教师不存在或已停用");
    auto start = datefield(str(v, "enrollStart"), true), end = datefield(str(v, "enrollEnd"), true);
    if (start > end)
        bad("选课截止时间不能早于开始时间");
    string sem = trim(str(v, "semester", config(c.db, "semester"))),
           anchor = datefield(str(v, "termStart", config(c.db, "termStart")), false);
    if (sem.empty() || weekday(anchor) != 1)
        bad("请输入学期并选择教学第一周的周一");
    Args a = {no, name, credit, str(v, "courseType", "专业必修"), tid, cap, start, end, sem, anchor};
    if (!id)
        id = int(c.db.write("INSERT INTO "
                            "t_course(course_no,course_name,credit,course_type,teacher_id,capacity,enroll_"
                            "start,enroll_end,semester,term_start) VALUES(?,?,?,?,?,?,?,?,?,?)",
                            a));
    else {
        a.push_back(id);
        c.db.write("UPDATE t_course SET "
                   "course_no=?,course_name=?,credit=?,course_type=?,teacher_id=?,capacity=?,enroll_start=?"
                   ",enroll_end=?,semester=?,term_start=?,demo=0 WHERE course_id=?",
                   a);
        bool changed = tid != num(before, "teacherId") || sem != str(before, "semester") ||
                       anchor != str(before, "termStart");
        if (changed) {
            for (auto &s : c.db.rows("SELECT * FROM v_schedule WHERE courseId=?", {id}))
                check_schedule(c.db, s, num(s, "scheduleId"));
            c.db.write(
                "UPDATE t_course_schedule SET teacher_id=?,semester=?,version=version+1 WHERE course_id=?",
                {tid, sem, id});
        }
    }
    audit(c, before.empty() ? "新增课程" : "修改课程", "课程", no, "成功",
          name + "，容量 " + str(before, "capacity", "0") + " → " + std::to_string(cap));
    return {{"courseId", id}, {"message", "课程已保存"}};
}
J course_action(Ctx &c, int id, const string &action, const J &b) {
    c.allow({"admin"});
    auto s = c.db.one("SELECT * FROM v_course WHERE courseId=?", {id});
    if (s.is_null())
        missing("课程不存在");
    if (action == "delete") {
        if (c.db.count("SELECT count(*) FROM t_enrollment e JOIN t_course_schedule s USING(schedule_id) "
                       "WHERE s.course_id=?",
                       {id}))
            conflict("课程存在选课记录，无法删除");
        c.db.write("DELETE FROM t_course_schedule WHERE course_id=?", {id});
        c.db.write("DELETE FROM t_course WHERE course_id=?", {id});
    } else {
        auto status = str(b, "status");
        if (status != "OPEN" && status != "CLOSED")
            bad("课程状态无效");
        c.db.write("UPDATE t_course SET status=?,demo=0 WHERE course_id=?", {status, id});
    }
    audit(c, action == "delete" ? "删除课程" : "课程启停", "课程", str(s, "courseNo"), "成功",
          str(b, "status"));
    return {{"message", "课程记录已更新"}};
}
J save_schedule(Ctx &c, const J &b) {
    c.allow({"admin"});
    int id = num(b, "scheduleId");
    J prev = id ? c.db.one("SELECT * FROM v_schedule WHERE scheduleId=?", {id}) : J::object();
    if (prev.is_null())
        missing("排课记录不存在");
    J v = prev;
    v.update(b);
    auto cid = pick(v, {"courseId", "courseNo"});
    auto course = c.db.one("SELECT * FROM v_course WHERE courseId=? OR courseNo=?", {cid, cid});
    if (course.is_null())
        missing("课程不存在");
    if (id && course["courseId"] != prev["courseId"])
        bad("不能变更已有排课所属的课程");
    v["courseId"] = course["courseId"];
    v["teacherId"] = course["teacherId"];
    v["termStart"] = course["termStart"];
    v["weeks"] = str(v, "weeks", "1-16");
    v["classroomId"] = resolve_room(c.db, pick(v, {"classroomId", "roomNo"}))["classroomId"];
    check_schedule(c.db, v, id);
    Args a = {v["courseId"], v["teacherId"],    v["classroomId"],      course["semester"],
              v["weeks"],    num(v, "weekday"), num(v, "periodStart"), num(v, "periodEnd")};
    if (!id)
        id = int(c.db.write("INSERT INTO "
                            "t_course_schedule(course_id,teacher_id,classroom_id,semester,weeks,weekday,"
                            "period_start,period_end) VALUES(?,?,?,?,?,?,?,?)",
                            a));
    else {
        a.push_back(id);
        c.db.write("UPDATE t_course_schedule SET "
                   "course_id=?,teacher_id=?,classroom_id=?,semester=?,weeks=?,weekday=?,period_start=?,"
                   "period_end=?,version=version+1,demo=0 WHERE schedule_id=?",
                   a);
    }
    audit(c, "保存排课", "排课", std::to_string(id), "成功",
          str(course, "courseName") + "，周" + str(v, "weekday") + " 第" + str(v, "periodStart") + "–" +
              str(v, "periodEnd") + "节");
    return {{"scheduleId", id}, {"message", "排课已保存"}};
}
J room_save(Ctx &c, const J &b, int id) {
    c.allow({"admin"});
    J v = id ? resolve_room(c.db, std::to_string(id)) : J::object();
    v.update(b);
    auto no = required(v, "roomNo", "请填写房间号", 32),
         building = required(v, "building", "请填写楼栋", 80);
    int cap = num(v, "capacity");
    if (cap < 1 || cap > 5000)
        bad("教室容量须为 1 至 5000 人");
    if (id && c.db.count("SELECT count(*) FROM t_classroom_reservation WHERE classroom_id=? AND status "
                         "IN('APPROVED','PENDING') AND use_date>=? AND people_count>?",
                         {id, today(), cap}))
        conflict("容量不能低于现有借用人数");
    Args a = {no, building, cap, str(v, "roomType", "多媒体教室")};
    if (!id)
        id = int(
            c.db.write("INSERT INTO t_classroom(room_no,building,capacity,room_type) VALUES(?,?,?,?)", a));
    else {
        a.push_back(id);
        c.db.write("UPDATE t_classroom SET room_no=?,building=?,capacity=?,room_type=?,demo=0 WHERE "
                   "classroom_id=?",
                   a);
    }
    audit(c, "维护教室", "教室", no);
    return {{"classroomId", id}, {"message", "教室已保存"}};
}
J room_action(Ctx &c, int id, const string &action, const J &b) {
    c.allow({"admin"});
    auto room = resolve_room(c.db, std::to_string(id));
    if (action == "delete")
        c.db.write("DELETE FROM t_classroom WHERE classroom_id=?", {id});
    else {
        auto s = str(b, "status");
        if (s != "NORMAL" && s != "MAINTENANCE")
            bad("教室状态不正确");
        c.db.write("UPDATE t_classroom SET status=?,demo=0 WHERE classroom_id=?", {s, id});
    }
    audit(c, action == "delete" ? "删除教室" : "教室启停", "教室", str(room, "roomNo"), "成功",
          str(b, "status"));
    return {{"message", "教室记录已更新"}};
}
J room_list(Ctx &c, const J &q, bool admin) {
    if (admin)
        c.allow({"admin"});
    string sql = "SELECT * FROM v_room WHERE 1=1";
    Args a;
    if (!admin)
        sql += " AND status='NORMAL'";
    if (!str(q, "date").empty()) {
        auto date = datefield(str(q, "date"), false);
        auto slot = checked_slot(q);
        sql += " AND classroomId NOT IN(SELECT classroomId FROM v_schedule WHERE "
               "on_day(?,termStart,weeks,weekday) AND periodStart<=? AND periodEnd>=?)"
               " AND classroomId NOT IN(SELECT classroom_id FROM t_classroom_reservation WHERE use_date=? "
               "AND status IN('PENDING','APPROVED') AND period_start<=? AND period_end>=?)";
        a = {date, slot["periodEnd"], slot["periodStart"], date, slot["periodEnd"], slot["periodStart"]};
    }
    return page(c.db, sql, a, q, {"roomNo", "building", "roomType", "capacity", "status"}, "roomNo",
                {"status"});
}
} // namespace tpms
