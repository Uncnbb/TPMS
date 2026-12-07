#include "tpms.h"
#include <regex>
namespace tpms {
static void copy_database(sqlite3 *dst, sqlite3 *src) {
    auto b = sqlite3_backup_init(dst, "main", src, "main");
    if (!b)
        throw std::runtime_error("无法创建数据库快照");
    int rc = sqlite3_backup_step(b, -1), closed = sqlite3_backup_finish(b);
    if (rc != SQLITE_DONE || closed != SQLITE_OK)
        throw std::runtime_error("数据库快照复制失败");
}
static string snapshot(Ctx &c, const string &kind) {
    string name = "tpms-" + today() + "-" + random_hex(6) + ".db";
    auto dir = data_dir / "backups";
    auto tmp = dir / (name + ".part");
    try {
        {
            Db file(tmp);
            copy_database(file.handle, c.db.handle);
            file.exec("PRAGMA journal_mode=DELETE");
            if (file.scalar("PRAGMA quick_check") != "ok")
                throw std::runtime_error("备份校验失败");
        }
        fs::rename(tmp, dir / name);
        c.db.exec("BEGIN IMMEDIATE");
        try {
            c.db.write("INSERT INTO t_backup_log(filename,operator,kind) VALUES(?,?,?)",
                       {name, str(c.user, "name"), kind});
            audit(c, "备份数据库", "系统", name, "成功", kind);
            c.db.exec("COMMIT");
        } catch (...) {
            sqlite3_exec(c.db.handle, "ROLLBACK", nullptr, nullptr, nullptr);
            std::error_code e;
            fs::remove(dir / name, e);
            throw;
        }
        return name;
    } catch (...) {
        std::error_code e;
        fs::remove(tmp, e);
        throw;
    }
}
static int clear_examples(Ctx &c) {
    c.db.exec("BEGIN IMMEDIATE");
    int removed = 0;
    try {
        // Only seeded parent rows are candidates. Preserve any row needed by another record.
        for (auto [table, key] :
             std::vector<std::pair<string, string>>{{"t_notice", "notice_id"},
                                                    {"t_classroom_reservation", "reservation_id"},
                                                    {"t_leave_request", "leave_id"},
                                                    {"t_enrollment", "enrollment_id"},
                                                    {"t_course_schedule", "schedule_id"},
                                                    {"t_course", "course_id"},
                                                    {"t_classroom", "classroom_id"},
                                                    {"t_user", "user_id"}}) {
            string sql = "SELECT " + key + " id FROM " + table + " WHERE demo=1";
            if (table == "t_user")
                sql += " AND role_id<>3";
            if (table == "t_leave_request")
                sql +=
                    " AND NOT EXISTS(SELECT 1 FROM t_leave_read WHERE leave_id=t_leave_request.leave_id)";
            for (auto &r : c.db.rows(sql)) {
                try {
                    c.db.write("DELETE FROM " + table + " WHERE " + key + "=? AND demo=1", {r["id"]});
                    removed += sqlite3_changes(c.db.handle);
                } catch (const Error &e) {
                    if (e.code != 40004)
                        throw;
                }
            }
        }
        audit(c, "清空示例数据", "系统", "", "成功", "移除 " + std::to_string(removed) + " 条示例记录");
        c.db.exec("COMMIT");
    } catch (...) {
        c.db.exec("ROLLBACK");
        throw;
    }
    return removed;
}
J settings(Ctx &c, const string &action, const J &b) {
    c.allow({"admin"});
    auto &d = c.db;
    if (action == "get")
        return {{"semester", config(d, "semester")},
                {"termStart", config(d, "termStart")},
                {"backups", d.rows("SELECT filename,operator,kind,created_at createdAt FROM t_backup_log "
                                   "ORDER BY created_at DESC,filename")},
                {"database", "SQLite " + string(sqlite3_libversion())},
                {"version", "1.0.0"}};
    if (action == "term") {
        auto name = required(b, "semester", "请填写学期名称", 64),
             start = datefield(str(b, "termStart"), false);
        if (weekday(start) != 1)
            bad("第一教学周开始日期须为星期一");
        auto previous = config(d, "semester");
        set_config(d, "semester", name);
        set_config(d, "termStart", start);
        audit(c, "设置学期", "系统", "", "成功", previous + " → " + name + "，第一周 " + start);
        return {{"message", "当前学期已保存"}};
    }
    if (action == "backup") {
        auto name = snapshot(c, "手动备份");
        return {{"filename", name}, {"message", "备份已生成并校验"}};
    }
    if (b.value("confirm", false) != true)
        bad("请二次确认此操作");
    if (action == "clear-demo") {
        snapshot(c, "清理前自动备份");
        int n = clear_examples(c);
        return {{"removed", n}, {"message", "已清理 " + std::to_string(n) + " 条示例记录"}};
    }
    string name = str(b, "filename");
    static const std::regex allowed(R"(^tpms-[0-9]{4}-[0-9]{2}-[0-9]{2}-[0-9a-f]{12}\.db$)");
    if (!std::regex_match(name, allowed) ||
        !d.count("SELECT count(*) FROM t_backup_log WHERE filename=?", {name}) ||
        !fs::is_regular_file(data_dir / "backups" / name))
        missing("备份文件不存在");
    Db from(data_dir / "backups" / name);
    if (from.count("PRAGMA application_id") != 1414548819 || from.count("PRAGMA user_version") != 1 ||
        from.scalar("PRAGMA integrity_check") != "ok" || !from.rows("PRAGMA foreign_key_check").empty())
        bad("备份格式或完整性校验失败");
    string safety = snapshot(c, "恢复前自动备份");
    auto catalog = d.rows("SELECT * FROM t_backup_log");
    auto prepared = data_dir / "backups" / ("restore-" + random_hex(12) + ".part");
    try {
        Db stage(prepared);
        copy_database(stage.handle, from.handle);
        stage.exec("PRAGMA journal_mode=DELETE");
        stage.exec("BEGIN IMMEDIATE");
        for (auto &r : catalog)
            stage.write(
                "INSERT OR REPLACE INTO t_backup_log(filename,operator,kind,created_at) VALUES(?,?,?,?)",
                {r["filename"], r["operator"], r["kind"], r["created_at"]});
        stage.exec("DELETE FROM t_auth_token");
        set_config(stage, "jwtSecret", random_hex(32));
        Ctx restored{stage, c.user, c.ip, c.token_hash};
        audit(restored, "恢复数据库", "系统", name, "成功", "恢复前快照 " + safety);
        stage.exec("COMMIT");
        // SQLite commits the complete replacement in a single destination transaction.
        copy_database(d.handle, stage.handle);
    } catch (...) {
        std::error_code e;
        fs::remove(prepared, e);
        throw;
    }
    std::error_code cleanup;
    fs::remove(prepared, cleanup);
    return {{"message", "备份已恢复，请重新登录"}, {"requiresLogin", true}, {"safetyBackup", safety}};
}
} // namespace tpms
