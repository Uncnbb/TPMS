#include "tpms.h"
namespace tpms {
static J system_info(Db &d) {
    auto start = config(d, "termStart");
    auto delta = day_number(today()) - day_number(start);
    return {{"semester", config(d, "semester")},
            {"termStart", start},
            {"today", today()},
            {"weekday", weekday(today())},
            {"week", delta >= 0 ? delta / 7 + 1 : 0},
            {"version", "1.0.0"}};
}
static int unread(Ctx &c) {
    return c.db.count(
        "SELECT count(*) FROM t_notice_receipt r JOIN t_notice n USING(notice_id) WHERE receiver_id=? AND "
        "read_flag=0 AND n.status='PUBLISHED' AND n.publish_time<=? AND n.deadline>=?",
        {c.uid(), now(), now()});
}
static int unread_leaves(Ctx &c) {
    return c.db.count("SELECT count(*) FROM t_leave_request l WHERE l.status<>'CANCELLED' AND "
                      "EXISTS(SELECT 1 FROM t_leave_course x JOIN t_course_schedule s USING(schedule_id) "
                      "WHERE x.leave_id=l.leave_id AND s.teacher_id=?) AND NOT EXISTS(SELECT 1 FROM "
                      "t_leave_read r WHERE r.leave_id=l.leave_id AND r.teacher_id=?)",
                      {c.tid(), c.tid()});
}
J bootstrap(Ctx &c) {
    int pending =
        c.role() == "admin" ? c.db.count("SELECT count(*) FROM v_application WHERE status='PENDING'") : 0;
    int todos = c.role() == "teacher" ? unread_leaves(c) : pending;
    return {{"user", c.user},
            {"system", system_info(c.db)},
            {"stats", {{"unreadNotices", unread(c)}, {"pendingApprovals", pending}, {"todos", todos}}}};
}
J dashboard(Ctx &c) {
    J out = {{"unreadCount", unread(c)}, {"system", system_info(c.db)}};
    if (c.role() == "admin") {
        auto groups =
            c.db.rows("SELECT type,count(*) n FROM v_application WHERE status='PENDING' GROUP BY type");
        J counts = {{"classroom", 0}, {"leave", 0}, {"change", 0}};
        int n = 0;
        for (auto &g : groups) {
            counts[str(g, "type")] = g["n"];
            n += num(g, "n");
        }
        out["pending"] = counts;
        out["pendingTotal"] = n;
        out["userCount"] = c.db.count("SELECT count(*) FROM t_user WHERE status='ACTIVE'");
        out["noticeCount"] = c.db.count("SELECT count(*) FROM t_notice WHERE status='PUBLISHED'");
        out["todayNew"] = c.db.count("SELECT count(*) FROM v_application WHERE createdAt>=?", {today()});
        out["trend"] =
            c.db.rows("WITH RECURSIVE days(d) AS(SELECT date('now','localtime','-6 days') UNION ALL SELECT "
                      "date(d,'+1 day') FROM days WHERE d<date('now','localtime')) SELECT d date,(SELECT "
                      "count(*) FROM v_application WHERE substr(createdAt,1,10)=d) total FROM days");
        out["recentApplications"] = applications(c, "pending", {{"pageSize", 5}})["items"];
    } else {
        auto term = config(c.db, "semester");
        string sql = "SELECT v.* FROM v_schedule v ";
        Args args;
        if (c.role() == "student") {
            sql += "JOIN t_enrollment e ON e.schedule_id=v.scheduleId WHERE e.student_id=? AND "
                   "e.status='ENROLLED'";
            args = {c.sid()};
        } else {
            sql += "WHERE teacherId=?";
            args = {c.tid()};
        }
        sql += " AND v.semester=?";
        args.push_back(term);
        out["timetable"] = c.db.rows(sql + " ORDER BY weekday,periodStart", args);
        out["courseCount"] = c.db.count("SELECT count(DISTINCT courseId) FROM (" + sql + ")", args);
        out["creditTotal"] = c.db.scalar(
            "SELECT coalesce(sum(credit),0) FROM (SELECT DISTINCT courseId,credit FROM (" + sql + "))",
            args);
        auto dates = args;
        dates.push_back(today());
        out["todayCourses"] =
            c.db.rows(sql + " AND on_day(?,termStart,weeks,weekday) ORDER BY periodStart", dates);
        out["recentApplications"] = applications(c, "mine", {{"pageSize", 4}})["items"];
        out["pendingCount"] =
            c.db.count("SELECT count(*) FROM v_application WHERE userId=? AND status='PENDING'", {c.uid()});
        if (c.role() == "teacher") {
            out["leavePending"] = unread_leaves(c);
            out["studentCount"] = c.db.count(
                "SELECT count(DISTINCT e.student_id) FROM t_enrollment e JOIN v_schedule s ON "
                "s.scheduleId=e.schedule_id WHERE s.teacherId=? AND s.semester=? AND e.status='ENROLLED'",
                {c.tid(), term});
        }
    }
    out["notices"] = notice_list(c, {{"pageSize", 3}})["items"];
    return out;
}
J options(Ctx &c) {
    J out = J::object();
    out["rooms"] = c.db.rows("SELECT * FROM v_room WHERE status='NORMAL' ORDER BY roomNo");
    if (c.role() == "admin") {
        out["departments"] = c.db.rows("SELECT department_id id,name FROM t_department ORDER BY name");
        out["classes"] = c.db.rows(
            "SELECT class_id id,name,department_id departmentId FROM t_class_group ORDER BY name");
        out["teachers"] = c.db.rows("SELECT t.teacher_id id,t.name,t.teacher_no number FROM t_teacher t "
                                    "JOIN t_user u USING(user_id) WHERE u.status='ACTIVE' ORDER BY t.name");
        out["courses"] = c.db.rows("SELECT courseId,courseName,courseNo FROM v_course ORDER BY courseNo");
    }
    string sql = "SELECT v.* FROM v_schedule v";
    Args a;
    if (c.role() == "teacher") {
        sql += " WHERE teacherId=?";
        a = {c.tid()};
    }
    if (c.role() == "student") {
        sql += " JOIN t_enrollment e ON e.schedule_id=v.scheduleId WHERE e.student_id=? AND "
               "e.status='ENROLLED'";
        a = {c.sid()};
    }
    out["schedules"] = c.db.rows(sql + " ORDER BY courseNo,weekday,periodStart", a);
    return out;
}
J search(Ctx &c, const J &q) {
    J hits = J::array();
    auto key = trim(pick(q, {"keyword", "q"}));
    if (key.empty())
        return {{"items", hits}};
    J p = {{"keyword", key}, {"pageSize", 8}};
    auto collect = [&](const J &data, const string &title, const string &subtitle, const string &category,
                       const string &target, const string &idKey) {
        for (const auto &item : data["items"])
            hits.push_back({{"title", str(item, title)},
                            {"subtitle", str(item, subtitle)},
                            {"category", category},
                            {"page", target},
                            {"id", str(item, idKey)}});
    };
    collect(schedule_list(c, p), "courseName", "courseNo", "课程",
            c.role() == "admin"     ? "courses"
            : c.role() == "teacher" ? "students"
                                    : "enroll",
            "scheduleId");
    collect(room_list(c, p, false), "roomNo", "building", "教室",
            c.role() == "admin" ? "rooms" : "reservations", "classroomId");
    p["scope"] = c.role() == "admin" ? "manage" : "";
    collect(notice_list(c, p), "title", "publisherName", "通知", "notices", "noticeId");
    if (c.role() == "admin")
        collect(page(c.db, "SELECT * FROM v_user", {}, p, {"name", "number", "className", "departmentName"},
                     "number"),
                "name", "number", "人员", "users", "id");
    if (c.role() == "teacher")
        collect(teaching(c, "students", p), "name", "className", "学生", "students", "studentNo");
    return {{"items", hits}};
}
J logs(Ctx &c, const J &q) {
    c.allow({"admin"});
    string sql =
        "SELECT log_id logId,user_id userId,user_name userName,role_name roleName,action,object_type "
        "objectType,object_id objectId,result,ip,detail,created_at createdAt FROM t_audit_log WHERE 1=1";
    Args a;
    if (!str(q, "from").empty()) {
        sql += " AND created_at>=?";
        a.push_back(datefield(str(q, "from"), false));
    }
    if (!str(q, "to").empty()) {
        sql += " AND created_at<=?";
        a.push_back(datefield(str(q, "to"), false) + " 23:59:59");
    }
    return page(c.db, sql, a, q,
                {"logId", "userName", "roleName", "action", "objectType", "objectId", "result", "createdAt",
                 "ip", "detail"},
                "logId DESC", {"action", "userId", "result"});
}
} // namespace tpms
