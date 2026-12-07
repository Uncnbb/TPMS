#include "tpms.h"
namespace tpms {
J publish(Ctx &c, const J &b, bool internal) {
    c.allow({"teacher", "admin"});
    auto title = required(b, "title", "请填写通知标题", 150),
         content = required(b, "content", "请填写通知正文", 8000);
    auto scope = pick(b, {"scopeType", "scope"}), target = pick(b, {"scopeValue", "target", "targetId"});
    if (c.role() == "teacher" && scope != "mystudents" && scope != "course")
        denied("教师只能面向本人授课学生发布通知");
    string sql = "SELECT DISTINCT u.id FROM v_user u WHERE u.status='ACTIVE'";
    Args args;
    if (scope == "course" || scope == "mystudents") {
        sql += " AND EXISTS(SELECT 1 FROM t_enrollment e JOIN v_schedule s ON s.scheduleId=e.schedule_id "
               "WHERE u.studentId=e.student_id AND e.status='ENROLLED'";
        if (c.role() == "teacher") {
            sql += " AND s.teacherId=?";
            args.push_back(c.tid());
        }
        if (scope == "course") {
            auto course =
                c.db.one("SELECT * FROM v_course WHERE courseId=? OR courseNo=?", {target, target});
            if (course.is_null())
                missing("课程不存在");
            if (c.role() == "teacher" && num(course, "teacherId") != c.tid())
                denied("只能向本人课程发布通知");
            sql += " AND s.courseId=?";
            args.push_back(course["courseId"]);
        }
        sql += ")";
    } else if (scope != "all") {
        if (target.empty())
            bad("请选择通知接收对象");
        static const std::map<string, string> fields = {
            {"role", "role"}, {"user", "id"}, {"class", "classId"}, {"department", "departmentId"}};
        if (!fields.count(scope))
            bad("通知接收范围无效");
        sql += " AND (u." + fields.at(scope) + "=?";
        args.push_back(target);
        if (scope == "user") {
            sql += " OR u.number=?";
            args.push_back(target);
        }
        sql += ")";
    }
    auto recipients = c.db.rows(sql, args);
    if (recipients.empty())
        bad("接收范围内无有效账号");
    string start = str(b, "publishTime");
    start = start.empty() ? now() : datefield(start, true);
    string end = str(b, "deadline");
    end = end.empty() ? c.db.scalar("SELECT datetime(?,'+30 days')", {start}).get<string>()
                      : datefield(end, true);
    if (end < start)
        bad("截止时间不能早于发布时间");
    string id = biz(c.db, "N");
    c.db.write("INSERT INTO "
               "t_notice(notice_id,title,content,publisher_id,scope_type,scope_value,publish_time,deadline)"
               " VALUES(?,?,?,?,?,?,?,?)",
               {id, title, content, c.uid(), scope, target, start, end});
    for (auto &r : recipients)
        c.db.write("INSERT INTO t_notice_receipt(notice_id,receiver_id) VALUES(?,?)", {id, r["id"]});
    if (!internal)
        audit(c, "发布通知", "通知", id, "成功", title);
    return {{"noticeId", id},
            {"receiverCount", recipients.size()},
            {"message", "通知已发布，共推送到 " + std::to_string(recipients.size()) + " 人"}};
}
J notice_list(Ctx &c, J q) {
    string sql =
        "SELECT n.notice_id id,n.notice_id noticeId,n.title,n.content,n.publisher_id publisherId,u.name "
        "publisherName,n.scope_type scopeType,n.scope_value scopeValue,"
        "n.publish_time publishTime,n.deadline,n.status,n.withdrawn_at withdrawnAt,coalesce(r.read_flag,0) "
        "read,r.read_at readAt,(r.receiver_id IS NOT NULL) received,"
        "CASE WHEN n.status='WITHDRAWN' THEN 'WITHDRAWN' WHEN n.publish_time>? THEN 'SCHEDULED' WHEN "
        "n.deadline<? THEN 'EXPIRED' ELSE 'PUBLISHED' END displayStatus,"
        "(SELECT count(*) FROM t_notice_receipt t WHERE t.notice_id=n.notice_id) receiverCount,(SELECT "
        "count(*) FROM t_notice_receipt t WHERE t.notice_id=n.notice_id AND t.read_flag=1) readCount"
        " FROM t_notice n JOIN v_user u ON u.id=n.publisher_id LEFT JOIN t_notice_receipt r ON "
        "r.notice_id=n.notice_id AND r.receiver_id=? WHERE ";
    Args a = {now(), now(), c.uid()};
    auto filter = str(q, "filter");
    bool manage = str(q, "scope") == "manage";
    if (manage && c.role() == "admin")
        sql += "1=1";
    else if (str(q, "scope") == "published") {
        sql += "n.publisher_id=?";
        a.push_back(c.uid());
    } else {
        sql += "r.receiver_id IS NOT NULL AND n.status='PUBLISHED' AND n.publish_time<=?";
        a.push_back(now());
    }
    if (filter == "unread") {
        sql += " AND r.read_flag=0 AND n.deadline>=? AND n.status='PUBLISHED' AND n.publish_time<=?";
        a.push_back(now());
        a.push_back(now());
    }
    if (filter == "read")
        sql += " AND r.read_flag=1";
    if (!str(q, "from").empty()) {
        sql += " AND n.publish_time>=?";
        a.push_back(datefield(str(q, "from"), false));
    }
    if (!str(q, "to").empty()) {
        sql += " AND n.publish_time<=?";
        a.push_back(datefield(str(q, "to"), false) + " 23:59:59");
    }
    return page(c.db, sql, a, q,
                {"title", "content", "publisherName", "publishTime", "deadline", "displayStatus",
                 "readCount", "receiverCount"},
                "publishTime DESC,id DESC", {"status", "displayStatus"});
}
J notice_action(Ctx &c, const string &id, const string &action, const J &q) {
    auto n = c.db.one("SELECT * FROM t_notice WHERE notice_id=?", {id});
    if (n.is_null())
        missing("通知不存在");
    bool owner = num(n, "publisher_id") == c.uid();
    if (action == "receipts") {
        if (!owner && c.role() != "admin")
            denied("仅发布人或教务处可查看回执");
        auto out = page(c.db,
                        "SELECT u.name,u.number,u.roleName,u.className,r.read_flag read,r.read_at readAt "
                        "FROM t_notice_receipt r JOIN v_user u ON u.id=r.receiver_id WHERE r.notice_id=?",
                        {id}, q, {"name", "number", "roleName", "read", "readAt"},
                        "read DESC,readAt DESC,number", {"read"});
        auto counts = c.db.one("SELECT count(*) receiverCount,coalesce(sum(read_flag),0) "
                               "readCount,count(*)-coalesce(sum(read_flag),0) unreadCount FROM "
                               "t_notice_receipt WHERE notice_id=?",
                               {id});
        out.update(counts);
        return out;
    }
    if (action == "withdraw") {
        c.allow({"teacher", "admin"});
        if (!owner && c.role() != "admin")
            denied("只能撤回本人发布的通知");
        if (str(n, "status") != "PUBLISHED")
            conflict("通知已撤回");
        if (c.role() != "admin" && str(n, "deadline") < now())
            conflict("通知已过期，不可撤回");
        c.db.write("UPDATE t_notice SET status='WITHDRAWN',withdrawn_at=?,demo=0 WHERE notice_id=?",
                   {now(), id});
        audit(c, "撤回通知", "通知", id);
        return {{"message", "通知已撤回"}};
    }
    if (str(n, "status") != "PUBLISHED" || str(n, "publish_time") > now())
        conflict("通知尚未发布或已撤回");
    if (!c.db.count("SELECT count(*) FROM t_notice_receipt WHERE notice_id=? AND receiver_id=?",
                    {id, c.uid()})) {
        if (!owner && c.role() != "admin")
            denied("不在该通知的接收范围内");
        c.db.write("INSERT INTO t_notice_receipt(notice_id,receiver_id) VALUES(?,?)", {id, c.uid()});
    }
    c.db.write("UPDATE t_notice_receipt SET read_flag=1,read_at=? WHERE notice_id=? AND receiver_id=? AND "
               "read_flag=0",
               {now(), id, c.uid()});
    return {{"message", "已标记为已读"}};
}
} // namespace tpms
