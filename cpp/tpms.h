#pragma once
#include "json.hpp"
#include "sqlite3.h"
#include <algorithm>
#include <chrono>
#include <filesystem>
#include <fstream>
#include <map>
#include <memory>
#include <optional>
#include <set>
#include <stdexcept>
#include <string>
#include <vector>

namespace tpms {
using J = nlohmann::json;
using std::string;
using Args = std::vector<J>;
namespace fs = std::filesystem;
struct Error : std::runtime_error {
    int http, code;
    bool keep;
    Error(int h, int c, const string &m, bool k = false)
        : std::runtime_error(m), http(h), code(c), keep(k) {}
};
[[noreturn]] inline void bad(const string &m) { throw Error(400, 40001, m); }
[[noreturn]] inline void missing(const string &m) { throw Error(404, 40002, m); }
[[noreturn]] inline void denied(const string &m = "没有此操作的权限") { throw Error(403, 40003, m); }
[[noreturn]] inline void conflict(const string &m) { throw Error(409, 40004, m); }
string trim(string s);
string str(const J &o, const string &key, string fallback = "");
string pick(const J &o, std::initializer_list<const char *> keys, string fallback = "");
int num(const J &o, const string &key, int fallback = 0);
int integer(const string &s, int fallback = 0);
string required(const J &o, const string &k, const string &message, int limit = 4000);
string datefield(string s, bool with_time);
long long day_number(const string &date);
int weekday(const string &date);
string today();
string now();
long long epoch();
int weeks_mask(const string &weeks);
string read_file(const fs::path &path);
string random_hex(size_t n);
string digest(const string &text);
string password_hash(const string &password);
bool password_matches(const string &password, const string &stored);
string sign_jwt(int uid, const string &secret, long long expires);
bool jwt_valid(const string &token, const string &secret, int uid);
string decode64(const string &data);
struct Db {
    sqlite3 *handle = nullptr;
    explicit Db(const fs::path &path);
    ~Db();
    Db(const Db &) = delete;
    void exec(const string &sql);
    J rows(const string &sql, const Args &args = {});
    J one(const string &sql, const Args &args = {});
    J scalar(const string &sql, const Args &args = {}, J fallback = nullptr);
    int count(const string &sql, const Args &args = {});
    long long write(const string &sql, const Args &args = {});
};
struct Ctx {
    Db &db;
    J user = J::object();
    string ip, token_hash;
    int uid() const { return num(user, "id"); }
    int sid() const { return num(user, "studentId"); }
    int tid() const { return num(user, "teacherId"); }
    string role() const { return str(user, "role"); }
    void allow(std::initializer_list<string> roles) const;
};
extern fs::path data_dir, root_dir;
extern int token_hours;
void initialize();
J page(Db &db, string sql, Args args, const J &query, std::vector<string> fields, string order,
       std::vector<string> filters = {});
string config(Db &db, const string &key);
void set_config(Db &db, const string &key, const string &value);
void audit(Ctx &c, const string &action, const string &type = "", const string &id = "",
           const string &result = "成功", const string &detail = "");
string biz(Db &db, const string &prefix);
J user_view(Db &db, int uid, bool detail = false);
J login(Ctx &c, const J &body);
void authenticate(Ctx &c, const string &token);
J profile(Ctx &c, const string &action, const J &body);
J account_save(Ctx &c, const J &body, int id = 0);
J account_action(Ctx &c, int id, const string &action);
J schedule_list(Ctx &c, J query, bool mine = false);
J enroll(Ctx &c, const J &body, bool drop = false);
J course_save(Ctx &c, const J &body, int id = 0);
J course_action(Ctx &c, int id, const string &action, const J &body);
J save_schedule(Ctx &c, const J &body);
J room_save(Ctx &c, const J &body, int id = 0);
J room_action(Ctx &c, int id, const string &action, const J &body);
J room_list(Ctx &c, const J &query, bool admin);
J resolve_room(Db &db, const string &value);
J checked_slot(const J &b, const string &start = "periodStart", const string &end = "periodEnd");
void check_schedule(Db &db, const J &s, int exclude);
void check_room_date(Db &db, int room, const string &date, int start, int end, const string &exclude = "");
J submit(Ctx &c, const string &type, const J &body);
J cancel(Ctx &c, const string &type, const string &id);
J reservation_update(Ctx &c, const string &id, const J &body, bool finish);
J applications(Ctx &c, const string &type, J query);
J approval(Ctx &c, const string &id, bool approve, const J &body);
J detail_application(Ctx &c, const string &id);
J teaching(Ctx &c, const string &action, J query);
J leave_read(Ctx &c, const string &id);
J publish(Ctx &c, const J &body, bool internal = false);
J notice_list(Ctx &c, J query);
J notice_action(Ctx &c, const string &id, const string &action, const J &query);
J dashboard(Ctx &c);
J bootstrap(Ctx &c);
J options(Ctx &c);
J search(Ctx &c, const J &q);
J logs(Ctx &c, const J &q);
J settings(Ctx &c, const string &action, const J &b);
} // namespace tpms
