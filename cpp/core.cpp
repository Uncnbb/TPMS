#include "tpms.h"
#include <charconv>
#include <ctime>
#include <iomanip>
#include <regex>
#include <sstream>

namespace tpms {
fs::path data_dir, root_dir;
int token_hours = 8;
string trim(string s) {
    auto a = s.find_first_not_of(" \t\r\n"), b = s.find_last_not_of(" \t\r\n");
    return a == string::npos ? "" : s.substr(a, b - a + 1);
}
string str(const J &o, const string &k, string fallback) {
    if (!o.is_object() || !o.contains(k) || o[k].is_null())
        return fallback;
    const auto &v = o[k];
    if (v.is_string())
        return v.get<string>();
    if (v.is_number() || v.is_boolean())
        return v.dump();
    return fallback;
}
string pick(const J &o, std::initializer_list<const char *> keys, string fallback) {
    for (auto k : keys)
        if (o.contains(k) && !o[k].is_null())
            return trim(str(o, k));
    return fallback;
}
int integer(const string &s, int fallback) {
    int v = 0;
    auto parsed = std::from_chars(s.data(), s.data() + s.size(), v);
    return parsed.ec == std::errc() && parsed.ptr == s.data() + s.size() ? v : fallback;
}
int num(const J &o, const string &k, int fallback) { return integer(str(o, k), fallback); }
string required(const J &o, const string &k, const string &message, int limit) {
    auto v = trim(str(o, k));
    if (v.empty())
        bad(message);
    if (v.size() > static_cast<size_t>(limit) * 4)
        bad("输入内容过长");
    return v;
}
long long epoch() { return static_cast<long long>(std::time(nullptr)); }
string now() {
    auto t = std::time(nullptr);
    std::tm local{};
#ifdef _WIN32
    localtime_s(&local, &t);
#else
    localtime_r(&t, &local);
#endif
    char buf[32];
    std::strftime(buf, sizeof(buf), "%Y-%m-%d %H:%M:%S", &local);
    return buf;
}
string today() { return now().substr(0, 10); }
string datefield(string s, bool with_time) {
    s = trim(s);
    if (s.size() > 10 && s[10] == 'T')
        s[10] = ' ';
    if (with_time && s.size() == 16)
        s += ":00";
    static const std::regex form(R"(^(\d{4})-(\d{2})-(\d{2})(?: (\d{2}):(\d{2}):(\d{2}))?$)");
    std::smatch m;
    if (s.size() != (with_time ? 19u : 10u) || !std::regex_match(s, m, form))
        bad("日期或时间格式不正确");
    int y = integer(m[1]), mo = integer(m[2]), d = integer(m[3]);
    int days[] = {
        0, 31, 28 + (y % 4 == 0 && (y % 100 != 0 || y % 400 == 0)), 31, 30, 31, 30, 31, 31, 30, 31, 30, 31};
    if (y < 1900 || y > 2199 || mo < 1 || mo > 12 || d < 1 || d > days[mo] || integer(m[4]) > 23 ||
        integer(m[5]) > 59 || integer(m[6]) > 59)
        bad("日期或时间无效");
    return s;
}
// Gregorian civil days from 1970-01-01, independent of daylight-saving time.
long long day_number(const string &d) {
    int y = integer(d.substr(0, 4)), m = integer(d.substr(5, 2)), n = integer(d.substr(8, 2));
    y -= m <= 2;
    int era = y / 400, yr = y - era * 400;
    return era * 146097 + yr * 365 + yr / 4 - yr / 100 + (153 * (m + (m > 2 ? -3 : 9)) + 2) / 5 + n - 1 -
           719468;
}
int weekday(const string &d) { return int(((day_number(d) + 3) % 7 + 7) % 7) + 1; }
int weeks_mask(const string &s) {
    static const std::regex valid(R"(^[0-9]{1,2}(-[0-9]{1,2})?(,[0-9]{1,2}(-[0-9]{1,2})?)*$)");
    if (s.size() > 100 || !std::regex_match(s, valid))
        bad("周次格式应为 1-16 或 1-8,10");
    int mask = 0;
    std::istringstream input(s);
    string item;
    while (std::getline(input, item, ',')) {
        auto pos = item.find('-');
        int a = integer(item.substr(0, pos)), b = pos == string::npos ? a : integer(item.substr(pos + 1));
        if (a < 1 || b > 30 || a > b)
            bad("教学周须在第 1 至 30 周之间");
        for (int n = a; n <= b; n++)
            mask |= 1 << (n - 1);
    }
    return mask;
}
string read_file(const fs::path &p) {
    std::ifstream in(p, std::ios::binary);
    if (!in)
        throw std::runtime_error("无法读取 " + p.u8string());
    return string(std::istreambuf_iterator<char>(in), {});
}
static void dbfail(sqlite3 *h) {
    int ec = sqlite3_extended_errcode(h);
    if (ec == SQLITE_CONSTRAINT_UNIQUE || ec == SQLITE_CONSTRAINT_PRIMARYKEY)
        conflict("编号或记录已存在");
    if (ec == SQLITE_CONSTRAINT_FOREIGNKEY)
        conflict("该记录已被其他业务使用");
    if (ec == SQLITE_BUSY || ec == SQLITE_LOCKED)
        throw Error(503, 50003, "数据正在更新，请稍后重试");
    throw std::runtime_error(sqlite3_errmsg(h));
}
static void on_day(sqlite3_context *ctx, int, sqlite3_value **v) {
    try {
        auto txt = [&](int i) {
            auto s = sqlite3_value_text(v[i]);
            return s ? string(reinterpret_cast<const char *>(s)) : "";
        };
        auto date = txt(0), start = txt(1);
        auto delta = day_number(date) - day_number(start);
        sqlite3_result_int(ctx, delta >= 0 && delta < 210 && weekday(date) == sqlite3_value_int(v[3]) &&
                                    (weeks_mask(txt(2)) & (1 << (delta / 7))));
    } catch (...) {
        sqlite3_result_int(ctx, 0);
    }
}
static void overlaps(sqlite3_context *ctx, int, sqlite3_value **v) {
    try {
        auto t = [&](int i) {  return string(reinterpret_cast<const char  *>(sqlite3_value_text(v[i]))); };
        auto a = day_number(t(0)), b = day_number(t(2));
        int ma = weeks_mask(t(1)), mb = weeks_mask(t(3));
        // Both first-week dates are Mondays. Compare absolute weeks, including different terms.
        auto shift = (a - b) / 7;
        bool found = false;
        for (int i = 0; i < 30; i++)
            if ((ma & (1 << i)) && i + shift >= 0 && i + shift < 30 && (mb & (1 << (i + shift)))) {
                found = true;
                break;
            }
        sqlite3_result_int(ctx, found);
    } catch (...) {
        sqlite3_result_int(ctx, 0);
    }
}
Db::Db(const fs::path &p) {
    if (sqlite3_open_v2(p.u8string().c_str(), &handle,
                        SQLITE_OPEN_READWRITE | SQLITE_OPEN_CREATE | SQLITE_OPEN_FULLMUTEX,
                        nullptr) != SQLITE_OK) {
        sqlite3_close(handle);
        throw std::runtime_error("无法打开数据库");
    }
    sqlite3_busy_timeout(handle, 10000);
    sqlite3_create_function(handle, "on_day", 4, SQLITE_UTF8 | SQLITE_DETERMINISTIC, nullptr, on_day,
                            nullptr, nullptr);
    sqlite3_create_function(handle, "overlap_weeks", 4, SQLITE_UTF8 | SQLITE_DETERMINISTIC, nullptr,
                            overlaps, nullptr, nullptr);
    exec("PRAGMA foreign_keys=ON");
}
Db::~Db() { sqlite3_close(handle); }
void Db::exec(const string &sql) {
    if (sqlite3_exec(handle, sql.c_str(), nullptr, nullptr, nullptr) != SQLITE_OK)
        dbfail(handle);
}
J Db::rows(const string &sql, const Args &args) {
    sqlite3_stmt *raw = nullptr;
    if (sqlite3_prepare_v2(handle, sql.c_str(), -1, &raw, nullptr) != SQLITE_OK)
        dbfail(handle);
    std::unique_ptr<sqlite3_stmt, decltype(&sqlite3_finalize)> statement(raw, sqlite3_finalize);
    int i = 0;
    for (auto &v : args) {
        ++i;
        int rc;
        if (v.is_null())
            rc = sqlite3_bind_null(raw, i);
        else if (v.is_number_integer())
            rc = sqlite3_bind_int64(raw, i, v.get<long long>());
        else if (v.is_boolean())
            rc = sqlite3_bind_int(raw, i, v.get<bool>());
        else if (v.is_number_float())
            rc = sqlite3_bind_double(raw, i, v.get<double>());
        else {
            auto s = v.get<string>();
            rc = sqlite3_bind_text(raw, i, s.data(), int(s.size()), SQLITE_TRANSIENT);
        }
        if (rc != SQLITE_OK)
            dbfail(handle);
    }
    J result = J::array();
    int rc;
    while ((rc = sqlite3_step(raw)) == SQLITE_ROW) {
        J row = J::object();
        for (int c = 0; c < sqlite3_column_count(raw); c++) {
            string k = sqlite3_column_name(raw, c);
            switch (sqlite3_column_type(raw, c)) {
            case SQLITE_INTEGER:
                row[k] = sqlite3_column_int64(raw, c);
                break;
            case SQLITE_FLOAT:
                row[k] = sqlite3_column_double(raw, c);
                break;
            case SQLITE_NULL:
                row[k] = nullptr;
                break;
            default:
                row[k] = string(reinterpret_cast<const char *>(sqlite3_column_text(raw, c)),
                                sqlite3_column_bytes(raw, c));
            }
        }
        result.push_back(std::move(row));
    }
    if (rc != SQLITE_DONE)
        dbfail(handle);
    return result;
}
J Db::one(const string &sql, const Args &a) {
    auto r = rows(sql, a);
    return r.empty() ? J(nullptr) : r[0];
}
J Db::scalar(const string &sql, const Args &a, J f) {
    auto r = one(sql, a);
    return r.is_null() || r.begin()->is_null() ? f : r.begin().value();
}
int Db::count(const string &sql, const Args &a) { return scalar(sql, a, 0).get<int>(); }
long long Db::write(const string &sql, const Args &a) {
    rows(sql, a);
    return sqlite3_last_insert_rowid(handle);
}
void Ctx::allow(std::initializer_list<string> roles) const {
    if (std::find(roles.begin(), roles.end(), role()) == roles.end())
        denied();
}
J page(Db &db, string sql, Args args, const J &q, std::vector<string> fields, string order,
       std::vector<string> filters) {
    sql = " FROM (" + sql + ") AS listed WHERE 1=1";
    for (auto &col : filters)
        if (!str(q, col).empty()) {
            sql += " AND CAST(" + col + " AS TEXT)=?";
            args.push_back(str(q, col));
        }
    string keyword = trim(str(q, "keyword"));
    if (!keyword.empty() && !fields.empty()) {
        string expr;
        for (auto &f : fields) {
            if (!expr.empty())
                expr += " OR ";
            expr += "instr(lower(coalesce(" + f + ",'')),lower(?))>0";
            args.push_back(keyword);
        }
        sql += " AND (" + expr + ")";
    }
    int total = db.count("SELECT count(*)" + sql, args);
    int size = std::clamp(num(q, "pageSize", num(q, "page_size", 20)), 1, 200);
    int n = std::clamp(num(q, "page", 1), 1, std::max(1, (total + size - 1) / size));
    auto sort = str(q, "sort");
    if (!sort.empty()) {
        sqlite3_stmt *raw = nullptr;
        if (sqlite3_prepare_v2(db.handle, ("SELECT *" + sql + " LIMIT 0").c_str(), -1, &raw, nullptr) !=
            SQLITE_OK)
            dbfail(db.handle);
        std::unique_ptr<sqlite3_stmt, decltype(&sqlite3_finalize)> meta(raw, sqlite3_finalize);
        for (int i = 0; i < sqlite3_column_count(raw); i++)
            if (sort == sqlite3_column_name(raw, i)) {
                order = "\"" + sort + "\"" + (str(q, "dir") == "desc" ? " DESC" : " ASC");
                break;
            }
    }
    args.push_back(size);
    args.push_back((n - 1) * size);
    return {{"items", db.rows("SELECT *" + sql + " ORDER BY " + order + " LIMIT ? OFFSET ?", args)},
            {"total", total},
            {"page", n},
            {"pageSize", size},
            {"page_size", size}};
}
string config(Db &d, const string &k) {
    return d.scalar("SELECT value FROM t_system_config WHERE key=?", {k}, "");
}
void set_config(Db &d, const string &k, const string &v) {
    d.write("INSERT INTO t_system_config VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
            {k, v});
}
void audit(Ctx &c, const string &action, const string &type, const string &id, const string &result,
           const string &detail) {
    c.db.write("INSERT INTO "
               "t_audit_log(user_id,user_name,role_name,action,object_type,object_id,result,ip,detail) "
               "VALUES(?,?,?,?,?,?,?,?,?)",
               {c.uid() ? J(c.uid()) : J(nullptr), str(c.user, "name", "未登录用户"),
                str(c.user, "roleName", "访客"), action, type, id, result, c.ip, detail});
}
string biz(Db &d, const string &prefix) {
    string date = today();
    date.erase(std::remove(date.begin(), date.end(), '-'), date.end());
    string key = "seq." + prefix + date;
    int n = integer(config(d, key)) + 1;
    set_config(d, key, std::to_string(n));
    return prefix + date + (n < 10 ? "0" : "") + std::to_string(n);
}
J user_view(Db &d, int id, bool detail) {
    auto u = d.one(
        "SELECT v.*,u.avatar_url avatarUrl FROM v_user v JOIN t_user u ON u.user_id=v.id WHERE v.id=?",
        {id});
    if (u.is_null())
        missing("账号不存在");
    u["mustChangePassword"] = num(u, "mustChangePassword") != 0;
    if (detail) {
        auto extra = d.one("SELECT fail_count failCount,CASE WHEN locked_until>0 THEN "
                           "datetime(locked_until,'unixepoch','localtime') ELSE '' END lockedUntil FROM "
                           "t_user WHERE user_id=?",
                           {id});
        u.update(extra);
    }
    return u;
}
} // namespace tpms
