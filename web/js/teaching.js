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
  details,
  formDialog,
  confirmAction,
  table,
  col,
  statusCol,
  chip,
  tabs,
  labels,
  dateTime,
  weekdays,
  slot,
  stateFilter,
} from "./ui.js";
const dayOptions = weekdays.slice(1).map((v, i) => [i + 1, "星期" + v]);
const period = (key, label, val) => [key, label, "number", val, { min: 1, max: 10 }];
const titleOf = { reservations: "教室借用", leaves: "学生请假", changes: "调课申请" };
const pathOf = { reservations: "reservations", leaves: "leaves", changes: "schedule-changes" };
function activeTabs(main, key, choices, initial) {
  const selected = choices.some((c) => c[0] === state.tab[key]) ? state.tab[key] : initial;
  tabs($(".page-tabs", main), choices, selected, (v) => {
    state.tab[key] = v;
    state.refresh();
  });
  return selected;
}
export async function enrollPage(main) {
  main.innerHTML =
    head("COURSE ENROLLMENT", "选课与退课", "查看课程安排、选课时间与剩余名额。") +
    '<div class="page-tabs"></div><div class="list"></div>';
  const tab = activeTabs(
      main,
      "enroll",
      [
        ["available", "可选课程"],
        ["mine", "我的课程"],
      ],
      "available",
    ),
    mine = tab === "mine";
  await table($(".list", main), {
    title: mine ? "我的课程" : "可选课程",
    path: mine ? "enrollments" : "courses",
    initial: { scope: mine ? "mine" : "selectable", keyword: state.keyword },
    columns: [
      col(
        "courseName",
        "课程名称",
        (v, r) => `<strong>${esc(v)}</strong><div class="muted mono">${esc(r.courseNo)}</div>`,
      ),
      col("teacherName", "任课教师"),
      col("credit", "学分"),
      col(
        "weekday",
        "上课安排",
        (v, r) => esc(slot(r)) + '<div class="muted">' + esc(r.weeks + " 周 · " + r.roomNo) + "</div>",
      ),
      col("remaining", "剩余名额", (v, r) => esc(v + " / " + r.capacity)),
      col("enrollmentStatus", "选课状态", (v) => (v === "ENROLLED" ? chip("已选") : "可选")),
    ],
    actions: [
      {
        label: "详情",
        run: (r) =>
          modal(
            r.courseName,
            details([
              ["课程编号", r.courseNo],
              ["课程类型", r.courseType],
              ["教师", r.teacherName],
              ["学分", r.credit],
              ["教学安排", slot(r)],
              ["教学周", r.weeks],
              ["教室", r.building + " " + r.roomNo],
              ["剩余 / 容量", r.remaining + " / " + r.capacity],
              ["选课开始", r.enrollStart],
              ["选课截止", r.enrollEnd],
            ]),
          ),
      },
      {
        label: (r) => (r.enrollmentStatus === "ENROLLED" ? "退课" : "选课"),
        run: async (r, reload) => {
          const drop = r.enrollmentStatus === "ENROLLED";
          if (
            !(await confirmAction(
              drop ? "退课" : "选课",
              (drop ? "确认退选" : "确认选修") + "《" + r.courseName + "》？",
              drop,
            ))
          )
            return;
          const res = drop
            ? await send("enrollments/drop", { enrollmentId: r.enrollmentId })
            : await send("enrollments", { scheduleId: r.scheduleId });
          toast(res.message);
          await reload();
        },
      },
    ],
  });
}
function roomChoices(o) {
  return o.rooms.map((r) => [r.classroomId, r.building + " · " + r.roomNo + "（" + r.capacity + " 人）"]);
}
async function reservationForm(existing = {}, preselected) {
  const o = await api("options");
  const id = existing.id;
  return formDialog(
    id ? "修改借用申请" : "申请借用教室",
    [
      [
        "classroomId",
        "借用教室",
        "select",
        preselected || existing.classroomId,
        { choices: roomChoices(o), wide: true },
      ],
      ["useDate", "使用日期", "date", existing.useDate || state.system.today, { min: state.system.today }],
      ["peopleCount", "使用人数", "number", existing.peopleCount || 1, { min: 1, max: 5000 }],
      period("periodStart", "开始节次", existing.periodStart || 1),
      period("periodEnd", "结束节次", existing.periodEnd || 2),
      ["purpose", "借用用途", "textarea", existing.reason],
    ],
    (v) => send("reservations" + (id ? "/" + id : ""), v, id ? "PUT" : "POST"),
    { submit: id ? "保存修改" : "提交申请" },
  );
}
async function leaveForm() {
  const o = await api("options");
  return formDialog(
    "提交请假申请",
    [
      ["leaveType", "请假类型", "select", "事假", { choices: ["事假", "病假", "公假", "其他"] }],
      ["otherType", "其他类型名称", "text", "", { required: false }],
      ["startTime", "开始时间", "datetime-local", "", { min: state.system.today + "T00:00" }],
      ["endTime", "结束时间", "datetime-local", "", { min: state.system.today + "T00:00" }],
      [
        "scheduleIds",
        "受影响课程",
        "checks",
        [],
        { choices: o.schedules.map((s) => [s.scheduleId, s.courseName + " · " + slot(s)]) },
      ],
      ["reason", "请假原因", "textarea"],
    ],
    (v) => {
      if (v.leaveType === "其他") {
        v.leaveType = v.otherType?.trim();
        if (!v.leaveType) throw new Error("请填写其他类型名称");
      }
      return send("leaves", v);
    },
    {
      submit: "提交申请",
      onReady: (d) => {
        const field = $("[data-field=otherType]", d),
          type = $("[name=leaveType]", d);
        const toggle = () => {
          field.hidden = type.value !== "其他";
          $("input", field).disabled = field.hidden;
        };
        type.onchange = toggle;
        toggle();
      },
    },
  );
}
async function changeForm() {
  const o = await api("options");
  if (!o.schedules.length) {
    toast("当前没有可调整的本人排课", true);
    return;
  }
  return formDialog(
    "提交调课申请",
    [
      [
        "scheduleId",
        "原排课",
        "select",
        o.schedules[0].scheduleId,
        {
          wide: true,
          choices: o.schedules.map((s) => [s.scheduleId, s.courseName + " · " + slot(s) + " · " + s.roomNo]),
        },
      ],
      ["changeType", "调整内容", "select", "both", { choices: ["both", "time", "room"] }],
      ["newClassroomId", "新教室", "select", "", { choices: roomChoices(o) }],
      ["newWeekday", "新星期", "select", 1, { choices: dayOptions }],
      [
        "newDate",
        "新日期（选填）",
        "date",
        "",
        { required: false, min: state.system.today, help: "可按日期带入星期，审批后更新正式周课表。" },
      ],
      period("newPeriodStart", "新开始节次", 1),
      period("newPeriodEnd", "新结束节次", 2),
      ["reason", "调课原因", "textarea"],
    ],
    (v) => send("schedule-changes", v),
    {
      submit: "提交申请",
      wide: true,
      onReady: (d) => {
        const by = (n) => $("[name=" + n + "]", d),
          pick = () => {
            const s = o.schedules.find((s) => s.scheduleId === +by("scheduleId").value);
            if (!s) return;
            by("newWeekday").value = s.weekday;
            by("newPeriodStart").value = s.periodStart;
            by("newPeriodEnd").value = s.periodEnd;
            by("newClassroomId").value = s.classroomId;
          };
        const toggle = () => {
          for (const k of ["newWeekday", "newDate", "newPeriodStart", "newPeriodEnd", "newClassroomId"]) {
            const hide =
              k === "newClassroomId" ? by("changeType").value === "time" : by("changeType").value === "room";
            by(k).disabled = hide;
            by(k).closest(".field").hidden = hide;
          }
        };
        by("newDate").onchange = () => {
          if (by("newDate").value)
            by("newWeekday").value = new Date(by("newDate").value + "T12:00:00").getDay() || 7;
        };
        by("scheduleId").onchange = pick;
        by("changeType").onchange = toggle;
        pick();
        toggle();
      },
    },
  );
}
export async function applicationDetail(id) {
  const resource =
    state.user.role === "admin"
      ? "approvals"
      : id[0] === "R"
        ? "reservations"
        : id[0] === "L"
          ? "leaves"
          : "schedule-changes";
  const r = await api(resource + "/" + id);
  const items = [
    ["申请编号", r.id],
    ["申请人", r.applicantName],
    ["办理状态", labels[r.status]],
    ["提交时间", r.createdAt],
  ];
  if (r.type === "classroom")
    items.push(
      ["教室", r.building + " " + r.roomNo],
      ["使用人数", r.peopleCount],
      ["使用日期", r.useDate],
      ["节次", r.periodStart + "–" + r.periodEnd],
    );
  if (r.type === "leave")
    items.push(
      ["请假类型", r.leaveType],
      ["受影响课程", r.courses],
      ["开始时间", r.startTime],
      ["结束时间", r.endTime],
    );
  if (r.type === "change")
    items.push(
      ["课程", r.title],
      ["调课类型", labels[r.changeType]],
      [
        "原安排",
        "周" +
          weekdays[r.oldWeekday] +
          " 第 " +
          r.oldPeriodStart +
          "–" +
          r.oldPeriodEnd +
          " 节 · " +
          r.oldRoom,
      ],
      [
        "新安排",
        "周" +
          weekdays[r.newWeekday] +
          " 第 " +
          r.newPeriodStart +
          "–" +
          r.newPeriodEnd +
          " 节 · " +
          r.newRoom,
      ],
      ["新日期", r.newDate],
    );
  items.push(
    [r.type === "classroom" ? "借用用途" : "申请原因", r.reason, true],
    ["冲突检查", r.conflictText, true],
    ["审批意见", r.approvalComment, true],
  );
  if (r.decision) items.push(["审批人", r.decision.approver], ["审批时间", r.decision.approvedAt]);
  const history = r.history?.length
    ? `<h3 class="sectiongap">借用记录</h3>${r.history.map((h) => `<div class="minirow"><span>${esc(h.action)} · ${esc(h.name)}</span><small>${esc(h.createdAt)}</small></div>`).join("")}`
    : "";
  return modal(r.typeName + "详情", details(items) + history);
}
export async function requestsPage(main) {
  const key = state.route,
    res = key === "reservations",
    leave = key === "leaves",
    path = pathOf[key],
    title = titleOf[key];
  const intro = res
    ? "按日期和节次查询空闲教室，提交借用申请。"
    : leave
      ? "选择受影响课程，提交请假并跟踪审批进度。"
      : "调整本人课程的上课时间或教室，审批通过后正式课表将更新。";
  main.innerHTML =
    head(
      res ? "CLASSROOMS" : leave ? "LEAVE REQUESTS" : "SCHEDULE CHANGES",
      title,
      intro,
      button("new-application", res ? "申请借用" : leave ? "申请请假" : "申请调课", "plus-lg", "primary"),
    ) + '<div class="page-tabs"></div><div class="list"></div>';
  bind(main, "#new-application", () => (res ? reservationForm() : leave ? leaveForm() : changeForm()));
  const available =
    res &&
    activeTabs(
      main,
      key,
      [
        ["records", "我的借用"],
        ["available", "可用教室"],
      ],
      "records",
    ) === "available";
  if (available) {
    const times = Array.from({ length: 10 }, (_, i) => [i + 1, "第 " + (i + 1) + " 节"]);
    await table($(".list", main), {
      title: "可用教室",
      path: "classrooms",
      columns: [
        col("roomNo", "房间号"),
        col("building", "楼栋"),
        col("roomType", "教室类型"),
        col("capacity", "容纳人数"),
      ],
      filters: [
        { key: "date", type: "date", label: "使用日期" },
        { key: "periodStart", label: "开始节次", choices: times },
        { key: "periodEnd", label: "结束节次", choices: times },
      ],
      initial: { keyword: state.keyword, date: state.system.today, periodStart: 1, periodEnd: 2 },
      actions: [
        {
          label: "申请借用",
          run: (r, reload, query) =>
            reservationForm(
              { useDate: query.date, periodStart: query.periodStart, periodEnd: query.periodEnd },
              r.classroomId,
            ),
        },
      ],
    });
    return;
  }
  const cols = [col("id", "申请编号"), col("title", res ? "教室" : leave ? "请假类型" : "课程")];
  if (res)
    cols.push(
      col("useDate", "使用日期"),
      col("periodStart", "节次", (v, r) => esc(v + "–" + r.periodEnd)),
      col("peopleCount", "人数"),
    );
  if (leave)
    cols.push(
      col("startTime", "开始时间", (v) => esc(dateTime(v))),
      col("endTime", "结束时间", (v) => esc(dateTime(v))),
    );
  if (!res && !leave)
    cols.push(
      col("newWeekday", "新安排", (v, r) =>
        esc("周" + weekdays[v] + " · " + r.newPeriodStart + "–" + r.newPeriodEnd + " 节 · " + r.newRoom),
      ),
    );
  cols.push(statusCol, col("approvalComment", "审批意见"));
  await table($(".list", main), {
    title,
    path,
    columns: cols,
    filters: [stateFilter],
    actions: [
      { label: "详情", run: (r) => applicationDetail(r.id) },
      { label: "修改", when: (r) => res && r.status === "PENDING", run: (r) => reservationForm(r) },
      {
        label: "结束",
        when: (r) => res && r.status === "APPROVED" && r.useDate <= state.system.today,
        run: async (r) => {
          if (await confirmAction("结束借用", "确认本次教室使用已结束？"))
            toast((await send(path + "/" + r.id + "/finish")).message);
        },
      },
      {
        label: "取消",
        when: (r) => r.status === "PENDING",
        danger: true,
        run: async (r, reload) => {
          if (await confirmAction("取消申请", "确认取消申请 " + r.id + "？", true)) {
            await send(path + "/" + r.id + "/cancel");
            toast("申请已取消");
            await reload();
          }
        },
      },
    ],
  });
}
export async function studentsPage(main) {
  main.innerHTML =
    head("TEACHING", "我的课程学生", "按课程查看授课安排、选课名单和班级。") +
    '<div class="page-tabs"></div><div class="list"></div>';
  const tab = activeTabs(
    main,
    "students",
    [
      ["roster", "学生名单"],
      ["courses", "授课课程"],
    ],
    "roster",
  );
  if (tab === "courses") {
    await table($(".list", main), {
      title: "授课课程",
      path: "courses",
      initial: { keyword: state.keyword },
      columns: [
        col("courseNo", "课程编号"),
        col("courseName", "课程名称"),
        col("weekday", "上课安排", (v, r) => esc(slot(r))),
        col("roomNo", "教室"),
        col("weeks", "教学周"),
        col("enrolledCount", "已选人数"),
      ],
      actions: [
        {
          label: "学生名单",
          run: (r) => {
            state.tab.students = "roster";
            state.rosterCourse = r.courseId;
            return state.refresh();
          },
        },
      ],
    });
    return;
  }
  const o = await api("options");
  const choices = [...new Map(o.schedules.map((s) => [s.courseId, s.courseName]))];
  const course = state.rosterCourse || "";
  state.rosterCourse = null;
  await table($(".list", main), {
    title: "课程学生名单",
    path: "teacher/students",
    columns: [
      col("studentNo", "学号"),
      col("name", "姓名"),
      col("className", "班级"),
      col("courseName", "课程"),
      col("enrolledAt", "选课时间", (v) => esc(dateTime(v))),
      col("leaveCount", "关联请假"),
    ],
    initial: { keyword: state.keyword, courseId: course },
    filters: [
      { key: "courseId", label: "全部课程", choices },
      { key: "className", label: "班级全称" },
    ],
  });
}
export async function teacherLeavesPage(main) {
  main.innerHTML =
    head("STUDENT LEAVE", "学生请假情况", "查看与本人课程相关的请假记录，可标记为已阅。") +
    '<div class="page-tabs"></div><div class="list"></div>';
  const tab = activeTabs(
    main,
    "teacher-leaves",
    [
      ["all", "全部记录"],
      ["unread", "待阅"],
    ],
    "all",
  );
  const o = await api("options");
  await table($(".list", main), {
    title: "学生请假情况",
    path: "teacher/leaves",
    initial: { read: tab === "unread" ? 0 : "" },
    columns: [
      col("applicantName", "学生"),
      col("className", "班级"),
      col("courses", "关联课程"),
      col("startTime", "开始时间", (v) => esc(dateTime(v))),
      statusCol,
      col("read", "阅读状态", (v) => (v ? "已阅" : "待阅")),
    ],
    filters: [
      stateFilter,
      {
        key: "courseId",
        label: "全部课程",
        choices: [...new Map(o.schedules.map((s) => [s.courseId, s.courseName]))],
      },
      { key: "className", label: "班级全称" },
      { key: "from", type: "date", label: "起始日期" },
      { key: "to", type: "date", label: "截止日期" },
    ],
    actions: [
      { label: "详情", run: (r) => applicationDetail(r.id) },
      {
        label: "标记已阅",
        when: (r) => !r.read,
        run: async (r, reload) => {
          await send("teacher/leaves/" + r.id + "/read");
          toast("已标记为已阅");
          await reload();
        },
      },
    ],
  });
}
export async function approvalsPage(main) {
  main.innerHTML =
    head("APPROVALS", "审批中心", "统一办理教室借用、学生请假与教师调课。") +
    '<div class="page-tabs"></div><div class="list"></div>';
  const tab = activeTabs(
    main,
    "approvals",
    [
      ["pending", "待审批"],
      ["history", "审批历史"],
      ["today", "今日新增"],
    ],
    "pending",
  );
  const decide = (r, pass) =>
    formDialog(
      pass ? "通过申请" : "驳回申请",
      [
        [
          "comment",
          pass ? "审批意见（选填）" : "驳回原因",
          "textarea",
          pass ? "同意" : "",
          { required: !pass },
        ],
      ],
      (v) => send("approvals/" + r.id + "/" + (pass ? "approve" : "reject"), v),
      {
        intro: r.applicantName + " · " + r.typeName + " · " + r.title + "（" + r.id + "）",
        submit: pass ? "确认通过" : "确认驳回",
        confirmText: "确认提交此审批决定并通知申请人？",
      },
    );
  await table($(".list", main), {
    title: "审批记录",
    path: "approvals/" + (tab === "today" ? "all" : tab),
    initial: { date: tab === "today" ? state.system.today : "" },
    columns: [
      col("id", "申请编号"),
      col("typeName", "业务类型"),
      col("applicantName", "申请人"),
      col("title", "事项"),
      col("createdAt", "提交时间", (v) => esc(dateTime(v))),
      statusCol,
    ],
    filters: [
      {
        key: "type",
        label: "全部业务",
        choices: [
          ["classroom", "教室借用"],
          ["leave", "学生请假"],
          ["change", "教师调课"],
        ],
      },
    ],
    actions: [
      { label: "详情", run: (r) => applicationDetail(r.id) },
      { label: "通过", when: (r) => r.status === "PENDING", run: (r) => decide(r, true) },
      { label: "驳回", when: (r) => r.status === "PENDING", danger: true, run: (r) => decide(r, false) },
    ],
  });
}
