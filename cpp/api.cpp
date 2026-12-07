#include "tpms.h"
#define CPPHTTPLIB_LISTEN_BACKLOG 256
#include "httplib.h"
#include <deque>
#include <iostream>
#include <mutex>
#include <shared_mutex>
#include <sstream>
#ifdef _WIN32
#include <shellapi.h>
#endif
namespace tpms {
static std::shared_mutex maintenance;
static std::mutex rate_lock, log_lock;
static std::map<string, std::deque<long long>> attempts;
static string log_level = "info";
static void server_log(const string &s) {
    std::lock_guard<std::mutex> guard(log_lock);
    std::ofstream f(data_dir / "server.log", std::ios::app);
    f << now() << " " << s << "\n";
}
static void rate_check(const string &ip) {
    std::lock_guard<std::mutex> lock(rate_lock);
    long long t = epoch();
    for (auto it = attempts.begin(); it != attempts.end();) {
        auto &q = it->second;
        while (!q.empty() && q.front() <= t - 60)
            q.pop_front();
        if (q.empty())
            it = attempts.erase(it);
        else
            ++it;
    }
    auto &q = attempts[ip];
    if (q.size() >= 30)
        throw Error(429, 40029, "登录尝试过于频繁，请稍后再试");
    q.push_back(t);
}
static std::vector<string> segments(const string &path) {
    std::vector<string> parts;
    std::istringstream in(path);
    string word;
    while (std::getline(in, word, '/'))
        if (!word.empty())
            parts.push_back(word);
    return parts;
}
static J dispatch(Ctx &c, const string &method, const string &path, const J &b, J q) {
    const bool get = method == "GET", post = method == "POST", put = method == "PUT",
               del = method == "DELETE";
    if (post && path == "auth/logout")
        return profile(c, "logout", b);
    if (get && path == "bootstrap")
        return bootstrap(c);
    if (get && path == "users/me")
        return c.user;
    if (put && path == "users/me/password")
        return profile(c, "password", b);
    if (c.user.value("mustChangePassword", false))
        throw Error(403, 10005, "首次登录或密码已重置，请先修改密码");
    if (put && path == "users/me")
        return profile(c, "contact", b);
    if (post && path == "users/me/avatar")
        return profile(c, "avatar", b);
    if (get && (path == "dashboard" || path == "stats/dashboard"))
        return dashboard(c);
    if (get && path == "options")
        return options(c);
    if (get && path == "search")
        return search(c, q);
    if (get && path == "courses")
        return schedule_list(c, q, str(q, "scope") == "mine");
    if (get && path == "classrooms")
        return room_list(c, q, false);
    if (path == "enrollments") {
        c.allow({"student"});
        if (get)
            return schedule_list(c, q, true);
        if (post)
            return enroll(c, b);
    }
    if (post && path == "enrollments/drop")
        return enroll(c, b, true);
    auto p = segments(path);
    size_t n = p.size();
    if (n == 0)
        missing("接口不存在");
    if (n == 3 && post && p[0] == "enrollments" && p[2] == "drop")
        return enroll(c, {{"enrollmentId", p[1]}}, true);
    static const std::map<string, string> kinds = {
        {"reservations", "classroom"}, {"leaves", "leave"}, {"schedule-changes", "change"}};
    if (kinds.count(p[0])) {
        auto type = kinds.at(p[0]);
        if (n == 1 && get)
            return applications(c, type, q);
        if (n == 1 && post)
            return submit(c, type, b);
        if (n == 2 && get)
            return detail_application(c, p[1]);
        if (n == 2 && put && type == "classroom")
            return reservation_update(c, p[1], b, false);
        if (n == 3 && post && p[2] == "cancel")
            return cancel(c, type, p[1]);
        if (n == 3 && post && type == "leave" && p[2] == "read")
            return leave_read(c, p[1]);
        if (n == 3 && post && type == "classroom" && p[2] == "finish")
            return reservation_update(c, p[1], b, true);
    }
    if (get && path == "applications")
        return applications(c, "mine", q);
    if (p[0] == "approvals") {
        c.allow({"admin"});
        if (get && n == 1)
            return applications(c, "pending", q);
        if (get && n == 2) {
            if (p[1] == "pending" || p[1] == "history" || p[1] == "all")
                return applications(c, p[1], q);
            return detail_application(c, p[1]);
        }
        if (n == 3 && post && (p[2] == "approve" || p[2] == "reject"))
            return approval(c, p[1], p[2] == "approve", b);
    }
    if (p[0] == "teacher") {
        if (get && n == 2 && (p[1] == "students" || p[1] == "leaves"))
            return teaching(c, p[1], q);
        if (post && n == 4 && p[1] == "leaves" && p[3] == "read")
            return leave_read(c, p[2]);
    }
    if (p[0] == "notices") {
        if (n == 1 && get)
            return notice_list(c, q);
        if (n == 1 && post)
            return publish(c, b);
        if (n == 3 && ((post && (p[2] == "read" || p[2] == "withdraw")) || (get && p[2] == "receipts")))
            return notice_action(c, p[1], p[2], q);
    }
    if (p[0] == "admin" && n >= 2) {
        c.allow({"admin"});
        string group = p[1];
        int id = n > 2 ? integer(p[2]) : 0;
        if (group == "users") {
            if (n == 2 && get)
                return page(c.db, "SELECT * FROM v_user", {}, q,
                            {"number", "name", "roleName", "departmentName", "className", "studentStatus",
                             "status", "lastLoginAt"},
                            "number", {"role", "status", "departmentId", "classId"});
            if (n == 2 && post)
                return account_save(c, b);
            if (n == 3 && get)
                return user_view(c.db, id, true);
            if (n == 3 && put && id > 0)
                return account_save(c, b, id);
            if (n == 4 && post && (p[3] == "enable" || p[3] == "disable" || p[3] == "reset-password"))
                return account_action(c, id, p[3]);
        }
        if (group == "courses") {
            if (n == 2 && get)
                return page(c.db, "SELECT * FROM v_course", {}, q,
                            {"courseNo", "courseName", "teacherName", "courseType", "credit", "capacity",
                             "enrolledCount", "status", "semester"},
                            "courseNo", {"status", "teacherId", "semester"});
            if (n == 2 && post)
                return course_save(c, b);
            if (n == 3 && put && id > 0)
                return course_save(c, b, id);
            if (n == 3 && del)
                return course_action(c, id, "delete", b);
            if (n == 4 && post && p[3] == "status")
                return course_action(c, id, "status", b);
        }
        if (path == "admin/schedules") {
            if (post)
                return save_schedule(c, b);
            if (get) {
                q["term"] = "all";
                return schedule_list(c, q);
            }
        }
        if (group == "classrooms") {
            if (n == 2 && get)
                return room_list(c, q, true);
            if (n == 2 && post)
                return room_save(c, b);
            if (n == 3 && put && id > 0)
                return room_save(c, b, id);
            if (n == 3 && del)
                return room_action(c, id, "delete", b);
            if (n == 4 && post && p[3] == "status")
                return room_action(c, id, "status", b);
        }
        if (path == "admin/logs" && get)
            return logs(c, q);
        if (path == "admin/settings") {
            if (get)
                return settings(c, "get", b);
            if (put)
                return settings(c, "term", b);
        }
        if (n == 3 && group == "settings" && post &&
            (p[2] == "backup" || p[2] == "restore" || p[2] == "clear-demo"))
            return settings(c, p[2], b);
    }
    missing("接口不存在");
}
static void response(httplib::Response &r, int status, int code, const string &message, const J &data) {
    r.status = status;
    r.set_header("Cache-Control", "no-store");
    r.set_content(J{{"code", code}, {"message", message}, {"data", data}}.dump(),
                  "application/json; charset=utf-8");
}
static void api(const httplib::Request &req, httplib::Response &res) {
    string path = req.path.substr(8);
    try {
        if (path == "health" && req.method == "GET") {
            response(res, 200, 0, "success", {{"service", "TPMS"}, {"version", "1.0.0"}});
            return;
        }
        bool login_req = path == "auth/login" && req.method == "POST";
        if (login_req) {
            if (req.body.size() > 65536)
                throw Error(413, 40013, "登录请求体超过 64 KB");
            rate_check(req.remote_addr);
        }
        J b = J::object(), q = J::object();
        if (!req.body.empty()) {
            b = J::parse(req.body, nullptr, false);
            if (!b.is_object())
                bad("请求体须为 JSON 对象");
        }
        for (const auto &[k, v] : req.params)
            q[k] = v;
        bool special =
            req.method == "POST" && (path == "admin/settings/backup" || path == "admin/settings/restore" ||
                                     path == "admin/settings/clear-demo");
        std::shared_lock<std::shared_mutex> read(maintenance, std::defer_lock);
        std::unique_lock<std::shared_mutex> exclusive(maintenance, std::defer_lock);
        if (special)
            exclusive.lock();
        else
            read.lock();
        Db db(data_dir / "tpms.db");
        Ctx c{db};
        c.ip = req.remote_addr;
        bool tx = false;
        try {
            if (!special) {
                db.exec(req.method == "GET" ? "BEGIN" : "BEGIN IMMEDIATE");
                tx = true;
            }
            J data;
            if (login_req)
                data = login(c, b);
            else {
                auto auth = req.get_header_value("Authorization");
                authenticate(c, auth.rfind("Bearer ", 0) == 0 ? auth.substr(7) : "");
                data = dispatch(c, req.method, path, b, q);
            }
            if (tx) {
                db.exec("COMMIT");
                tx = false;
            }
            response(res, 200, 0, "success", data);
        } catch (const Error &e) {
            if (tx) {
                db.exec(e.keep ? "COMMIT" : "ROLLBACK");
                tx = false;
            }
            if (login_req || e.http == 403 || req.method != "GET")
                audit(c, login_req ? "登录系统" : "请求被拒绝", "接口", path, "失败", e.what());
            throw;
        } catch (...) {
            if (tx)
                db.exec("ROLLBACK");
            throw;
        }
    } catch (const Error &e) {
        response(res, e.http, e.code, e.what(), nullptr);
    } catch (const J::exception &) {
        response(res, 400, 40001, "请求字段类型不正确", nullptr);
    } catch (const std::exception &e) {
        server_log(path + " " + e.what());
        response(res, 500, 50001, "服务暂时无法完成操作，请查看运行日志", nullptr);
    }
}
int run(const std::vector<string> &args) {
    auto executable = fs::absolute(fs::u8path(args[0]));
    root_dir = executable.parent_path().parent_path();
    int port = 5000;
    string host = "127.0.0.1";
    fs::path given_data;
    for (size_t i = 1; i < args.size(); i++) {
        if (i + 1 >= args.size())
            throw std::runtime_error("参数缺少取值");
        auto k = args[i], v = args[++i];
        if (k == "--port")
            port = integer(v);
        else if (k == "--data-dir")
            given_data = fs::u8path(v);
        else if (k == "--root")
            root_dir = fs::u8path(v);
        else if (k == "--host")
            host = v;
        else if (k == "--token-hours")
            token_hours = integer(v);
        else if (k == "--log-level")
            log_level = v;
        else
            throw std::runtime_error("未知参数 " + k);
    }
    if (port < 1 || port > 65535 || token_hours < 1 || token_hours > 168)
        throw std::runtime_error("启动参数无效");
    data_dir = given_data.empty() ? root_dir / "data" : given_data;
    initialize();
    httplib::Server svr;
    svr.new_task_queue = []() {  return new httplib::ThreadPool(12); };
    svr.set_payload_max_length(512 * 1024);
    svr.set_read_timeout(12, 0);
    svr.set_write_timeout(15, 0);
    svr.set_default_headers(
        {{"X-Content-Type-Options", "nosniff"},
         {"Referrer-Policy", "same-origin"},
         {"X-Frame-Options", "DENY"},
         {"Content-Security-Policy",
          "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; "
          "connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'"}});
    string route = R"(/api/v1/.*)";
    svr.Get(route, api);
    svr.Post(route, api);
    svr.Put(route, api);
    svr.Delete(route, api);
    if (!svr.set_mount_point("/", (root_dir / "web").u8string()))
        throw std::runtime_error("找不到 web 目录");
    svr.set_error_handler([](const httplib::Request &r, httplib::Response &s) {
        if (r.path.rfind("/api/", 0) == 0 && s.body.empty())
            response(s, s.status, s.status == 413 ? 40013 : 40002,
                     s.status == 413 ? "请求体过大" : "接口不存在", nullptr);
    });
    if (log_level != "error")
        server_log("TPMS listening at " + host + ":" + std::to_string(port));
    if (!svr.bind_to_port(host, port))
        throw std::runtime_error("端口无法监听，请检查端口占用");
#ifdef _WIN32
    auto eventName = L"Local\\TPMS_STOP_" + std::to_wstring(GetCurrentProcessId());
    HANDLE event = CreateEventW(nullptr, TRUE, FALSE, eventName.c_str());
    if (!event)
        throw std::runtime_error("无法创建本机停止信号");
    std::thread stopper([&]() {
        WaitForSingleObject(event, INFINITE);
        svr.stop();
    });
    bool listened = svr.listen_after_bind();
    SetEvent(event);
    stopper.join();
    CloseHandle(event);
#else
    bool listened = svr.listen_after_bind();
#endif
    if (!listened)
        throw std::runtime_error("HTTP 服务启动失败");
    return 0;
}
} // namespace tpms
int main(int argc, char **argv) {
    try {
        std::vector<std::string> args;
#ifdef _WIN32
        int n;
        auto wide = CommandLineToArgvW(GetCommandLineW(), &n);
        if (!wide)
            return 1;
        for (int i = 0; i < n; i++)
            args.push_back(std::filesystem::path(wide[i]).u8string());
        LocalFree(wide);
#else
        args.assign(argv, argv + argc);
#endif
        return tpms::run(args);
    } catch (const std::exception &e) {
        std::cerr << e.what() << std::endl;
        if (!tpms::data_dir.empty()) {
            std::ofstream log(tpms::data_dir / "startup.log", std::ios::app);
            log << tpms::now() << " " << e.what() << "\n";
        }
        return 1;
    }
}
