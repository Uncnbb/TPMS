#include "tpms.h"
#include <regex>
namespace tpms {
static void contacts(const string &phone, const string &email) {
    static const std::regex mobile("[0-9]{11}"), mail(R"(^[^\s@]+@[^\s@]+\.[^\s@]+$)");
    if (!phone.empty() && !std::regex_match(phone, mobile))
        bad("手机号应为 11 位数字");
    if (!email.empty() && (email.size() > 254 || !std::regex_match(email, mail)))
        bad("邮箱格式不正确");
}
static void password_rule(const string &p) {
    int chars = 0;
    for (unsigned char ch : p)
        if ((ch & 0xc0) != 0x80)
            chars++;
    if (chars < 6 || chars > 128)
        bad("密码长度须为 6 至 128 个字符");
}
J login(Ctx &c, const J &b) {
    string account = pick(b, {"account", "username", "user", "code"}), p = str(b, "password");
    if (account.empty() || p.empty())
        bad("请输入账号和密码");
    auto row = c.db.one("SELECT * FROM t_user WHERE username=?", {account});
    if (row.is_null())
        throw Error(401, 10001, "账号或密码错误");
    int id = num(row, "user_id");
    c.user = user_view(c.db, id);
    long long t = epoch(), lock = row["locked_until"];
    if (lock > t)
        throw Error(423, 10003, "账号已锁定，请 " + std::to_string((lock - t + 59) / 60) + " 分钟后重试");
    if (str(row, "status") != "ACTIVE")
        throw Error(403, 10002, "账号已停用，请联系教务处");
    if (!password_matches(p, str(row, "password_hash"))) {
        int count = num(row, "fail_count") + 1;
        bool locked = count >= 5;
        c.db.write("UPDATE t_user SET fail_count=?,locked_until=? WHERE user_id=?",
                   {locked ? 0 : count, locked ? t + 600 : 0, id});
        throw Error(locked ? 423 : 401, locked ? 10003 : 10001,
                    locked ? "账号已锁定，请 10 分钟后重试" : "账号或密码错误", true);
    }
    long long expires = t + 3600 * token_hours;
    auto token = sign_jwt(id, config(c.db, "jwtSecret"), expires);
    c.db.write("UPDATE t_user SET fail_count=0,locked_until=0,last_login_at=? WHERE user_id=?",
               {now(), id});
    c.db.write("DELETE FROM t_auth_token WHERE expires_at<=? OR revoked=1", {t});
    c.db.write("INSERT INTO t_auth_token(token_id,user_id,expires_at) VALUES(?,?,?)",
               {digest(token), id, expires});
    audit(c, "登录系统", "账号", std::to_string(id));
    return {{"token", token}, {"serverTime", now()}, {"user", user_view(c.db, id)}};
}
void authenticate(Ctx &c, const string &token) {
    if (token.empty() || token.size() > 4096)
        throw Error(401, 10004, "请重新登录");
    c.token_hash = digest(token);
    auto id = c.db.count("SELECT user_id FROM t_auth_token WHERE token_id=? AND revoked=0 AND expires_at>?",
                         {c.token_hash, epoch()});
    if (!id || !jwt_valid(token, config(c.db, "jwtSecret"), id))
        throw Error(401, 10004, "会话已失效，请重新登录");
    c.user = user_view(c.db, id);
    if (str(c.user, "status") != "ACTIVE")
        throw Error(403, 10002, "账号已停用，请联系教务处");
}
J profile(Ctx &c, const string &action, const J &b) {
    if (action == "logout") {
        c.db.write("UPDATE t_auth_token SET revoked=1 WHERE token_id=?", {c.token_hash});
        audit(c, "退出系统", "账号", std::to_string(c.uid()));
        return {{"message", "已退出登录"}};
    }
    if (action == "password") {
        auto old = str(b, "oldPassword"), p = str(b, "newPassword");
        if (!password_matches(old,
                              c.db.scalar("SELECT password_hash FROM t_user WHERE user_id=?", {c.uid()})))
            bad("原密码不正确");
        password_rule(p);
        if (old == p)
            bad("新密码须与原密码不同");
        c.db.write("UPDATE t_user SET password_hash=?,must_change_password=0 WHERE user_id=?",
                   {password_hash(p), c.uid()});
        c.db.write("UPDATE t_auth_token SET revoked=1 WHERE user_id=? AND token_id<>?",
                   {c.uid(), c.token_hash});
        audit(c, "修改密码", "账号", std::to_string(c.uid()));
        return {{"message", "密码修改成功，其他会话已失效"}};
    }
    if (action == "avatar") {
        string url = required(b, "dataUrl", "请选择头像文件", 120000);
        auto comma = url.find(',');
        if (comma == string::npos)
            bad("头像格式不正确");
        string type = url.substr(0, comma), raw = decode64(url.substr(comma + 1));
        bool png = type == "data:image/png;base64" && raw.compare(0, 8, "\x89PNG\r\n\x1a\n", 8) == 0;
        bool jpg = type == "data:image/jpeg;base64" && raw.compare(0, 3, "\xff\xd8\xff", 3) == 0;
        bool webp = type == "data:image/webp;base64" && raw.size() > 12 && raw.substr(0, 4) == "RIFF" &&
                    raw.substr(8, 4) == "WEBP";
        if (!(png || jpg || webp) || raw.size() > 256 * 1024)
            bad("请选择 256 KB 以内的 PNG、JPEG 或 WebP 图片");
        c.db.write("UPDATE t_user SET avatar_url=? WHERE user_id=?", {url, c.uid()});
        audit(c, "更换头像", "账号", std::to_string(c.uid()));
    } else {
        auto phone = trim(str(b, "phone", str(c.user, "phone"))),
             email = trim(str(b, "email", str(c.user, "email")));
        contacts(phone, email);
        c.db.write("UPDATE t_user SET phone=?,email=? WHERE user_id=?", {phone, email, c.uid()});
        audit(c, "维护个人信息", "账号", std::to_string(c.uid()));
    }
    return {{"user", user_view(c.db, c.uid())}, {"message", "个人资料已保存"}};
}
J account_save(Ctx &c, const J &body, int id) {
    c.allow({"admin"});
    J v = id ? user_view(c.db, id) : J::object();
    J previous = v;
    v.update(body);
    string role = str(v, "role"), no = required(v, "number", "请填写学号或工号", 32),
           name = required(v, "name", "请填写姓名", 64);
    if (no.size() > 32 || no.find_first_of(" \t\r\n") != string::npos)
        bad("账号限 32 个字符，且不能含空格");
    int rid = c.db.count("SELECT role_id FROM t_role WHERE type=?", {role});
    if (!rid)
        bad("请选择有效角色");
    if (id && (role != str(previous, "role") || no != str(previous, "number")))
        bad("已建账号的角色和编号不可变更");
    auto phone = trim(str(v, "phone")), email = trim(str(v, "email"));
    contacts(phone, email);
    string department = pick(v, {"departmentId", "departmentName"}, role == "admin" ? "3" : "1");
    int dep = c.db.count("SELECT department_id FROM t_department WHERE department_id=? OR name=?",
                         {department, department});
    if (!dep)
        missing("院系不存在");
    string p = body.contains("password") ? str(body, "password") : "123456";
    if (!id) {
        password_rule(p);
        id = int(
            c.db.write("INSERT INTO t_user(username,password_hash,role_id,phone,email) VALUES(?,?,?,?,?)",
                       {no, password_hash(p), rid, phone, email}));
    } else
        c.db.write("UPDATE t_user SET phone=?,email=?,demo=0 WHERE user_id=?", {phone, email, id});
    if (role == "student") {
        string cls = pick(v, {"classId", "className"}, "1");
        int cid = c.db.count(
            "SELECT class_id FROM t_class_group WHERE (class_id=? OR name=?) AND department_id=?",
            {cls, cls, dep});
        if (!cid)
            missing("班级不存在或与院系不匹配");
        int year = num(v, "enrollYear", integer(today().substr(0, 4)));
        if (year < 1900 || year > 2199)
            bad("入学年份不正确");
        auto status = str(v, "studentStatus", "ENROLLED");
        if (status != "ENROLLED" && status != "SUSPENDED" && status != "GRADUATED" && status != "WITHDRAWN")
            bad("学籍状态不正确");
        c.db.write(
            "INSERT INTO "
            "t_student(user_id,student_no,name,department_id,class_id,major,enroll_year,school_status) "
            "VALUES(?,?,?,?,?,?,?,?)"
            " ON CONFLICT(user_id) DO UPDATE SET "
            "name=excluded.name,department_id=excluded.department_id,class_id=excluded.class_id,major="
            "excluded.major,enroll_year=excluded.enroll_year,school_status=excluded.school_status",
            {id, no, name, dep, cid, str(v, "major"), year, status});
    } else if (role == "teacher") {
        c.db.write("INSERT INTO t_teacher(user_id,teacher_no,name,department_id,title) VALUES(?,?,?,?,?) "
                   "ON CONFLICT(user_id) DO UPDATE SET "
                   "name=excluded.name,department_id=excluded.department_id,title=excluded.title",
                   {id, no, name, dep, str(v, "title")});
    } else
        c.db.write(
            "INSERT INTO t_admin(user_id,name,department_id,title) VALUES(?,?,?,?) ON CONFLICT(user_id) DO "
            "UPDATE SET name=excluded.name,department_id=excluded.department_id,title=excluded.title",
            {id, name, dep, str(v, "title")});
    auto updated = user_view(c.db, id);
    J changes = J::object();
    for (auto k : {"name", "departmentId", "classId", "studentStatus", "title"})
        if (previous.value(k, J(nullptr)) != updated[k])
            changes[k] = {previous.value(k, J(nullptr)), updated[k]};
    audit(c, previous.empty() ? "创建账号" : "修改人员", "账号", no, "成功", changes.dump());
    J out = {{"user", updated}, {"message", previous.empty() ? "账号已创建" : "人员资料已保存"}};
    if (previous.empty())
        out["initialPassword"] = p;
    return out;
}
J account_action(Ctx &c, int id, const string &action) {
    c.allow({"admin"});
    auto target = user_view(c.db, id);
    if (action == "disable" && id == c.uid())
        conflict("当前登录的管理员不能停用自己的账号");
    if (action == "reset-password")
        c.db.write("UPDATE t_user SET password_hash=?,must_change_password=1,fail_count=0,locked_until=0 "
                   "WHERE user_id=?",
                   {password_hash("123456"), id});
    else
        c.db.write("UPDATE t_user SET status=? WHERE user_id=?",
                   {action == "enable" ? "ACTIVE" : "DISABLED", id});
    if (action != "enable")
        c.db.write("UPDATE t_auth_token SET revoked=1 WHERE user_id=?", {id});
    string op = action == "enable" ? "启用账号" : action == "disable" ? "停用账号" : "重置密码";
    audit(c, op, "账号", str(target, "number"));
    return {{"message",
             action == "reset-password" ? "密码已重置为 123456，下一次登录须修改密码" : op + "成功"}};
}
} // namespace tpms
