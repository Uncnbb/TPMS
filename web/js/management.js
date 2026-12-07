import {
  state,
  $,
  esc,
  icon,
  toast,
  api,
  send,
  bind,
  modal,
  empty,
  head,
  button,
  panel,
  details,
  formDialog,
  confirmAction,
  table,
  col,
  statusCol,
  chip,
  tabs,
  options,
  labels,
  dateTime,
  weekdays,
  slot,
} from "./ui.js";
const roleNames = [
  ["student", "学生"],
  ["teacher", "教师"],
  ["admin", "教务管理员"],
];
const statusChoices = ["ACTIVE", "DISABLED"];
async function userForm(r = {}) {
  const editing = Boolean(r.id),
    o = await api("options"),
    v = editing ? await api("admin/users/" + r.id) : r;
  const fields = [
    ["role", "角色", "select", v.role || "student", { choices: roleNames, disabled: editing }],
    ["number", "学号 / 工号", "text", v.number, { disabled: editing }],
    ["name", "姓名", "text", v.name],
    [
      "departmentId",
      "所属院系",
      "select",
      v.departmentId || 1,
      { choices: o.departments.map((d) => [d.id, d.name]) },
    ],
    ["classId", "班级", "select", v.classId, { choices: [] }],
    ["major", "专业", "text", v.major, { required: false }],
    ["enrollYear", "入学年份", "number", v.enrollYear || new Date().getFullYear(), { min: 1900, max: 2199 }],
    [
      "studentStatus",
      "学籍状态",
      "select",
      v.studentStatus || "ENROLLED",
      { choices: ["ENROLLED", "SUSPENDED", "GRADUATED", ["WITHDRAWN", "退学"]] },
    ],
    ["title", "职称 / 职务", "text", v.title, { required: false }],
    ["phone", "手机号", "tel", v.phone, { required: false }],
    ["email", "邮箱", "email", v.email, { required: false }],
  ];
  if (!editing) fields.push(["password", "初始密码", "password", "123456", { help: "首次登录将要求修改" }]);
  return formDialog(
    editing ? "编辑人员" : "新增人员",
    fields,
    (data) => send("admin/users" + (editing ? "/" + r.id : ""), data, editing ? "PUT" : "POST"),
    {
      wide: true,
      onReady: (d) => {
        const get = (k) => $("[name=" + k + "]", d),
          role = get("role"),
          dep = get("departmentId"),
          cls = get("classId");
        const classes = () => {
          const list = o.classes.filter((x) => x.departmentId === +dep.value);
          cls.innerHTML = options(
            list.map((x) => [x.id, x.name]),
            v.classId || "",
          );
        };
        const toggle = () => {
          for (const k of ["classId", "major", "enrollYear", "studentStatus", "title"]) {
            const show = k === "title" ? role.value !== "student" : role.value === "student";
            get(k).disabled = !show;
            get(k).closest(".field").hidden = !show;
          }
        };
        dep.onchange = classes;
        role.onchange = () => {
          toggle();
          classes();
        };
        classes();
        toggle();
      },
    },
  );
}
export async function usersPage(main) {
  main.innerHTML =
    head(
      "DIRECTORY",
      "人员管理",
      "维护学生、教师与教务人员档案和账号状态。",
      button("new-user", "新增人员", "plus-lg", "primary"),
    ) + '<div class="list"></div>';
  bind(main, "#new-user", () => userForm());
  const actions = [
    {
      label: "详情",
      run: async (r) => {
        const u = await api("admin/users/" + r.id);
        modal(
          "人员详情",
          details([
            ["姓名", u.name],
            ["账号", u.number],
            ["角色", u.roleName],
            ["账号状态", u.statusText],
            ["院系", u.departmentName],
            ["班级", u.className],
            ["学籍", labels[u.studentStatus]],
            ["入学年份", u.enrollYear],
            ["专业", u.major],
            ["职称", u.title],
            ["手机号", u.phone],
            ["邮箱", u.email],
            ["登录失败次数", u.failCount],
            ["锁定截止", u.lockedUntil || "未锁定"],
            ["上次登录", u.lastLoginAt],
          ]),
        );
      },
    },
    { label: "编辑", run: userForm },
    {
      label: (r) => (r.status === "ACTIVE" ? "停用" : "启用"),
      when: (r) => r.id !== state.user.id,
      run: async (r, load) => {
        const active = r.status === "ACTIVE",
          verb = active ? "停用" : "启用";
        if (
          await confirmAction(
            verb + "账号",
            "确认" + verb + "账号 " + r.number + "（" + r.name + "）？",
            active,
          )
        ) {
          toast((await send("admin/users/" + r.id + "/" + (active ? "disable" : "enable"))).message);
          await load();
        }
      },
    },
    {
      label: "重置密码",
      danger: true,
      run: async (r, load) => {
        if (
          await confirmAction(
            "重置密码",
            "将 " + r.name + " 的密码重置为 123456 并注销该账号的现有会话？",
            true,
          )
        ) {
          toast((await send("admin/users/" + r.id + "/reset-password")).message);
          await load();
        }
      },
    },
  ];
  await table($(".list", main), {
    path: "admin/users",
    title: "人员名册",
    initial: { keyword: state.keyword },
    columns: [
      col("number", "学号 / 工号"),
      col("name", "姓名"),
      col("roleName", "角色"),
      col("departmentName", "院系"),
      col("className", "班级"),
      statusCol,
    ],
    filters: [
      { key: "role", label: "全部角色", choices: roleNames },
      { key: "status", label: "全部状态", choices: statusChoices },
    ],
    actions,
  });
}
async function courseForm(r = {}) {
  const o = await api("options");
  return formDialog(
    r.courseId ? "编辑课程" : "新增课程",
    [
      ["courseNo", "课程编号", "text", r.courseNo],
      ["courseName", "课程名称", "text", r.courseName],
      ["credit", "学分", "number", r.credit || 2, { min: 0.5, max: 20, step: 0.5 }],
      ["capacity", "课程容量", "number", r.capacity || 30, { min: 1, max: 500 }],
      [
        "courseType",
        "课程类型",
        "select",
        r.courseType || "专业必修",
        { choices: ["专业必修", "专业选修", "通识必修", "通识选修"] },
      ],
      [
        "teacherId",
        "任课教师",
        "select",
        r.teacherId,
        { choices: o.teachers.map((t) => [t.id, t.name + " · " + t.number]) },
      ],
      ["semester", "开课学期", "text", r.semester || state.system.semester],
      ["termStart", "第一周周一", "date", r.termStart || state.system.termStart],
      ["enrollStart", "选课开始", "datetime-local", r.enrollStart || state.system.today + "T00:00"],
      ["enrollEnd", "选课截止", "datetime-local", r.enrollEnd],
    ],
    (v) => send("admin/courses" + (r.courseId ? "/" + r.courseId : ""), v, r.courseId ? "PUT" : "POST"),
    { wide: true },
  );
}
async function scheduleForm(r = {}, courseId) {
  const o = await api("options");
  return formDialog(
    r.scheduleId ? "修改排课" : "新增排课",
    [
      [
        "courseId",
        "课程",
        "select",
        courseId || r.courseId,
        {
          wide: true,
          disabled: !!r.scheduleId,
          choices: o.courses.map((c) => [c.courseId, c.courseNo + " · " + c.courseName]),
        },
      ],
      ["weeks", "教学周", "text", r.weeks || "1-16", { help: "支持连续区间或列表，如 1-8,10" }],
      [
        "weekday",
        "星期",
        "select",
        r.weekday || 1,
        { choices: weekdays.slice(1).map((v, i) => [i + 1, "星期" + v]) },
      ],
      ["periodStart", "开始节次", "number", r.periodStart || 1, { min: 1, max: 10 }],
      ["periodEnd", "结束节次", "number", r.periodEnd || 2, { min: 1, max: 10 }],
      [
        "classroomId",
        "上课教室",
        "select",
        r.classroomId,
        { wide: true, choices: o.rooms.map((x) => [x.classroomId, x.building + " · " + x.roomNo]) },
      ],
    ],
    (v) => send("admin/schedules", { ...v, ...(r.scheduleId ? { scheduleId: r.scheduleId } : {}) }),
  );
}
export async function coursesPage(main) {
  const selected = state.tab.courses || "courses";
  main.innerHTML =
    head(
      "CURRICULUM",
      "课程管理",
      "分别维护开课信息与教学周、星期、节次和教室。",
      button("new-course", selected === "courses" ? "新增课程" : "新增排课", "plus-lg", "primary"),
    ) + '<div class="tabarea"></div><div class="list"></div>';
  tabs(
    $(".tabarea", main),
    [
      ["courses", "课程列表"],
      ["schedules", "排课安排"],
    ],
    selected,
    (v) => {
      state.tab.courses = v;
      state.refresh();
    },
  );
  bind(main, "#new-course", () => (selected === "courses" ? courseForm() : scheduleForm()));
  if (selected === "schedules") {
    await table($(".list", main), {
      title: "排课安排",
      path: "admin/schedules",
      initial: { keyword: state.keyword },
      columns: [
        col("courseNo", "课程编号"),
        col("courseName", "课程名称"),
        col("teacherName", "任课教师"),
        col("weeks", "教学周"),
        col("weekday", "星期 / 节次", (v, r) => esc(slot(r))),
        col("roomNo", "教室"),
        col("semester", "学期"),
      ],
      actions: [{ label: "修改排课", run: (r) => scheduleForm(r) }],
    });
    return;
  }
  await table($(".list", main), {
    title: "课程目录",
    path: "admin/courses",
    initial: { keyword: state.keyword },
    columns: [
      col("courseNo", "课程编号"),
      col("courseName", "名称"),
      col("teacherName", "教师"),
      col("credit", "学分"),
      col("enrolledCount", "已选 / 容量", (v, r) => esc(v + " / " + r.capacity)),
      statusCol,
    ],
    filters: [{ key: "status", label: "全部状态", choices: ["OPEN", "CLOSED"] }],
    actions: [
      { label: "编辑", run: courseForm },
      { label: "排课", run: (r) => scheduleForm({}, r.courseId) },
      {
        label: (r) => (r.status === "OPEN" ? "停开" : "开放"),
        run: async (r, load) => {
          const verb = r.status === "OPEN" ? "停开" : "开放";
          if (await confirmAction(verb + "课程", "确认" + verb + "《" + r.courseName + "》的选课？")) {
            await send("admin/courses/" + r.courseId + "/status", {
              status: r.status === "OPEN" ? "CLOSED" : "OPEN",
            });
            await load();
            toast("课程状态已更新");
          }
        },
      },
      {
        label: "删除",
        danger: true,
        run: async (r, load) => {
          if (await confirmAction("删除课程", "确认删除《" + r.courseName + "》及其排课？", true)) {
            await send("admin/courses/" + r.courseId, {}, "DELETE");
            await load();
            toast("课程已删除");
          }
        },
      },
    ],
  });
}
async function roomForm(r = {}) {
  return formDialog(
    r.classroomId ? "编辑教室" : "新增教室",
    [
      ["roomNo", "房间号", "text", r.roomNo],
      ["building", "楼栋", "text", r.building],
      ["roomType", "教室类型", "text", r.roomType || "多媒体教室"],
      ["capacity", "容纳人数", "number", r.capacity || 30, { min: 1, max: 5000 }],
    ],
    (v) =>
      send(
        "admin/classrooms" + (r.classroomId ? "/" + r.classroomId : ""),
        v,
        r.classroomId ? "PUT" : "POST",
      ),
  );
}
export async function roomsPage(main) {
  main.innerHTML =
    head(
      "FACILITIES",
      "教室管理",
      "维护教学场地、容量和使用状态。",
      button("new-room", "新增教室", "plus-lg", "primary"),
    ) + '<div class="list"></div>';
  bind(main, "#new-room", () => roomForm());
  await table($(".list", main), {
    title: "教室目录",
    path: "admin/classrooms",
    initial: { keyword: state.keyword },
    columns: [
      col("roomNo", "房间号"),
      col("building", "楼栋"),
      col("roomType", "教室类型"),
      col("capacity", "容纳人数"),
      statusCol,
    ],
    filters: [{ key: "status", label: "全部状态", choices: ["NORMAL", "MAINTENANCE"] }],
    actions: [
      { label: "编辑", run: roomForm },
      {
        label: (r) => (r.status === "NORMAL" ? "停用" : "启用"),
        run: async (r, load) => {
          const active = r.status === "NORMAL";
          if (
            await confirmAction(active ? "停用教室" : "启用教室", "确认更改 " + r.roomNo + " 的使用状态？")
          ) {
            await send("admin/classrooms/" + r.classroomId + "/status", {
              status: active ? "MAINTENANCE" : "NORMAL",
            });
            await load();
            toast("教室状态已更新");
          }
        },
      },
      {
        label: "删除",
        danger: true,
        run: async (r, load) => {
          if (await confirmAction("删除教室", "确认删除 " + r.building + " " + r.roomNo + "？", true)) {
            await send("admin/classrooms/" + r.classroomId, {}, "DELETE");
            await load();
            toast("教室已删除");
          }
        },
      },
    ],
  });
}
export async function logsPage(main) {
  main.innerHTML =
    head("AUDIT TRAIL", "操作日志", "按时间、人员和操作查询登录及业务记录。") + '<div class="list"></div>';
  await table($(".list", main), {
    title: "操作日志",
    path: "admin/logs",
    columns: [
      col("createdAt", "操作时间"),
      col("userName", "操作人"),
      col("roleName", "角色"),
      col("action", "操作"),
      col("objectId", "对象编号"),
      col("result", "结果"),
      col("ip", "来源 IP"),
    ],
    filters: [
      { key: "from", type: "date", label: "起始日期" },
      { key: "to", type: "date", label: "截止日期" },
      { key: "action", label: "操作名称" },
      { key: "userId", type: "number", label: "人员 ID" },
    ],
    actions: [
      {
        label: "详情",
        run: (r) =>
          modal(
            "日志详情",
            details([
              ["日志编号", r.logId],
              ["操作时间", r.createdAt],
              ["操作人", r.userName],
              ["人员 ID", r.userId],
              ["操作", r.action],
              ["对象", r.objectType + " " + r.objectId],
              ["结果", r.result],
              ["来源 IP", r.ip],
              ["变更详情", r.detail, true],
            ]),
          ),
      },
    ],
  });
}
export async function settingsPage(main) {
  const d = await api("admin/settings");
  const backupRows = d.backups.length
    ? d.backups
        .map(
          (b, i) =>
            `<tr><td class="mono">${esc(b.filename)}</td><td>${esc(b.kind)}</td><td>${esc(b.operator)}</td><td>${esc(b.createdAt)}</td><td><button class="link restore" data-index="${i}">恢复</button></td></tr>`,
        )
        .join("")
    : "";
  main.innerHTML =
    head("SYSTEM SETTINGS", "系统设置", "维护当前学期与本机数据库备份。") +
    `<div class="stack">${panel(
      "当前学期",
      details([
        ["学期", d.semester],
        ["第一教学周周一", d.termStart],
        ["数据库", d.database],
        ["应用版本", d.version],
      ]),
      "calendar3",
      button("set-term", "编辑学期", "pencil", "compact"),
    )}${panel("数据库备份", backupRows ? `<div class="tablewrap"><table><thead><tr><th>备份文件</th><th>类型</th><th>操作人</th><th>创建时间</th><th>操作</th></tr></thead><tbody>${backupRows}</tbody></table></div>` : empty("还没有备份文件"), "database", button("backup", "创建备份", "plus-lg", "compact"))}${panel("示例数据", `<div class="minirow"><p>清理系统预置的示例记录。操作前会自动备份，其他业务仍引用的记录将保留。</p>${button("clear", "清空示例数据", "trash", "compact")}</div>`, "archive")}</div>`;
  bind(main, "#set-term", () =>
    formDialog(
      "编辑当前学期",
      [
        ["semester", "学期名称", "text", d.semester, { wide: true }],
        ["termStart", "第一教学周周一", "date", d.termStart, { wide: true }],
      ],
      (v) => send("admin/settings", v, "PUT"),
    ),
  );
  bind(main, "#backup", async () => {
    const b = $("#backup", main);
    b.disabled = true;
    try {
      const r = await send("admin/settings/backup");
      toast(r.message);
      await state.refresh();
    } finally {
      b.disabled = false;
    }
  });
  bind(main, "#clear", async () => {
    if (
      await confirmAction("清空示例数据", "确认清理预置的示例数据？系统将在清理前保存一份数据库快照。", true)
    ) {
      const r = await send("admin/settings/clear-demo", { confirm: true });
      toast(r.message);
      await state.refresh();
    }
  });
  main.querySelectorAll(".restore").forEach(
    (el) =>
      (el.onclick = async () => {
        const b = d.backups[+el.dataset.index];
        if (
          !(await confirmAction(
            "恢复备份",
            "确认恢复 " + b.filename + "？当前状态将先备份，恢复后所有账号须重新登录。",
            true,
          ))
        )
          return;
        try {
          await send("admin/settings/restore", { filename: b.filename, confirm: true });
          window.dispatchEvent(new Event("tpms:expired"));
          toast("备份已恢复，请重新登录");
        } catch (e) {
          toast(e.message, true);
        }
      }),
  );
}
