#include "tpms.h"
namespace tpms {
static void seed(Db &d) {
    d.exec("INSERT INTO t_role VALUES(1,'student','学生'),(2,'teacher','教师'),(3,'admin','教务管理员');"
           "INSERT INTO t_department VALUES(1,'计算机科学与工程学院'),(2,'信息工程学院'),(3,'教务处');"
           "INSERT INTO t_class_group VALUES(1,'软件工程 2301 班',1),(2,'软件工程 2302 班',1),(3,'信息工程 "
           "2301 班',2)");
    auto date = today();
    int y = integer(date.substr(0, 4)), m = integer(date.substr(5, 2));
    bool autumn = m >= 8 || m == 1;
    int year = y - (m == 1);
    string sem = std::to_string(year - (autumn ? 0 : 1)) + "–" + std::to_string(year + (autumn ? 1 : 0)) +
                 " 学年" + (autumn ? "秋季" : "春季");
    string anchor = std::to_string(year) + (autumn ? "-08-01" : "-02-01");
    string start =
        d.scalar("SELECT date(?,?)", {anchor, "-" + std::to_string(weekday(anchor) - 1) + " days"});
    set_config(d, "semester", sem);
    set_config(d, "termStart", start);
    set_config(d, "jwtSecret", random_hex(32));
    const char *people[][3] = {
        {"2023080909001", "学生甲", "student"}, {"2023080909002", "学生乙", "student"},
        {"2023080909003", "学生丙", "student"}, {"2023080909004", "学生丁", "student"},
        {"T2018007", "教师甲", "teacher"},      {"T2019012", "教师乙", "teacher"},
        {"A2012003", "管理员甲", "admin"}};
    for (int i = 0; i < 7; i++) {
        string role = people[i][2];
        auto id = d.write("INSERT INTO t_user(username,password_hash,role_id,demo) VALUES(?,?,?,1)",
                          {people[i][0], password_hash("123456"),
                           role == "student"   ? 1
                           : role == "teacher" ? 2
                                               : 3});
        if (role == "student")
            d.write(
                "INSERT INTO t_student(user_id,student_no,name,department_id,class_id,major,enroll_year) "
                "VALUES(?,?,?,1,?,'软件工程',2023)",
                {id, people[i][0], people[i][1], i < 3 ? 1 : 2});
        else if (role == "teacher")
            d.write("INSERT INTO t_teacher(user_id,teacher_no,name,department_id,title) "
                    "VALUES(?,?,?,1,'副教授')",
                    {id, people[i][0], people[i][1]});
        else
            d.write("INSERT INTO t_admin(user_id,name,department_id,title) VALUES(?,?,3,'教务干事')",
                    {id, people[i][1]});
    }
    d.exec(
        "INSERT INTO t_classroom(room_no,building,capacity,room_type,demo) VALUES"
        "('A101','第一教学楼',80,'阶梯教室',1),('B202','第二教学楼',60,'多媒体教室',1),('C301','实验教学楼'"
        ",30,'研讨教室',1),('A203','第一教学楼',48,'多媒体教室',1),('B305','第二教学楼',36,'实验室',1)");
    const char *courses[][3] = {{"CS301", "软件工程", "专业必修"},
                                {"CS204", "数据结构与算法", "专业必修"},
                                {"CS215", "数据库系统", "专业必修"},
                                {"GE108", "科技写作与表达", "通识选修"},
                                {"CS310", "人机交互设计", "专业选修"}};
    int teachers[] = {1, 1, 2, 2, 1}, rooms[] = {1, 2, 1, 4, 5}, days[] = {1, 2, 4, 3, 5},
        periods[] = {1, 3, 1, 5, 3};
    for (int i = 0; i < 5; i++) {
        auto id = d.write("INSERT INTO "
                          "t_course(course_no,course_name,credit,course_type,teacher_id,capacity,enroll_"
                          "start,enroll_end,semester,term_start,demo)"
                          " VALUES(?,?,?,?,?,?,datetime('now','localtime','-7 "
                          "days'),datetime('now','localtime','+60 days'),?,?,1)",
                          {courses[i][0], courses[i][1], i < 3 ? 3 : 2, courses[i][2], teachers[i],
                           i == 0 ? 60 : 30, sem, start});
        d.write("INSERT INTO "
                "t_course_schedule(course_id,teacher_id,classroom_id,semester,weeks,weekday,period_start,"
                "period_end,demo) VALUES(?,?,?,?,'1-28',?,?,?,1)",
                {id, teachers[i], rooms[i], sem, days[i], periods[i], periods[i] + 1});
    }
    d.exec("INSERT INTO t_enrollment(student_id,schedule_id,demo) "
           "VALUES(1,2,1),(1,3,1),(2,1,1),(2,2,1),(3,1,1),(3,4,1),(4,2,1)");
    Ctx c{d};
    c.user = user_view(d, 7);
    c.ip = "127.0.0.1";
    auto n = publish(c, {{"title", "本学期教学事务办理说明"},
                         {"content", "本学期课程已开放选课。请在选课与退课页面核对上课时间和剩余名额。教室"
                                     "借用、请假和调课均由教务处审批，处理结果可在通知中心查看。"},
                         {"scopeType", "all"}});
    d.write("UPDATE t_notice SET demo=1 WHERE notice_id=?", {n["noticeId"]});
    c.user = user_view(d, 5);
    auto t = publish(
        c, {{"title", "数据结构与算法 · 课前准备"},
            {"content", "请在本周课程前复习线性表与二叉树，课堂将通过实例讨论不同数据结构的适用场景。"},
            {"scopeType", "course"},
            {"scopeValue", "2"}});
    d.write("UPDATE t_notice SET demo=1 WHERE notice_id=?", {t["noticeId"]});
    string leave = biz(d, "L");
    d.write("INSERT INTO t_leave_request(leave_id,student_id,leave_type,start_time,end_time,reason,demo) "
            "VALUES(?,2,'公假',datetime('now','localtime','+2 days','start of day','+8 "
            "hours'),datetime('now','localtime','+2 days','start of day','+12 "
            "hours'),'参加学院创新项目答辩',1)",
            {leave});
    d.write("INSERT INTO t_leave_course VALUES(?,2)", {leave});
    string reservation = biz(d, "R");
    d.write("INSERT INTO "
            "t_classroom_reservation(reservation_id,applicant_id,classroom_id,use_date,period_start,period_"
            "end,purpose,people_count,demo) VALUES(?,3,4,date('now','localtime','+8 days','weekday "
            "0'),7,8,'课程项目研讨',6,1)",
            {reservation});
    d.write("INSERT INTO t_reservation_log(reservation_id,operator_id,action) VALUES(?,3,'提交')",
            {reservation});
}
void initialize() {
    fs::create_directories(data_dir / "backups");
    Db d(data_dir / "tpms.db");
    d.exec("PRAGMA journal_mode=WAL");
    d.exec("BEGIN IMMEDIATE");
    try {
        if (d.count("PRAGMA user_version") == 0 &&
            !d.count("SELECT count(*) FROM sqlite_master WHERE type='table'")) {
            d.exec(read_file(root_dir / "resources" / "schema.sql"));
            seed(d);
        } else if (d.count("PRAGMA application_id") != 1414548819 || d.count("PRAGMA user_version") != 1)
            throw std::runtime_error("数据库版本不兼容，请使用匹配版本的服务程序");
        // Keep only the bundled demonstration identities anonymous on existing databases.
        d.exec("UPDATE t_student SET name=CASE student_no "
               "WHEN '2023080909001' THEN '学生甲' WHEN '2023080909002' THEN '学生乙' "
               "WHEN '2023080909003' THEN '学生丙' WHEN '2023080909004' THEN '学生丁' END "
               "WHERE student_no IN ('2023080909001','2023080909002','2023080909003','2023080909004') "
               "AND user_id IN (SELECT user_id FROM t_user WHERE demo=1);");
        d.exec("UPDATE t_teacher SET name=CASE teacher_no WHEN 'T2018007' THEN '教师甲' "
               "WHEN 'T2019012' THEN '教师乙' END WHERE teacher_no IN ('T2018007','T2019012') "
               "AND user_id IN (SELECT user_id FROM t_user WHERE demo=1);");
        d.exec("UPDATE t_admin SET name='管理员甲' WHERE user_id IN "
               "(SELECT user_id FROM t_user WHERE demo=1 AND username='A2012003');");
        d.exec("COMMIT");
    } catch (...) {
        d.exec("ROLLBACK");
        throw;
    }
}
} // namespace tpms
