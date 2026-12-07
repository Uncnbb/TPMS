import {
  state,
  $,
  esc,
  icon,
  avatar,
  linkTo,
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
  chip,
  tabs,
  options,
  dateTime,
  weekdays,
  slot,
  labels,
} from "./ui.js";
import { applicationDetail } from "./teaching.js";
function quick(id, l, ico) {
  return `<a class="shortcut" href="${linkTo(id)}">${icon(ico)}<span>${l}</span>${icon("chevron-right")}</a>`;
}
function timetable(el, rows) {
  const current = Math.max(1, Math.min(30, state.system.week));
  let week = current;
  const inWeek = (s, w) =>
    s.split(",").some((chunk) => {
      const [a, b] = chunk.split("-").map(Number);
      return w >= a && w <= (b || a);
    });
  function paint() {
    let grid =
      `<div class="tt-head">节次</div>` +
      weekdays
        .slice(1)
        .map(
          (w, i) =>
            `<div class="tt-head ${week === current && i + 1 === state.system.weekday ? "today" : ""}">周${w}</div>`,
        )
        .join("");
    for (let p = 1; p <= 9; p += 2) {
      grid += `<div class="tt-time">${p}–${p + 1}</div>`;
      for (let day = 1; day <= 7; day++) {
        const items = rows.filter(
          (r) => r.weekday === day && r.periodStart <= p + 1 && r.periodEnd >= p && inWeek(r.weeks, week),
        );
        grid += `<div class="tt-cell">${items.map((r) => `<article title="${esc(r.courseName + " · " + slot(r) + " · " + r.roomNo)}">${esc(r.courseName)}<small>${esc(r.roomNo)}</small></article>`).join("")}</div>`;
      }
    }
    el.innerHTML = `<section class="panel"><header class="panelhead"><h2>${icon("calendar-week")}本学期课表</h2><div class="week-controls"><button class="iconbtn prev" aria-label="上一教学周" ${week <= 1 ? "disabled" : ""}>${icon("chevron-left")}</button>第 ${week} 周<button class="iconbtn next" aria-label="下一教学周" ${week >= 30 ? "disabled" : ""}>${icon("chevron-right")}</button></div></header><div class="timetable">${grid}</div></section>`;
    $(".prev", el).onclick = () => {
      week--;
      paint();
    };
    $(".next", el).onclick = () => {
      week++;
      paint();
    };
  }
  paint();
}
function miniApps(items) {
  return items.length
    ? items
        .map(
          (r) =>
            `<div class="minirow"><div><button class="link" data-app="${esc(r.id)}">${esc(r.typeName + " · " + r.title)}</button><p>${esc(r.applicantName)}　${esc(r.id)}</p></div>${chip(r.status)}</div>`,
        )
        .join("")
    : empty("当前没有申请记录");
}
export async function home(main) {
  const d = await api("dashboard"),
    r = state.user.role,
    admin = r === "admin",
    teacher = r === "teacher";
  const sys = d.system;
  const metrics = admin
    ? [
        ["待办审批", d.pendingTotal, "approvals", "clipboard-check"],
        ["今日新增申请", d.todayNew, "approvals", "calendar-event"],
        ["有效账号", d.userCount, "users", "people"],
        ["已发布通知", d.noticeCount, "notices", "megaphone"],
      ]
    : teacher
      ? [
          ["授课课程", d.courseCount, "students", "journal-bookmark"],
          ["授课学生", d.studentCount, "students", "people"],
          ["待阅请假", d.leavePending, "teacher-leaves", "clipboard-check"],
          ["未读通知", d.unreadCount, "notices", "bell"],
        ]
      : [
          ["已选课程", d.courseCount, "enroll", "journal-bookmark"],
          ["已选学分", d.creditTotal, "enroll", "layers"],
          ["待审批申请", d.pendingCount, "applications", "clipboard-check"],
          ["未读通知", d.unreadCount, "notices", "bell"],
        ];
  const title = admin ? "教务工作台" : teacher ? "教师工作台" : "我的主页";
  const stats = metrics
    .map(
      ([l, v, id, ico], i) =>
        `<a class="stat ${i === 0 ? "featured" : ""}" href="${id === "applications" ? "#my-applications" : linkTo(id)}" data-metric="${id}" data-label="${l}"><div><span>${l}</span><strong>${esc(v)}</strong></div>${icon(ico)}</a>`,
    )
    .join("");
  const notes = d.notices.length
    ? d.notices
        .map(
          (n) =>
            `<div class="minirow"><div><button class="link" data-note="${esc(n.id)}">${esc(n.title)}</button><p>${esc(n.publisherName)}　${esc(n.publishTime.slice(0, 10))}</p></div></div>`,
        )
        .join("")
    : empty("暂时没有收到通知");
  let left = admin
    ? panel(
        "待办审批",
        miniApps(d.recentApplications),
        "clipboard-check",
        `<a class="link" href="${linkTo("approvals")}">全部审批 ${icon("arrow-right")}</a>`,
      )
    : '<div id="weekgrid"></div>';
  if (admin) {
    const max = Math.max(...d.trend.map((r) => r.total), 1);
    left += panel(
      "近七日申请量",
      `<div class="trend">${d.trend.map((p) => `<div><b>${p.total}</b><i style="height:${Math.round((p.total / max) * 74)}px"></i><span>${esc(p.date.slice(5))}</span></div>`).join("")}</div>`,
      "activity",
    );
  } else
    left += panel(
      "我的申请",
      miniApps(d.recentApplications),
      "clipboard-check",
      button("all-apps", "全部记录", "", "compact"),
    );
  const shortcuts = admin
    ? quick("users", "人员与账号", "people") +
      quick("courses", "课程与排课", "calendar-week") +
      quick("rooms", "教室信息", "building")
    : teacher
      ? quick("changes", "提交调课申请", "calendar-week") +
        quick("students", "查看课程名单", "people") +
        quick("publish", "发布课程通知", "megaphone")
      : quick("enroll", "查看可选课程", "journal-bookmark") +
        quick("reservations", "申请借用教室", "building") +
        quick("leaves", "提交请假申请", "calendar-event");
  main.innerHTML =
    head(
      sys.semester,
      title,
      `${state.user.name}，您好。今天是 ${sys.today}，星期${weekdays[sys.weekday]}。`,
      button("refresh", "刷新", "arrow-repeat"),
    ) +
    `<div class="stats">${stats}</div><div class="dashgrid"><div class="stack">${left}</div><div class="stack">${panel("常用事务", shortcuts, "grid-1x2")}${panel("近期通知", notes, "bell", `<a class="link" href="${linkTo("notices")}">全部</a>`)}</div></div>`;
  bind(main, "#refresh", state.refresh);
  if (!admin) timetable($("#weekgrid", main), d.timetable);
  const openApps = async () => {
    const w = modal("我的申请记录", '<div id="application-list"></div>', "", "wide");
    await table($("#application-list", w), {
      path: "applications",
      title: "我的申请",
      columns: [
        col("id", "申请编号"),
        col("typeName", "类型"),
        col("title", "事项"),
        col("status", "状态", chip),
      ],
      actions: [{ label: "详情", run: (r) => applicationDetail(r.id) }],
    });
  };
  bind(main, "#all-apps", openApps);
  main
    .querySelectorAll("[data-app]")
    .forEach(
      (b) => (b.onclick = () => applicationDetail(b.dataset.app).catch((e) => toast(e.message, true))),
    );
  main
    .querySelectorAll("[data-note]")
    .forEach(
      (b, i) =>
        (b.onclick = () => showNotice(d.notices[i], state.refresh).catch((e) => toast(e.message, true))),
    );
  main.querySelectorAll("[data-metric]").forEach(
    (a) =>
      (a.onclick = (e) => {
        const id = a.dataset.metric;
        if (id === "applications") {
          e.preventDefault();
          openApps();
        }
        if (id === "enroll") state.tab.enroll = "mine";
        if (id === "notices" && a.dataset.label === "未读通知") state.tab.notices = "unread";
        if (id === "teacher-leaves") state.tab["teacher-leaves"] = "unread";
        if (id === "approvals")
          state.tab.approvals = a.dataset.label === "今日新增申请" ? "today" : "pending";
      }),
  );
}
export async function profilePage(main) {
  const u = state.user;
  main.innerHTML =
    head("ACCOUNT", "个人中心", "查看个人档案，维护联系方式和登录密码。") +
    `<div class="profile-layout"><div class="stack">${panel(
      "个人档案",
      `<div class="profilehead">${avatar(u)}<div><h2>${esc(u.name)}</h2><span class="muted">${esc(u.roleName)} · ${esc(u.number)}</span></div></div><div class="sectiongap">${details(
        [
          ["所属院系", u.departmentName],
          ["班级", u.className],
          ["专业", u.major],
          ["入学年份", u.enrollYear],
          ["学籍状态", labels[u.studentStatus]],
          ["职称", u.title],
          ["上次登录", u.lastLoginAt],
        ],
      )}</div>`,
      "person-badge",
    )}</div><div class="stack">${panel(
      "联系方式",
      details([
        ["手机号", u.phone || "尚未填写"],
        ["邮箱", u.email || "尚未填写"],
      ]),
      "envelope",
      button("edit-profile", "编辑", "pencil", "compact"),
    )}${panel("账号设置", `<div class="minirow"><div><strong>个人头像</strong><p>PNG、JPEG 或 WebP，最大 256 KB</p></div><label class="btn compact">选择图片<input type="file" accept="image/png,image/jpeg,image/webp" class="visually-hidden" id="avatar-file"></label></div><div class="minirow"><strong>登录密码</strong>${button("password", "修改密码", "key", "compact")}</div>`, "shield-check")}</div></div>`;
  bind(main, "#edit-profile", () =>
    formDialog(
      "编辑联系方式",
      [
        ["phone", "手机号", "tel", u.phone, { required: false }],
        ["email", "邮箱", "email", u.email, { required: false }],
      ],
      (v) => send("users/me", v, "PUT"),
    ),
  );
  bind(main, "#password", () =>
    formDialog(
      "修改密码",
      [
        ["oldPassword", "当前密码", "password", "", { wide: true }],
        ["newPassword", "新密码", "password", "", { help: "至少 6 个字符" }],
        ["repeat", "确认新密码", "password"],
      ],
      (v) => {
        if (v.newPassword !== v.repeat) throw new Error("两次输入的新密码不一致");
        return send("users/me/password", v, "PUT");
      },
    ),
  );
  $("#avatar-file", main).onchange = async (e) => {
    try {
      const f = e.target.files[0];
      if (!f) return;
      if (f.size > 256 * 1024) throw new Error("请选择 256 KB 以内的头像");
      const dataUrl = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(new Error("图片读取失败"));
        reader.readAsDataURL(f);
      });
      await send("users/me/avatar", { dataUrl });
      toast("头像已更新");
      await state.refresh();
    } catch (err) {
      toast(err.message, true);
    }
  };
}
async function noticeForm() {
  const o = await api("options"),
    teacher = state.user.role === "teacher";
  const scopes = teacher
    ? ["mystudents", "course"]
    : ["all", "role", "course", "class", "department", "user"];
  const form = formDialog(
    "发布通知",
    [
      ["title", "通知标题", "text", "", { wide: true }],
      ["content", "正文", "textarea"],
      ["scopeType", "接收范围", "select", scopes[0], { choices: scopes }],
      ["scopeValue", "接收对象", "text", "", { required: false }],
      ["publishTime", "发布时间", "datetime-local", "", { required: false, help: "留空即刻发布" }],
      ["deadline", "截止时间", "datetime-local", "", { required: false, help: "留空默认为发布后 30 天" }],
    ],
    (v) => send("notices", v),
    {
      submit: "发布",
      wide: true,
      onReady: (d) => {
        const type = $("[name=scopeType]", d),
          cell = $("[data-field=scopeValue]", d);
        const update = () => {
          let choices = [];
          if (type.value === "role")
            choices = [
              ["student", "学生"],
              ["teacher", "教师"],
              ["admin", "教务管理员"],
            ];
          if (type.value === "course") {
            const choicesById = new Map(
              (teacher ? o.schedules : o.courses).map((x) => [x.courseId, x.courseName]),
            );
            choices = [...choicesById];
          }
          if (type.value === "department") choices = o.departments.map((x) => [x.id, x.name]);
          if (type.value === "class") choices = o.classes.map((x) => [x.id, x.name]);
          cell.hidden = ["all", "mystudents"].includes(type.value);
          cell.innerHTML =
            "<span>接收对象</span>" +
            (type.value === "user"
              ? '<input name="scopeValue" required placeholder="输入学号、工号或账号 ID">'
              : `<select name="scopeValue" ${cell.hidden ? "disabled" : "required"}>${options(choices)}</select>`);
        };
        type.onchange = update;
        update();
      },
    },
  );
  return form;
}
async function showNotice(r, refresh) {
  if (r.received && !r.read && r.displayStatus !== "WITHDRAWN" && r.displayStatus !== "SCHEDULED") {
    await send("notices/" + r.id + "/read");
    r.read = 1;
    const boot = await api("bootstrap");
    state.stats = boot.stats;
    if (!boot.stats.unreadNotices) document.querySelector(".notif-dot")?.remove();
  }
  const d = modal(
    r.title,
    details([
      ["发布人", r.publisherName],
      ["状态", labels[r.displayStatus]],
      ["发布时间", r.publishTime],
      ["截止时间", r.deadline],
    ]) + `<div class="note-text">${esc(r.content)}</div>`,
  );
  d.addEventListener(
    "close",
    () => {
      if (refresh) refresh();
    },
    { once: true },
  );
}
export async function noticesPage(main) {
  const admin = state.user.role === "admin",
    pub = state.route === "publish",
    manage = admin || pub;
  const title = pub ? "发布通知" : admin ? "通知管理" : "通知中心";
  main.innerHTML =
    head(
      "NOTICES",
      title,
      manage ? "发布教学通知，查看接收范围与阅读回执。" : "查看发送给本人的教学通知及审批结果。",
      manage ? button("new-notice", "发布通知", "plus-lg", "primary") : "",
    ) + '<div id="notice-tabs"></div><div id="notice-list"></div>';
  bind(main, "#new-notice", noticeForm);
  const choices = pub
    ? [["published", "我发布的"]]
    : admin
      ? [
          ["manage", "全部通知"],
          ["inbox", "我收到的"],
          ["unread", "未读"],
        ]
      : [
          ["inbox", "全部通知"],
          ["unread", "未读"],
          ["read", "已读"],
        ];
  const selected = choices.some((c) => c[0] === state.tab[state.route])
    ? state.tab[state.route]
    : choices[0][0];
  tabs($("#notice-tabs", main), choices, selected, (v) => {
    state.tab[state.route] = v;
    state.refresh();
  });
  const filter = ["read", "unread"].includes(selected) ? selected : "",
    scope = ["manage", "published"].includes(selected) ? selected : "";
  const cols = [
    col("title", "通知标题"),
    col("publisherName", "发布人"),
    col("publishTime", "发布时间", (v) => esc(dateTime(v))),
    col("deadline", "截止时间", (v) => esc(dateTime(v))),
    col("displayStatus", "状态", chip),
  ];
  if (manage) cols.push(col("readCount", "已读 / 接收", (v, r) => esc(v + " / " + r.receiverCount)));
  else cols.push(col("read", "阅读", (v) => (v ? "已读" : "未读")));
  await table($("#notice-list", main), {
    path: "notices",
    title,
    columns: cols,
    initial: { filter, scope, keyword: state.keyword },
    filters: [
      { key: "from", type: "date", label: "发布起始日期" },
      { key: "to", type: "date", label: "发布截止日期" },
    ],
    actions: [
      { label: "查看", run: (r, reload) => showNotice(r, reload) },
      {
        label: "回执",
        when: (r) => admin || r.publisherId === state.user.id,
        run: async (r) => {
          const path = "notices/" + r.id + "/receipts";
          const stats = await api(path, { query: { pageSize: 1 } });
          const d = modal(
            "阅读回执",
            `<p>${esc(r.title)} · 已读 ${stats.readCount} 人，未读 ${stats.unreadCount} 人</p><div class="sectiongap receipt-list"></div>`,
            "",
            true,
          );
          await table($(".receipt-list", d), {
            path,
            title: "通知回执",
            columns: [
              col("name", "姓名"),
              col("number", "账号"),
              col("read", "阅读状态", (v) => (v ? "已读" : "未读")),
              col("readAt", "阅读时间"),
            ],
            filters: [
              {
                key: "read",
                label: "全部人员",
                choices: [
                  [1, "已读"],
                  [0, "未读"],
                ],
              },
            ],
          });
        },
      },
      {
        label: "撤回",
        danger: true,
        when: (r) =>
          r.status === "PUBLISHED" &&
          (admin || (r.publisherId === state.user.id && r.displayStatus !== "EXPIRED")),
        run: async (r, load) => {
          if (await confirmAction("撤回通知", "确认撤回《" + r.title + "》？接收人将无法继续查看。", true)) {
            await send("notices/" + r.id + "/withdraw");
            toast("通知已撤回");
            await load();
          }
        },
      },
    ],
  });
}
