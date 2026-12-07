PRAGMA application_id=1414548819;
PRAGMA user_version=1;
CREATE TABLE t_system_config(key TEXT PRIMARY KEY,value TEXT NOT NULL);
CREATE TABLE t_role(role_id INTEGER PRIMARY KEY,type TEXT UNIQUE NOT NULL,name TEXT NOT NULL);
CREATE TABLE t_department(department_id INTEGER PRIMARY KEY,name TEXT UNIQUE NOT NULL);
CREATE TABLE t_class_group(class_id INTEGER PRIMARY KEY,name TEXT UNIQUE NOT NULL,department_id INTEGER NOT NULL REFERENCES t_department);
CREATE TABLE t_user(
 user_id INTEGER PRIMARY KEY,username TEXT UNIQUE NOT NULL,password_hash TEXT NOT NULL,
 role_id INTEGER NOT NULL REFERENCES t_role,status TEXT NOT NULL DEFAULT 'ACTIVE',phone TEXT NOT NULL DEFAULT '',
 email TEXT NOT NULL DEFAULT '',avatar_url TEXT NOT NULL DEFAULT '',last_login_at TEXT NOT NULL DEFAULT '',
 fail_count INTEGER NOT NULL DEFAULT 0,locked_until INTEGER NOT NULL DEFAULT 0,must_change_password INTEGER NOT NULL DEFAULT 1,
 demo INTEGER NOT NULL DEFAULT 0,created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE TABLE t_student(student_id INTEGER PRIMARY KEY,user_id INTEGER UNIQUE NOT NULL REFERENCES t_user ON DELETE CASCADE,
 student_no TEXT UNIQUE NOT NULL,name TEXT NOT NULL,department_id INTEGER NOT NULL REFERENCES t_department,
 class_id INTEGER NOT NULL REFERENCES t_class_group,major TEXT NOT NULL DEFAULT '',enroll_year INTEGER NOT NULL,school_status TEXT NOT NULL DEFAULT 'ENROLLED');
CREATE TABLE t_teacher(teacher_id INTEGER PRIMARY KEY,user_id INTEGER UNIQUE NOT NULL REFERENCES t_user ON DELETE CASCADE,
 teacher_no TEXT UNIQUE NOT NULL,name TEXT NOT NULL,department_id INTEGER NOT NULL REFERENCES t_department,title TEXT NOT NULL DEFAULT '');
CREATE TABLE t_admin(admin_id INTEGER PRIMARY KEY,user_id INTEGER UNIQUE NOT NULL REFERENCES t_user ON DELETE CASCADE,
 name TEXT NOT NULL,department_id INTEGER NOT NULL REFERENCES t_department,title TEXT NOT NULL DEFAULT '');
CREATE TABLE t_classroom(classroom_id INTEGER PRIMARY KEY,room_no TEXT UNIQUE NOT NULL,building TEXT NOT NULL,
 capacity INTEGER NOT NULL CHECK(capacity>0),room_type TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'NORMAL',demo INTEGER NOT NULL DEFAULT 0);
CREATE TABLE t_course(course_id INTEGER PRIMARY KEY,course_no TEXT UNIQUE NOT NULL,course_name TEXT NOT NULL,credit REAL NOT NULL,
 course_type TEXT NOT NULL,teacher_id INTEGER NOT NULL REFERENCES t_teacher,capacity INTEGER NOT NULL CHECK(capacity BETWEEN 1 AND 500),
 enrolled_count INTEGER NOT NULL DEFAULT 0 CHECK(enrolled_count>=0 AND enrolled_count<=capacity),
 enroll_start TEXT NOT NULL,enroll_end TEXT NOT NULL,semester TEXT NOT NULL,term_start TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'OPEN',demo INTEGER NOT NULL DEFAULT 0);
CREATE TABLE t_course_schedule(schedule_id INTEGER PRIMARY KEY,course_id INTEGER NOT NULL REFERENCES t_course,
 teacher_id INTEGER NOT NULL REFERENCES t_teacher,classroom_id INTEGER NOT NULL REFERENCES t_classroom,
 semester TEXT NOT NULL,weeks TEXT NOT NULL,weekday INTEGER NOT NULL CHECK(weekday BETWEEN 1 AND 7),
 period_start INTEGER NOT NULL,period_end INTEGER NOT NULL,status TEXT NOT NULL DEFAULT 'NORMAL',version INTEGER NOT NULL DEFAULT 0,demo INTEGER NOT NULL DEFAULT 0);
CREATE TABLE t_enrollment(enrollment_id INTEGER PRIMARY KEY,student_id INTEGER NOT NULL REFERENCES t_student,
 schedule_id INTEGER NOT NULL REFERENCES t_course_schedule,status TEXT NOT NULL DEFAULT 'ENROLLED',
 enrolled_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),version INTEGER NOT NULL DEFAULT 0,demo INTEGER NOT NULL DEFAULT 0,
 UNIQUE(student_id,schedule_id));
CREATE TRIGGER count_enroll AFTER INSERT ON t_enrollment WHEN NEW.status='ENROLLED' BEGIN
 UPDATE t_course SET enrolled_count=enrolled_count+1 WHERE course_id=(SELECT course_id FROM t_course_schedule WHERE schedule_id=NEW.schedule_id); END;
CREATE TRIGGER count_status AFTER UPDATE OF status ON t_enrollment WHEN NEW.status!=OLD.status BEGIN
 UPDATE t_course SET enrolled_count=enrolled_count+(NEW.status='ENROLLED')-(OLD.status='ENROLLED') WHERE course_id=(SELECT course_id FROM t_course_schedule WHERE schedule_id=NEW.schedule_id); END;
CREATE TRIGGER count_remove AFTER DELETE ON t_enrollment WHEN OLD.status='ENROLLED' BEGIN
 UPDATE t_course SET enrolled_count=enrolled_count-1 WHERE course_id=(SELECT course_id FROM t_course_schedule WHERE schedule_id=OLD.schedule_id); END;
CREATE TABLE t_classroom_reservation(reservation_id TEXT PRIMARY KEY,applicant_id INTEGER NOT NULL REFERENCES t_user,classroom_id INTEGER NOT NULL REFERENCES t_classroom,
 use_date TEXT NOT NULL,period_start INTEGER NOT NULL,period_end INTEGER NOT NULL,purpose TEXT NOT NULL,people_count INTEGER NOT NULL,
 status TEXT NOT NULL DEFAULT 'PENDING',approval_comment TEXT NOT NULL DEFAULT '',created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),demo INTEGER NOT NULL DEFAULT 0);
CREATE TABLE t_reservation_log(log_id INTEGER PRIMARY KEY,reservation_id TEXT NOT NULL REFERENCES t_classroom_reservation ON DELETE CASCADE,
 operator_id INTEGER REFERENCES t_user,action TEXT NOT NULL,created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')));
CREATE TABLE t_leave_request(leave_id TEXT PRIMARY KEY,student_id INTEGER NOT NULL REFERENCES t_student,leave_type TEXT NOT NULL,
 start_time TEXT NOT NULL,end_time TEXT NOT NULL,reason TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'PENDING',
 approval_comment TEXT NOT NULL DEFAULT '',created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),demo INTEGER NOT NULL DEFAULT 0);
CREATE TABLE t_leave_course(leave_id TEXT NOT NULL REFERENCES t_leave_request ON DELETE CASCADE,schedule_id INTEGER NOT NULL REFERENCES t_course_schedule,PRIMARY KEY(leave_id,schedule_id));
CREATE TABLE t_leave_read(leave_id TEXT NOT NULL REFERENCES t_leave_request ON DELETE CASCADE,teacher_id INTEGER NOT NULL REFERENCES t_teacher,
 read_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),PRIMARY KEY(leave_id,teacher_id));
CREATE TABLE t_schedule_change(change_id TEXT PRIMARY KEY,teacher_id INTEGER NOT NULL REFERENCES t_teacher,schedule_id INTEGER NOT NULL REFERENCES t_course_schedule,
 change_type TEXT NOT NULL,old_version INTEGER NOT NULL,old_weekday INTEGER NOT NULL,old_start INTEGER NOT NULL,old_end INTEGER NOT NULL,old_room INTEGER NOT NULL REFERENCES t_classroom,
 new_weekday INTEGER NOT NULL,new_start INTEGER NOT NULL,new_end INTEGER NOT NULL,new_room INTEGER NOT NULL REFERENCES t_classroom,new_date TEXT NOT NULL DEFAULT '',
 reason TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'PENDING',approval_comment TEXT NOT NULL DEFAULT '',created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),demo INTEGER NOT NULL DEFAULT 0);
CREATE TABLE t_approval_record(approval_id INTEGER PRIMARY KEY,request_id TEXT UNIQUE NOT NULL,request_type TEXT NOT NULL,
 approver_id INTEGER NOT NULL REFERENCES t_user,result TEXT NOT NULL,comment TEXT NOT NULL,approved_at TEXT NOT NULL DEFAULT (datetime('now','localtime')));
CREATE TABLE t_notice(notice_id TEXT PRIMARY KEY,title TEXT NOT NULL,content TEXT NOT NULL,publisher_id INTEGER NOT NULL REFERENCES t_user,
 scope_type TEXT NOT NULL,scope_value TEXT NOT NULL DEFAULT '',publish_time TEXT NOT NULL,deadline TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'PUBLISHED',
 withdrawn_at TEXT NOT NULL DEFAULT '',created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),demo INTEGER NOT NULL DEFAULT 0);
CREATE TABLE t_notice_receipt(notice_id TEXT NOT NULL REFERENCES t_notice ON DELETE CASCADE,receiver_id INTEGER NOT NULL REFERENCES t_user,
 read_flag INTEGER NOT NULL DEFAULT 0,read_at TEXT NOT NULL DEFAULT '',PRIMARY KEY(notice_id,receiver_id));
CREATE TABLE t_auth_token(token_id TEXT PRIMARY KEY,user_id INTEGER NOT NULL REFERENCES t_user ON DELETE CASCADE,
 expires_at INTEGER NOT NULL,revoked INTEGER NOT NULL DEFAULT 0);
CREATE TABLE t_audit_log(log_id INTEGER PRIMARY KEY,user_id INTEGER,user_name TEXT NOT NULL,role_name TEXT NOT NULL,action TEXT NOT NULL,
 object_type TEXT NOT NULL,object_id TEXT NOT NULL,result TEXT NOT NULL,ip TEXT NOT NULL,detail TEXT NOT NULL DEFAULT '',created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')));
CREATE TABLE t_backup_log(filename TEXT PRIMARY KEY,operator TEXT NOT NULL,kind TEXT NOT NULL,created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')));
CREATE INDEX idx_enrollment_student ON t_enrollment(student_id,status);
CREATE INDEX idx_enrollment_schedule ON t_enrollment(schedule_id,status);
CREATE INDEX idx_receipt_receiver ON t_notice_receipt(receiver_id,read_flag);
CREATE INDEX idx_receipt_notice ON t_notice_receipt(notice_id,read_flag);
CREATE INDEX idx_audit_created ON t_audit_log(created_at);
CREATE INDEX idx_audit_user ON t_audit_log(user_id);
CREATE INDEX idx_notice_publish ON t_notice(status,publish_time);
CREATE INDEX idx_token_user ON t_auth_token(user_id);
CREATE INDEX idx_schedule_room ON t_course_schedule(classroom_id,weekday);
CREATE INDEX idx_schedule_teacher ON t_course_schedule(teacher_id,weekday);
CREATE INDEX idx_reservation_slot ON t_classroom_reservation(classroom_id,use_date,status);
CREATE VIEW v_user AS SELECT u.user_id id,u.username,u.username number,r.type role,r.name roleName,u.status,
 CASE u.status WHEN 'ACTIVE' THEN '已启用' ELSE '已停用' END statusText,
 coalesce(s.name,t.name,a.name) name,coalesce(s.department_id,t.department_id,a.department_id) departmentId,
 d.name departmentName,s.student_id studentId,t.teacher_id teacherId,s.class_id classId,g.name className,s.major,s.enroll_year enrollYear,s.school_status studentStatus,
 coalesce(t.title,a.title,'') title,u.phone,u.email,u.must_change_password mustChangePassword,u.last_login_at lastLoginAt
 FROM t_user u JOIN t_role r USING(role_id) LEFT JOIN t_student s USING(user_id) LEFT JOIN t_teacher t USING(user_id) LEFT JOIN t_admin a USING(user_id)
 LEFT JOIN t_department d ON d.department_id=coalesce(s.department_id,t.department_id,a.department_id) LEFT JOIN t_class_group g ON g.class_id=s.class_id;
CREATE VIEW v_course AS SELECT c.course_id courseId,c.course_no courseNo,c.course_name courseName,c.credit,c.course_type courseType,c.teacher_id teacherId,
 t.name teacherName,c.capacity,c.enrolled_count enrolledCount,c.capacity-c.enrolled_count remaining,c.enroll_start enrollStart,c.enroll_end enrollEnd,
 c.semester,c.term_start termStart,c.status FROM t_course c JOIN t_teacher t USING(teacher_id);
CREATE VIEW v_room AS SELECT classroom_id classroomId,room_no roomNo,building,capacity,room_type roomType,status FROM t_classroom;
CREATE VIEW v_schedule AS SELECT s.schedule_id scheduleId,c.*,s.classroom_id classroomId,r.room_no roomNo,r.building,
 s.weeks,s.weekday,s.period_start periodStart,s.period_end periodEnd,s.version FROM t_course_schedule s JOIN v_course c ON c.courseId=s.course_id
 JOIN t_classroom r USING(classroom_id) WHERE s.status='NORMAL';
CREATE VIEW v_reservation AS SELECT x.reservation_id id,x.reservation_id reservationId,x.applicant_id userId,u.name applicantName,
 'classroom' type,'教室借用' typeName,r.room_no title,r.room_no roomNo,r.classroom_id classroomId,r.building,x.use_date useDate,x.period_start periodStart,x.period_end periodEnd,
 x.people_count peopleCount,x.purpose reason,x.status,x.approval_comment approvalComment,x.created_at createdAt
 FROM t_classroom_reservation x JOIN t_classroom r USING(classroom_id) JOIN v_user u ON u.id=x.applicant_id;
CREATE VIEW v_leave AS SELECT x.leave_id id,x.leave_id leaveId,u.id userId,u.name applicantName,u.number studentNo,u.className,
 'leave' type,'学生请假' typeName,x.leave_type title,x.leave_type leaveType,x.start_time startTime,x.end_time endTime,x.reason,x.status,x.approval_comment approvalComment,
 x.created_at createdAt,(SELECT group_concat(c.course_name,'、') FROM t_leave_course l JOIN t_course_schedule s USING(schedule_id) JOIN t_course c USING(course_id) WHERE l.leave_id=x.leave_id) courses
 FROM t_leave_request x JOIN v_user u ON u.studentId=x.student_id;
CREATE VIEW v_change AS SELECT x.change_id id,x.change_id changeId,u.id userId,u.name applicantName,'change' type,'教师调课' typeName,c.course_name title,
 x.schedule_id scheduleId,x.change_type changeType,x.old_weekday oldWeekday,x.old_start oldPeriodStart,x.old_end oldPeriodEnd,r.room_no oldRoom,
 x.new_weekday newWeekday,x.new_start newPeriodStart,x.new_end newPeriodEnd,n.room_no newRoom,x.new_date newDate,x.reason,x.status,x.approval_comment approvalComment,
 x.created_at createdAt FROM t_schedule_change x JOIN v_user u ON u.teacherId=x.teacher_id JOIN t_course_schedule s USING(schedule_id)
 JOIN t_course c USING(course_id) JOIN t_classroom r ON r.classroom_id=x.old_room JOIN t_classroom n ON n.classroom_id=x.new_room;
CREATE VIEW v_application AS
 SELECT id,userId,applicantName,type,typeName,title,reason,status,approvalComment,createdAt FROM v_reservation UNION ALL
 SELECT id,userId,applicantName,type,typeName,title,reason,status,approvalComment,createdAt FROM v_leave UNION ALL
 SELECT id,userId,applicantName,type,typeName,title,reason,status,approvalComment,createdAt FROM v_change;

