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
  button,
  go,
  confirmAction,
} from "./ui.js";
import { home, profilePage, noticesPage } from "./common.js";
import { enrollPage, requestsPage, studentsPage, teacherLeavesPage, approvalsPage } from "./teaching.js";
import { usersPage, coursesPage, roomsPage, logsPage, settingsPage } from "./management.js";

const catalog = {
  student: [
    ["工作台", [["home", "我的主页", "grid-1x2"]]],
    [
      "学习事务",
      [
        ["enroll", "选课与退课", "journal-bookmark"],
        ["reservations", "教室借用", "building"],
        ["leaves", "学生请假", "calendar-event"],
      ],
    ],
    [
      "个人服务",
      [
        ["notices", "通知中心", "bell"],
        ["profile", "个人中心", "person-circle"],
      ],
    ],
  ],
  teacher: [
    ["工作台", [["home", "教师工作台", "grid-1x2"]]],
    [
      "教学事务",
      [
        ["students", "我的课程学生", "people"],
        ["teacher-leaves", "学生请假情况", "clipboard-check"],
        ["changes", "调课申请", "calendar-week"],
        ["reservations", "教室借用", "building"],
      ],
    ],
    [
      "信息与账号",
      [
        ["publish", "发布通知", "megaphone"],
        ["notices", "通知中心", "bell"],
        ["profile", "个人中心", "person-circle"],
      ],
    ],
  ],
  admin: [
    [
      "工作台",
      [
        ["home", "教务工作台", "grid-1x2"],
        ["approvals", "审批中心", "clipboard-check"],
      ],
    ],
    [
      "教务管理",
      [
        ["users", "人员管理", "people"],
        ["courses", "课程管理", "journal-bookmark"],
        ["rooms", "教室管理", "building"],
        ["notices", "通知管理", "megaphone"],
      ],
    ],
    [
      "系统与账号",
      [
        ["logs", "操作日志", "clipboard-data"],
        ["settings", "系统设置", "gear"],
        ["profile", "个人中心", "person-circle"],
      ],
    ],
  ],
};
const pages = {
  home,
  enroll: enrollPage,
  reservations: requestsPage,
  leaves: requestsPage,
  changes: requestsPage,
  students: studentsPage,
  "teacher-leaves": teacherLeavesPage,
  approvals: approvalsPage,
  notices: noticesPage,
  publish: noticesPage,
  profile: profilePage,
  users: usersPage,
  courses: coursesPage,
  rooms: roomsPage,
  logs: logsPage,
  settings: settingsPage,
};
const app = $("#app");
let generation = 0,
  savedHash = "";
const brand = `<div class="brand"><span class="mark">${icon("book")}</span><div><strong>教学过程管理系统</strong><small>ACADEMIC SERVICES</small></div></div>`;
function clearSession() {
  sessionStorage.removeItem("tpms.token");
  state.user = null;
  state.tab = {};
  state.keyword = "";
  document.querySelectorAll("dialog").forEach((d) => d.close());
  history.replaceState(null, "", location.pathname);
  savedHash = "";
  showLogin();
}
window.addEventListener("tpms:expired", () => {
  clearSession();
  toast("会话已失效，请重新登录", true);
});
function showLogin() {
  generation++;
  document.title = "账号登录 · 教学过程管理系统";
  const remembered = localStorage.getItem("tpms.username") || "";
  app.innerHTML = `<main class="login-layout"><section class="login-photo"><div class="photo-brand"><span class="mark">${icon("book")}</span>教学过程管理系统</div><div class="photo-bottom"><small>TEACHING PROCESS MANAGEMENT SYSTEM</small><h2>教学事务工作台</h2><p>课程选修　/　教学安排　/　事务审批</p></div></section><section class="login-side"><form class="login-form"><small class="kicker">ACCOUNT ACCESS</small><h1>账号登录</h1><p class="hint">使用教务处创建的学号或工号进入个人工作台。</p><label class="field"><span>学号 / 工号</span><input name="account" required autocomplete="username" placeholder="请输入学号或工号" value="${esc(remembered)}"></label><label class="field"><span>登录密码</span><div class="input-wrap"><input name="password" required type="password" autocomplete="current-password" placeholder="请输入密码"><button type="button" class="iconbtn show-pw" aria-label="显示密码">${icon("eye")}</button></div></label><label class="check"><input type="checkbox" name="remember" ${remembered ? "checked" : ""}>记住账号</label><div class="formerror" role="alert"></div><button type="submit" class="btn primary login-button">登录工作台 ${icon("arrow-right")}</button><div class="demo"><label>填入示例账号</label><div class="choices">${[
    ["学生", "2023080909001"],
    ["教师", "T2018007"],
    ["教务管理员", "A2012003"],
  ]
    .map(([role, number]) => `<button type="button" data-demo="${number}">${role}</button>`)
    .join(
      "",
    )}</div><small class="hint">初始密码为 123456，首次登录须修改。</small></div></form></section></main>`;
  const f = $("form", app);
  f.querySelectorAll("[data-demo]").forEach(
    (b) =>
      (b.onclick = () => {
        f.account.value = b.dataset.demo;
        f.password.focus();
      }),
  );
  $(".show-pw", f).onclick = (e) => {
    const show = f.password.type === "password";
    f.password.type = show ? "text" : "password";
    e.currentTarget.innerHTML = icon(show ? "eye-slash" : "eye");
    e.currentTarget.setAttribute("aria-label", show ? "隐藏密码" : "显示密码");
  };
  f.onsubmit = async (e) => {
    e.preventDefault();
    const btn = $(".login-button", f);
    btn.disabled = true;
    $(".formerror", f).textContent = "";
    try {
      const data = await send("auth/login", { account: f.account.value.trim(), password: f.password.value });
      sessionStorage.setItem("tpms.token", data.token);
      if (f.remember.checked) localStorage.setItem("tpms.username", f.account.value.trim());
      else localStorage.removeItem("tpms.username");
      state.user = data.user;
      await render();
    } catch (e) {
      $(".formerror", f).textContent = e.message;
    } finally {
      btn.disabled = false;
    }
  };
}
function passwordGate() {
  document.title = "首次登录改密 · 教学过程管理系统";
  app.innerHTML = `<main class="login-layout"><section class="login-photo"><div class="photo-brand"><span class="mark">${icon("book")}</span>教学过程管理系统</div><div class="photo-bottom"><small>ACCOUNT SETTINGS</small><h2>设置个人密码</h2><p>${esc(state.user.name)}　/　${esc(state.user.roleName)}</p></div></section><section class="login-side"><form class="login-form"><small class="kicker">ACCOUNT SECURITY</small><h1>首次登录改密</h1><p class="hint">账号 ${esc(state.user.number)} 需要设置新密码后才能办理教学事务。</p>${[
    ["oldPassword", "当前密码"],
    ["newPassword", "新密码"],
    ["repeat", "确认新密码"],
  ]
    .map(
      ([n, l]) =>
        `<label class="field"><span>${l}</span><input name="${n}" type="password" required minlength="6" maxlength="128" autocomplete="${n === "oldPassword" ? "current-password" : "new-password"}" placeholder="${n === "newPassword" ? "至少 6 个字符" : l}"></label>`,
    )
    .join(
      "",
    )}<div class="formerror" role="alert"></div><button type="submit" class="btn primary login-button">保存并进入工作台 ${icon("arrow-right")}</button><button type="button" id="back-login" class="link sectiongap">返回登录</button></form></section></main>`;
  const f = $("form", app);
  f.onsubmit = async (e) => {
    e.preventDefault();
    const btn = $("[type=submit]", f);
    btn.disabled = true;
    try {
      if (f.newPassword.value !== f.repeat.value) throw new Error("两次输入的新密码不一致");
      await send(
        "users/me/password",
        { oldPassword: f.oldPassword.value, newPassword: f.newPassword.value },
        "PUT",
      );
      await render();
    } catch (e) {
      $(".formerror", f).textContent = e.message;
    } finally {
      btn.disabled = false;
    }
  };
  bind(f, "#back-login", async () => {
    try {
      await send("auth/logout");
    } finally {
      clearSession();
    }
  });
}
async function globalSearch() {
  if (!state.user || state.user.mustChangePassword || $("dialog[open]")) return;
  const d = modal(
    "全局搜索",
    `<input class="finput" type="search" placeholder="搜索课程、教室、人员或通知" aria-label="搜索关键字"><div class="hits">${empty("输入关键字查看可访问的结果")}</div>`,
  );
  const input = $("input", d),
    hits = $(".hits", d);
  let timer,
    seq = 0;
  input.oninput = () => {
    clearTimeout(timer);
    const n = ++seq;
    timer = setTimeout(async () => {
      const keyword = input.value.trim();
      if (!keyword) {
        hits.innerHTML = empty("输入关键字查看可访问的结果");
        return;
      }
      try {
        const { items } = await api("search", { query: { keyword } });
        if (n !== seq || !d.open) return;
        hits.innerHTML = items.length
          ? items
              .map(
                (r, i) =>
                  `<button class="resultbtn" data-hit="${i}"><span class="chip">${esc(r.category)}</span><strong>${esc(r.title)}</strong><span>${esc(r.subtitle)}</span></button>`,
              )
              .join("")
          : empty("没有符合条件的结果");
        hits.querySelectorAll("button").forEach(
          (b) =>
            (b.onclick = async () => {
              const item = items[+b.dataset.hit];
              d.close();
              state.keyword = item.title;
              if (item.category === "课程") {
                if (state.user.role === "teacher") state.tab.students = "courses";
                if (state.user.role === "admin") state.tab.courses = "courses";
                if (state.user.role === "student") state.tab.enroll = "available";
              }
              if (item.category === "学生") state.tab.students = "roster";
              if (item.category === "通知")
                state.tab.notices = state.user.role === "admin" ? "manage" : "inbox";
              if (item.category === "教室" && state.user.role !== "admin") {
                state.tab.reservations = "available";
              }
              if (item.page === state.route) await render();
              else go(item.page);
            }),
        );
      } catch (e) {
        hits.textContent = e.message;
      }
    }, 170);
  };
  input.focus();
}
async function render() {
  const stamp = ++generation;
  if (!sessionStorage.getItem("tpms.token")) {
    showLogin();
    return;
  }
  try {
    const boot = await api("bootstrap");
    if (stamp !== generation) return;
    Object.assign(state, boot);
    if (state.user.mustChangePassword) {
      passwordGate();
      return;
    }
    const role = state.user.role,
      groups = catalog[role],
      items = groups.flatMap((g) => g[1]);
    const entry = location.hash.slice(1) || document.documentElement.dataset.entry || "";
    const parts = entry.split("/").filter(Boolean);
    const item = items.find(([id]) => parts[0] === role && parts[1] === id) || items[0];
    state.route = item[0];
    const hash = linkTo(state.route);
    if (location.hash !== hash) history.replaceState(null, "", hash);
    savedHash = hash;
    const scope = role === "admin" ? "教务管理" : role === "teacher" ? "教学事务" : "学习事务";
    document.title = item[1] + " · 教学过程管理系统";
    app.innerHTML = `<div class="shell"><aside class="rail">${brand}<nav aria-label="角色菜单">${groups.map(([title, links]) => `<div class="navtitle">${title}</div>${links.map(([id, name, ico]) => `<a class="navlink ${state.route === id ? "active" : ""}" href="${linkTo(id)}" ${state.route === id ? 'aria-current="page"' : ""}>${icon(ico)}${name}</a>`).join("")}`).join("")}</nav><div class="rail-foot">${avatar(state.user)}<div><strong>${esc(state.user.name)}</strong><small>${esc(state.user.roleName)}</small></div><button type="button" class="iconbtn logout" aria-label="退出登录" title="退出登录">${icon("box-arrow-right")}</button></div></aside><div class="contentcol"><header class="topbar"><button class="iconbtn mobile-menu" aria-label="打开菜单">${icon("list")}</button><div class="crumb"><span>${scope}</span>${icon("chevron-right")}<b>${item[1]}</b></div><div class="top-actions"><button class="search-trigger">${icon("search")}<span>全局搜索</span><kbd>Ctrl K</kbd></button><a class="iconbtn" href="${linkTo("notices")}" aria-label="通知中心">${icon("bell")}${state.stats.unreadNotices ? '<span class="notif-dot"></span>' : ""}</a></div></header><main class="main" id="main"><div class="loading">正在加载…</div></main></div></div>`;
    bind(app, ".mobile-menu", () => $(".shell").classList.toggle("menu-open"));
    bind(app, ".search-trigger", globalSearch);
    bind(app, ".logout", async () => {
      if (!(await confirmAction("退出登录", "确认退出当前账号？"))) return;
      try {
        await send("auth/logout");
      } finally {
        clearSession();
      }
    });
    const main = $("#main");
    await pages[state.route](main);
    if (stamp === generation) {
      state.keyword = "";
    }
  } catch (e) {
    if (stamp !== generation) return;
    app.innerHTML = `<main class="main"><div class="errorbox">${esc(e.message)} ${button("retry-app", "重试")}</div></main>`;
    bind(app, "#retry-app", render);
  }
}
state.refresh = render;
window.addEventListener("hashchange", async () => {
  const dirty = $("dialog[data-dirty]") || $('[data-page-dirty="1"]');
  if (dirty && !confirm("放弃尚未保存的修改？")) {
    history.replaceState(null, "", savedHash);
    return;
  }
  document.querySelectorAll("dialog").forEach((d) => d.close());
  await render();
});
window.addEventListener("beforeunload", (e) => {
  if ($("dialog[data-dirty]") || $('[data-page-dirty="1"]')) {
    e.preventDefault();
    e.returnValue = "";
  }
});
document.addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
    e.preventDefault();
    globalSearch();
  }
});
render();
