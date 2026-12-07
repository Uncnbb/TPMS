#include "tpms.h"
namespace tpms {
struct RequestKind {
    string table, key, view;
};
static const std::map<string, RequestKind> kinds = {
    {"classroom", {"t_classroom_reservation", "reservation_id", "v_reservation"}},
    {"leave", {"t_leave_request", "leave_id", "v_leave"}},
    {"change", {"t_schedule_change", "change_id", "v_change"}}};
static string kind_of(const string &id) {
    if (id.size() < 2)
        bad("申请编号不合法");
    switch (id.front()) {
    case 'R':
        return "classroom";
    case 'L':
        return "leave";
    case 'S':
        return "change";
    default:
        bad("申请编号无法识别（应以 R/L/S 开头）");
    }
}
static void reservation_log(Ctx &c, const string &id, const string &op) {
    c.db.write("INSERT INTO t_reservation_log(reservation_id,operator_id,action) VALUES(?,?,?)",
               {id, c.uid(), op});
}
static J reservation_values(Ctx &c, const J &b, const string &exclude) {
    J v = checked_slot(b);
    auto date = datefield(pick(b, {"useDate", "date"}), false);
    if (date < today())
        bad("借用日期不能早于今天");
    auto purpose = required(b, "purpose", "请填写借用用途");
    int people = integer(pick(b, {"peopleCount", "people"}));
    if (people <= 0)
        bad("借用人数须大于 0");
    auto room = resolve_room(c.db, pick(b, {"classroomId", "roomId", "classroom", "room"}));
    if (str(room, "status") != "NORMAL")
        conflict("该教室当前不可借用");
    if (people > num(room, "capacity"))
        conflict("借用人数超过教室容量（" + str(room, "capacity") + " 人）");
    check_room_date(c.db, num(room, "classroomId"), date, num(v, "periodStart"), num(v, "periodEnd"),
                    exclude);
    v.update(J{{"classroomId", room["classroomId"]},
               {"useDate", date},
               {"purpose", purpose},
               {"peopleCount", people}});
    return v;
}
static J submit_leave(Ctx &c, const J &b) {
    c.allow({"student"});
    auto start = datefield(str(b, "startTime"), true), end = datefield(str(b, "endTime"), true);
    if (end <= start)
        bad("结束时间必须晚于开始时间");
    if (start.substr(0, 10) < today())
        bad("请假开始时间不能早于今天");
    auto reason = required(b, "reason", "请填写请假原因"), type = pick(b, {"leaveType", "type"});
    if (type.empty() || type.size() > 128)
        bad("请填写请假类型");
    if (type == "personal")
        type = "事假";
    if (type == "sick")
        type = "病假";
    if (type == "official")
        type = "公假";
    auto selected = b.value("scheduleIds", b.value("courses", J::array()));
    if (!selected.is_array() || selected.empty())
        bad("请选择受影响的课程");
    std::set<int> schedules;
    for (auto &v : selected) {
        auto spec = v.is_string() ? v.get<string>() : v.dump();
        string condition = b.contains("scheduleIds") ? "s.scheduleId=?"
                                                     : "(s.courseName=? OR s.courseNo=? OR s.courseId=?)";
        Args args = {c.sid(), spec};
        if (!b.contains("scheduleIds")) {
            args.push_back(spec);
            args.push_back(spec);
        }
        auto found =
            c.db.rows("SELECT s.scheduleId FROM t_enrollment e JOIN v_schedule s ON "
                      "s.scheduleId=e.schedule_id WHERE e.student_id=? AND e.status='ENROLLED' AND " +
                          condition,
                      args);
        if (found.empty())
            bad("所选课程不在本人已选课程范围内");
        for (auto &row : found)
            schedules.insert(num(row, "scheduleId"));
    }
    if (c.db.count("SELECT count(*) FROM t_leave_request WHERE student_id=? AND status "
                   "IN('PENDING','APPROVED') AND start_time<? AND end_time>?",
                   {c.sid(), end, start}))
        conflict("请假时间与已有请假记录重叠");
    auto id = biz(c.db, "L");
    c.db.write("INSERT INTO t_leave_request(leave_id,student_id,leave_type,start_time,end_time,reason) "
               "VALUES(?,?,?,?,?,?)",
               {id, c.sid(), type, start, end, reason});
    for (int sid : schedules)
        c.db.write("INSERT INTO t_leave_course VALUES(?,?)", {id, sid});
    audit(c, "提交请假申请", "学生请假", id);
    return {{"leaveId", id}, {"message", "请假申请已提交，等待教务处审批"}};
}
static J submit_change(Ctx &c, const J &b) {
    c.allow({"teacher"});
    auto reason = required(b, "reason", "请填写调课原因");
    J s;
    int schedule = num(b, "scheduleId");
    if (schedule)
        s = c.db.one("SELECT * FROM v_schedule WHERE scheduleId=?", {schedule});
    else {
        auto course = pick(b, {"courseId", "courseCode", "course"});
        s = c.db.one("SELECT * FROM v_schedule WHERE teacherId=? AND (courseId=? OR courseNo=? OR "
                     "courseName=?) ORDER BY scheduleId LIMIT 1",
                     {c.tid(), course, course, course});
    }
    if (s.is_null())
        missing("排课记录不存在");
    if (num(s, "teacherId") != c.tid())
        denied("只能调整本人负责的课程");
    schedule = num(s, "scheduleId");
    if (c.db.count("SELECT count(*) FROM t_schedule_change WHERE schedule_id=? AND status='PENDING'",
                   {schedule}))
        conflict("该排课已有待审批的调课申请");
    string type = str(b, "changeType", "both");
    if (type != "time" && type != "room" && type != "both")
        bad("请选择调课类型");
    J next = s;
    string date = str(b, "newDate");
    if (type != "room") {
        if (!date.empty()) {
            date = datefield(date, false);
            if (date < today())
                bad("新日期不能早于今天");
        }
        next["weekday"] = num(b, "newWeekday", date.empty() ? 0 : weekday(date));
        if (!date.empty() && weekday(date) != num(next, "weekday"))
            bad("新日期与星期不一致");
        next.update(checked_slot(b, "newPeriodStart", "newPeriodEnd"));
    }
    if (type != "time")
        next["classroomId"] = resolve_room(c.db, pick(b, {"newClassroomId", "newRoom"}))["classroomId"];
    if (next == s)
        bad("调整后的排课须与原安排不同");
    check_schedule(c.db, next, schedule);
    string id = biz(c.db, "S");
    c.db.write("INSERT INTO "
               "t_schedule_change(change_id,teacher_id,schedule_id,change_type,old_version,old_weekday,old_"
               "start,old_end,old_room,new_weekday,new_start,new_end,new_room,new_date,reason) "
               "VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
               {id, c.tid(), schedule, type, s["version"], s["weekday"], s["periodStart"], s["periodEnd"],
                s["classroomId"], next["weekday"], next["periodStart"], next["periodEnd"],
                next["classroomId"], date, reason});
    audit(c, "提交调课申请", "教师调课", id);
    return {{"changeId", id},
            {"conflict", false},
            {"conflictText", ""},
            {"message", "调课申请已提交，等待教务处审批"}};
}
J submit(Ctx &c, const string &type, const J &b) {
    if (type == "leave")
        return submit_leave(c, b);
    if (type == "change")
        return submit_change(c, b);
    c.allow({"student", "teacher"});
    auto v = reservation_values(c, b, "");
    auto id = biz(c.db, "R");
    c.db.write("INSERT INTO "
               "t_classroom_reservation(reservation_id,applicant_id,classroom_id,use_date,period_start,"
               "period_end,purpose,people_count) VALUES(?,?,?,?,?,?,?,?)",
               {id, c.uid(), v["classroomId"], v["useDate"], v["periodStart"], v["periodEnd"], v["purpose"],
                v["peopleCount"]});
    reservation_log(c, id, "提交");
    audit(c, "提交教室借用", "教室借用", id);
    return {{"reservationId", id}, {"message", "教室借用申请已提交，等待教务处审批"}};
}
J detail_application(Ctx &c, const string &id) {
    auto type = kind_of(id);
    auto k = kinds.at(type);
    auto row = c.db.one("SELECT * FROM " + k.view + " WHERE id=?", {id});
    if (row.is_null())
        missing("申请不存在");
    if (c.role() != "admin" && num(row, "userId") != c.uid()) {
        if (type != "leave" || c.role() != "teacher")
            denied("只能查看本人有权访问的申请");
        auto links = c.db.rows("SELECT s.courseName FROM t_leave_course l JOIN v_schedule s ON "
                               "s.scheduleId=l.schedule_id WHERE l.leave_id=? AND s.teacherId=?",
                               {id, c.tid()});
        if (links.empty())
            denied("仅能查看本人课程的请假记录");
        string names;
        for (auto &l : links) {
            if (!names.empty())
                names += "、";
            names += str(l, "courseName");
        }
        row["courses"] = names;
    }
    row["decision"] = c.db.one("SELECT a.result,a.comment,a.approved_at approvedAt,u.name approver FROM "
                               "t_approval_record a JOIN v_user u ON u.id=a.approver_id WHERE request_id=?",
                               {id});
    if (c.role() == "admin" && str(row, "status") == "PENDING" && type != "leave") {
        try {
            if (type == "classroom") {
                auto v = row;
                v["purpose"] = v["reason"];
                reservation_values(c, v, id);
            } else {
                auto x = c.db.one("SELECT * FROM t_schedule_change WHERE change_id=?", {id});
                auto s = c.db.one("SELECT * FROM v_schedule WHERE scheduleId=?", {x["schedule_id"]});
                if (s.is_null() || s["version"] != x["old_version"])
                    conflict("原排课已变更，请驳回并重新提交");
                s["weekday"] = x["new_weekday"];
                s["periodStart"] = x["new_start"];
                s["periodEnd"] = x["new_end"];
                s["classroomId"] = x["new_room"];
                check_schedule(c.db, s, num(s, "scheduleId"));
            }
            row["conflictText"] = "当前未发现时段或教室冲突";
        } catch (const Error &e) {
            row["conflictText"] = e.what();
        }
    }
    if (type == "classroom")
        row["history"] =
            c.db.rows("SELECT l.action,l.created_at createdAt,u.name FROM t_reservation_log l LEFT JOIN "
                      "v_user u ON u.id=l.operator_id WHERE reservation_id=? ORDER BY log_id",
                      {id});
    return row;
}
J cancel(Ctx &c, const string &type, const string &id) {
    auto k = kinds.at(type);
    if (kind_of(id) != type)
        bad("申请类型不匹配");
    auto row = detail_application(c, id);
    if (num(row, "userId") != c.uid())
        denied("只能取消本人的申请");
    if (str(row, "status") != "PENDING")
        conflict("仅待审批申请可取消");
    c.db.write("UPDATE " + k.table + " SET status='CANCELLED',demo=0 WHERE " + k.key +
                   "=? AND status='PENDING'",
               {id});
    if (type == "classroom")
        reservation_log(c, id, "取消");
    audit(c, "取消申请", str(row, "typeName"), id);
    return {{"id", id}, {"status", "CANCELLED"}, {"message", "申请已取消"}};
}
J reservation_update(Ctx &c, const string &id, const J &b, bool finish) {
    auto row = detail_application(c, id);
    if (str(row, "type") != "classroom")
        bad("借用编号无效");
    if (c.uid() != num(row, "userId"))
        denied("仅能操作本人的借用记录");
    if (finish) {
        if (str(row, "status") != "APPROVED" || str(row, "useDate") > today())
            conflict("仅可结束已到使用日期且已通过的借用");
        if (!c.db.count("SELECT count(*) FROM t_reservation_log WHERE reservation_id=? AND action='结束'",
                        {id}))
            reservation_log(c, id, "结束");
    } else {
        if (str(row, "status") != "PENDING")
            conflict("仅待审批借用可修改");
        row["purpose"] = row["reason"];
        row.update(b);
        auto v = reservation_values(c, row, id);
        c.db.write("UPDATE t_classroom_reservation SET "
                   "classroom_id=?,use_date=?,period_start=?,period_end=?,purpose=?,people_count=?,demo=0 "
                   "WHERE reservation_id=?",
                   {v["classroomId"], v["useDate"], v["periodStart"], v["periodEnd"], v["purpose"],
                    v["peopleCount"], id});
        reservation_log(c, id, "修改");
    }
    audit(c, finish ? "结束借用" : "修改借用", "教室借用", id);
    return {{"id", id}, {"message", finish ? "借用已结束" : "申请已修改"}};
}
J applications(Ctx &c, const string &type, J q) {
    string sql;
    Args a;
    if (type == "pending" || type == "history" || type == "all") {
        c.allow({"admin"});
        sql = "SELECT * FROM v_application";
        if (type == "pending")
            sql += " WHERE status='PENDING'";
        if (type == "history")
            sql += " WHERE status IN('APPROVED','REJECTED')";
    } else if (type == "mine") {
        sql = "SELECT * FROM v_application WHERE userId=?";
        a = {c.uid()};
    } else {
        if (type == "leave")
            c.allow({"student", "admin"});
        if (type == "change")
            c.allow({"teacher", "admin"});
        sql = "SELECT * FROM " + kinds.at(type).view;
        if (c.role() != "admin") {
            sql += " WHERE userId=?";
            a = {c.uid()};
        }
    }
    if (!str(q, "date").empty()) {
        sql = "SELECT * FROM (" + sql + ") WHERE substr(createdAt,1,10)=?";
        a.push_back(datefield(str(q, "date"), false));
    }
    return page(
        c.db, sql, a, q,
        {"id", "typeName", "title", "applicantName", "reason", "status", "createdAt", "approvalComment"},
        "createdAt DESC,id DESC", {"type", "status"});
}
J approval(Ctx &c, const string &id, bool approve, const J &b) {
    c.allow({"admin"});
    auto type = kind_of(id);
    auto k = kinds.at(type);
    auto comment = pick(b, {"comment", "reason"}, approve ? "同意" : "");
    if (!approve && comment.empty())
        bad("驳回必须填写原因");
    if (approve && comment.empty())
        comment = "同意";
    auto row = detail_application(c, id);
    if (str(row, "status") != "PENDING")
        conflict("该申请已处理");
    if (approve && type == "classroom") {
        auto v = row;
        v["purpose"] = v["reason"];
        reservation_values(c, v, id);
    }
    if (approve && type == "change") {
        auto x = c.db.one("SELECT * FROM t_schedule_change WHERE change_id=?", {id});
        auto s = c.db.one("SELECT * FROM v_schedule WHERE scheduleId=?", {x["schedule_id"]});
        if (s.is_null() || s["version"] != x["old_version"] || s["teacherId"] != x["teacher_id"])
            conflict("原排课已变更，请驳回并重新提交");
        s["weekday"] = x["new_weekday"];
        s["periodStart"] = x["new_start"];
        s["periodEnd"] = x["new_end"];
        s["classroomId"] = x["new_room"];
        check_schedule(c.db, s, num(s, "scheduleId"));
        c.db.write("UPDATE t_course_schedule SET "
                   "weekday=?,period_start=?,period_end=?,classroom_id=?,version=version+1,demo=0 WHERE "
                   "schedule_id=? AND version=?",
                   {s["weekday"], s["periodStart"], s["periodEnd"], s["classroomId"], s["scheduleId"],
                    x["old_version"]});
    }
    string status = approve ? "APPROVED" : "REJECTED", text = approve ? "已通过" : "已驳回";
    c.db.write("UPDATE " + k.table + " SET status=?,approval_comment=?,demo=0 WHERE " + k.key +
                   "=? AND status='PENDING'",
               {status, comment, id});
    c.db.write("INSERT INTO t_approval_record(request_id,request_type,approver_id,result,comment) "
               "VALUES(?,?,?,?,?)",
               {id, type, c.uid(), status, comment});
    if (type == "classroom")
        reservation_log(c, id, approve ? "通过" : "驳回");
    publish(c,
            {{"title", str(row, "typeName") + "申请" + text},
             {"content", "申请 " + id + " " + text + "。\n审批意见：" + comment},
             {"scopeType", "user"},
             {"scopeValue", str(row, "userId")}},
            true);
    audit(c, approve ? "审批通过" : "审批驳回", str(row, "typeName"), id, "成功",
          "PENDING → " + status + "，" + comment);
    return {{"id", id}, {"message", "申请" + text + "，结果已通知申请人"}};
}
J teaching(Ctx &c, const string &action, J q) {
    c.allow({"teacher"});
    string sql;
    Args a;
    if (action == "students") {
        sql = "SELECT u.studentId,u.number "
              "studentNo,u.name,u.className,u.departmentName,u.phone,u.email,v.courseId,v.courseNo,v."
              "courseName,e.enrolled_at enrolledAt,e.status,"
              "(SELECT count(DISTINCT l.leave_id) FROM t_leave_request l JOIN t_leave_course lc ON "
              "lc.leave_id=l.leave_id WHERE l.student_id=u.studentId AND lc.schedule_id=v.scheduleId) "
              "leaveCount"
              " FROM v_user u JOIN t_enrollment e ON e.student_id=u.studentId JOIN v_schedule v ON "
              "v.scheduleId=e.schedule_id WHERE e.status='ENROLLED' AND v.teacherId=?";
        return page(c.db, sql, {c.tid()}, q,
                    {"name", "studentNo", "className", "courseName", "enrolledAt", "leaveCount"},
                    "courseName,studentNo", {"courseId", "className"});
    }
    sql =
        "SELECT l.*,EXISTS(SELECT 1 FROM t_leave_read r WHERE r.leave_id=l.id AND r.teacher_id=?) AS read,"
        "(SELECT group_concat(DISTINCT s.courseName) FROM t_leave_course lc JOIN v_schedule s ON "
        "s.scheduleId=lc.schedule_id WHERE lc.leave_id=l.id AND s.teacherId=?) myCourses"
        " FROM v_leave l WHERE EXISTS(SELECT 1 FROM t_leave_course x JOIN v_schedule s ON "
        "s.scheduleId=x.schedule_id WHERE x.leave_id=l.id AND s.teacherId=?";
    a = {c.tid(), c.tid(), c.tid()};
    if (num(q, "courseId")) {
        sql += " AND s.courseId=?";
        a.push_back(num(q, "courseId"));
    }
    sql += ")";
    if (!str(q, "from").empty()) {
        sql += " AND endTime>=?";
        a.push_back(datefield(str(q, "from"), false));
    }
    if (!str(q, "to").empty()) {
        sql += " AND startTime<=?";
        a.push_back(datefield(str(q, "to"), false) + " 23:59:59");
    }
    auto data =
        page(c.db, sql, a, q,
             {"applicantName", "studentNo", "className", "myCourses", "startTime", "status", "reason"},
             "createdAt DESC,id DESC", {"status", "className", "read"});
    for (auto &x : data["items"]) {
        x["courses"] = x["myCourses"];
        x.erase("myCourses");
    }
    return data;
}
J leave_read(Ctx &c, const string &id) {
    c.allow({"teacher"});
    auto v = detail_application(c, id);
    if (str(v, "type") != "leave")
        bad("请假编号无效");
    c.db.write("INSERT OR IGNORE INTO t_leave_read(leave_id,teacher_id) VALUES(?,?)", {id, c.tid()});
    audit(c, "请假已阅", "请假", id);
    return {{"message", "已标记为已阅"}};
}
} // namespace tpms
