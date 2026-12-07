export const state = {
  user: null,
  system: {},
  stats: {},
  route: "home",
  tab: {},
  keyword: "",
  refresh: async () => {},
};
export const $ = (selector, root = document) => root.querySelector(selector);
export const esc = (value) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
  );
export const icon = (name) => `<i class="ic ic-${esc(name)}" aria-hidden="true"></i>`;
export const weekdays = ["", "一", "二", "三", "四", "五", "六", "日"];
export const labels = {
  PENDING: "待审批",
  APPROVED: "已通过",
  REJECTED: "已驳回",
  CANCELLED: "已取消",
  OPEN: "开放选课",
  CLOSED: "已停开",
  NORMAL: "可使用",
  MAINTENANCE: "已停用",
  ACTIVE: "已启用",
  DISABLED: "已停用",
  PUBLISHED: "已发布",
  WITHDRAWN: "已撤回",
  EXPIRED: "已过期",
  SCHEDULED: "待发布",
  ENROLLED: "在读",
  SUSPENDED: "休学",
  GRADUATED: "已毕业",
  all: "全体人员",
  role: "指定角色",
  course: "指定课程",
  mystudents: "本人授课学生",
  class: "指定班级",
  department: "指定院系",
  user: "指定人员",
  time: "调整时间",
  room: "调整教室",
  both: "时间与教室",
};
export function chip(value) {
  const cls = ["APPROVED", "OPEN", "NORMAL", "ACTIVE", "PUBLISHED", "ENROLLED"].includes(value)
    ? "good"
    : ["PENDING", "SCHEDULED"].includes(value)
      ? "warn"
      : ["REJECTED", "DISABLED", "MAINTENANCE"].includes(value)
        ? "red"
        : "";
  return `<span class="chip ${cls}">${esc(labels[value] ?? value)}</span>`;
}
export const empty = (text = "暂无记录") =>
  `<div class="empty">${icon("inbox")}<span>${esc(text)}</span></div>`;
export const button = (id, label, ico = "", style = "") =>
  `<button type="button" id="${esc(id)}" class="btn ${style}">${ico ? icon(ico) : ""}${esc(label)}</button>`;
export const avatar = (u) =>
  `<span class="avatar">${u.avatarUrl ? `<img src="${esc(u.avatarUrl)}" alt="">` : esc((u.name || "我").slice(-1))}</span>`;
export const linkTo = (id) => `#/${state.user?.role || "student"}/${id}`;
export function toast(message, error = false) {
  const node = document.createElement("div");
  node.className = "toast" + (error ? " err" : "");
  node.textContent = message;
  $("#toasts").append(node);
  setTimeout(() => node.remove(), 4000);
}
export async function api(path, { method = "GET", body, query } = {}) {
  const params = new URLSearchParams();
  if (query) for (const [key, v] of Object.entries(query)) if (v !== "" && v != null) params.set(key, v);
  const headers = {};
  const token = sessionStorage.getItem("tpms.token");
  if (token) headers.Authorization = "Bearer " + token;
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20000);
  let res, data;
  try {
    res = await fetch("/api/v1/" + path + (params.toString() ? "?" + params : ""), {
      method,
      body: body === undefined ? undefined : JSON.stringify(body),
      headers,
      signal: controller.signal,
      cache: "no-store",
    });
    data = await res.json();
  } catch {
    throw new Error("无法连接服务器，请检查网络或服务器状态后重试");
  } finally {
    clearTimeout(timeout);
  }
  if (!res.ok || data.code !== 0) {
    if (res.status === 401 && token && path !== "auth/login") window.dispatchEvent(new Event("tpms:expired"));
    throw Object.assign(new Error(data.message || "操作失败"), { code: data.code, status: res.status });
  }
  return data.data;
}
export const send = (path, body = {}, method = "POST") => api(path, { method, body });
export function go(id) {
  location.hash = linkTo(id);
}
export function bind(scope, selector, callback) {
  const el = $(selector, scope);
  if (el)
    el.addEventListener("click", (e) =>
      Promise.resolve()
        .then(() => callback(e))
        .catch((err) => toast(err.message, true)),
    );
}
export function head(kicker, title, desc = "", actions = "") {
  return `<header class="pagehead"><div><small class="kicker">${esc(kicker)}</small><h1>${esc(title)}</h1>${desc ? `<p>${esc(desc)}</p>` : ""}</div><div class="actions">${actions}</div></header>`;
}
export const panel = (title, content, ico = "", action = "") =>
  `<section class="panel"><header class="panelhead"><h2>${ico ? icon(ico) : ""}${esc(title)}</h2>${action}</header><div class="panelbody">${content}</div></section>`;
export const details = (pairs) =>
  `<dl class="dlgrid">${pairs
    .filter((x) => x[1] != null && x[1] !== "")
    .map(([k, v, wide]) => `<div class="${wide ? "span2" : ""}"><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`)
    .join("")}</dl>`;
export function modal(title, content, footer = "", wide = false) {
  const d = document.createElement("dialog");
  if (wide) d.className = "wide";
  d.setAttribute("aria-label", title);
  d.innerHTML = `<div class="dhead"><h2>${esc(title)}</h2><button type="button" class="iconbtn close" aria-label="关闭">${icon("x-lg")}</button></div><div class="dbody">${content}</div>${footer ? `<div class="dfoot">${footer}</div>` : ""}`;
  document.body.append(d);
  const close = () => {
    if (!d.dataset.dirty || confirm("放弃尚未保存的修改？")) d.close();
  };
  $(".close", d).onclick = close;
  d.addEventListener("cancel", (e) => {
    e.preventDefault();
    close();
  });
  d.addEventListener("close", () => d.remove(), { once: true });
  d.showModal();
  return d;
}
export function confirmAction(title, message, danger = false) {
  return new Promise((resolve) => {
    const d = modal(
      title,
      `<p>${esc(message)}</p>`,
      button("cancel-confirm", "取消") +
        button("yes-confirm", "确认" + (title.length < 7 ? title : ""), "", danger ? "danger" : "primary"),
    );
    $("#cancel-confirm", d).onclick = () => d.close();
    $("#yes-confirm", d).onclick = () => {
      d.returnValue = "yes";
      d.close("yes");
    };
    d.addEventListener("close", () => resolve(d.returnValue === "yes"), { once: true });
  });
}
export function options(list, current) {
  return list
    .map((item) => {
      const [v, l] = Array.isArray(item) ? item : [item, labels[item] ?? item];
      return `<option value="${esc(v)}" ${String(v) === String(current) ? "selected" : ""}>${esc(l)}</option>`;
    })
    .join("");
}
export function field(f) {
  const [key, label, type = "text", value = "", opts = {}] = f;
  let v = value ?? "";
  const selectOpts = opts.choices || [];
  const id = "f-" + key;
  const req = opts.required === false ? "" : "required";
  const attrs = `name="${esc(key)}" id="${esc(id)}" ${req} ${opts.disabled ? "disabled" : ""} ${opts.min != null ? `min="${esc(opts.min)}"` : ""} ${opts.max != null ? `max="${esc(opts.max)}"` : ""} ${opts.step ? `step="${esc(opts.step)}"` : ""} ${opts.placeholder ? `placeholder="${esc(opts.placeholder)}"` : ""}`;
  let input;
  if (type === "select") input = `<select ${attrs}>${options(selectOpts, v)}</select>`;
  else if (type === "textarea") input = `<textarea ${attrs}>${esc(v)}</textarea>`;
  else if (type === "checks") {
    input = `<div class="choicebox">${selectOpts.length ? selectOpts.map(([val, name]) => `<label class="check"><input type="checkbox" name="${esc(key)}" value="${esc(val)}" ${Array.isArray(v) && v.includes(val) ? "checked" : ""}>${esc(name)}</label>`).join("") : "暂无可选课程，请先选课"}</div>`;
  } else {
    if (type === "datetime-local") v = String(v).replace(" ", "T").slice(0, 16);
    input = `<input type="${esc(type)}" ${attrs} value="${esc(v)}" ${type === "password" ? 'autocomplete="new-password"' : ""}>`;
  }
  const tag = type === "checks" ? "div" : "label";
  return `<${tag} class="field ${opts.wide || type === "checks" || type === "textarea" ? "span2" : ""}" data-field="${esc(key)}"><span>${esc(label)}${req ? "<em>*</em>" : ""}</span>${input}${opts.help ? `<small>${esc(opts.help)}</small>` : ""}</${tag}>`;
}
export function formDialog(
  title,
  fields,
  save,
  { submit = "保存", intro = "", onReady, onDone, wide = false, confirmText = "" } = {},
) {
  const d = modal(
    title,
    `${intro ? `<p class="hint" style="margin-bottom:15px">${esc(intro)}</p>` : ""}<form><div class="formgrid">${fields.map(field).join("")}</div><div class="formerror" role="alert"></div><button type="submit" hidden></button></form>`,
    button("cancel-form", "取消") + button("submit-form", submit, "", "primary"),
    wide,
  );
  const form = $("form", d),
    btn = $("#submit-form", d);
  form.oninput = () => {
    d.dataset.dirty = "1";
  };
  $("#cancel-form", d).onclick = () => $(".close", d).click();
  btn.onclick = () => form.requestSubmit();
  form.onsubmit = async (e) => {
    e.preventDefault();
    if (btn.disabled) return;
    const data = {},
      fd = new FormData(form);
    const err = $(".formerror", d);
    err.textContent = "";
    for (const [key, , type, , opts = {}] of fields) {
      if (!form.querySelector(`[name="${key}"]:not(:disabled)`)) continue;
      if (type === "checks") {
        data[key] = fd.getAll(key);
        if (opts.required !== false && !data[key].length) {
          err.textContent = "请至少选择一项";
          return;
        }
      } else if (fd.has(key)) data[key] = type === "number" ? Number(fd.get(key)) : fd.get(key);
    }
    if (confirmText && !(await confirmAction(title, confirmText, true))) return;
    btn.disabled = true;
    const originalLabel = btn.textContent;
    const waiting = setTimeout(() => {
      btn.textContent = "正在处理…";
    }, 5000);
    try {
      const result = await save(data, d);
      delete d.dataset.dirty;
      d.close();
      toast(result?.message || "已保存");
      if (onDone) await onDone(result);
      else await state.refresh();
    } catch (e) {
      err.textContent = e.message;
    } finally {
      clearTimeout(waiting);
      btn.textContent = originalLabel;
      btn.disabled = false;
    }
  };
  if (onReady) onReady(d);
  return d;
}
export function tabs(root, choices, active, onChange) {
  root.innerHTML = `<div class="tabs" role="tablist">${choices.map(([v, l]) => `<button role="tab" aria-selected="${v === active}" class="tab ${v === active ? "active" : ""}" data-tab="${esc(v)}">${esc(l)}</button>`).join("")}</div>`;
  root.querySelectorAll("[data-tab]").forEach((b) => (b.onclick = () => onChange(b.dataset.tab)));
}
export const col = (key, label, render, sort = key) => ({ key, label, render, sort });
export const statusCol = col("status", "状态", (v) => chip(v));
function exportCsv(title, columns, rows) {
  const quote = (v) => {
    let s = String(v ?? "");
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return '"' + s.replace(/"/g, '""') + '"';
  };
  const lists = [
    columns.map((c) => c.label),
    ...rows.map((r) => columns.map((c) => (c.csv ? c.csv(r) : (labels[r[c.key]] ?? r[c.key])))),
  ];
  const blob = new Blob(["\ufeff", lists.map((row) => row.map(quote).join(",")).join("\r\n")], {
    type: "text/csv;charset=utf-8;",
  });
  const url = URL.createObjectURL(blob),
    a = document.createElement("a");
  a.href = url;
  a.download = title + "-" + state.system.today + ".csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export async function table(
  root,
  { path, title, columns, actions = [], filters = [], initial = {}, placeholder = "搜索列表", pageSize = 10 },
) {
  const query = { page: 1, pageSize, ...initial };
  const filterHtml = filters
    .map((f) =>
      f.choices
        ? `<select class="finput" data-filter="${esc(f.key)}" aria-label="${esc(f.label)}">${options([["", f.label], ...f.choices], query[f.key])}</select>`
        : `<input class="finput" aria-label="${esc(f.label)}" title="${esc(f.label)}" data-filter="${esc(f.key)}" type="${f.type || "text"}" placeholder="${esc(f.label)}">`,
    )
    .join("");
  root.innerHTML = `<div class="panel"><form class="bar"><input class="finput" type="search" aria-label="搜索列表" placeholder="${esc(placeholder)}" value="${esc(query.keyword || "")}">${filterHtml}<button class="btn" type="submit">${icon("search")}查询</button><button class="btn export" type="button">${icon("download")}导出 CSV</button></form><div class="results"><div class="loading">正在读取记录…</div></div></div>`;
  const out = $(".results", root);
  let ticket = 0;
  const load = async () => {
    const current = ++ticket;
    try {
      const data = await api(path, { query });
      if (current !== ticket || !root.isConnected) return;
      const items = data.items;
      query.page = data.page;
      out.innerHTML = `<div class="tablewrap"><table><thead><tr>${columns.map((c, i) => `<th>${c.sort ? `<button type="button" data-sort="${i}">${esc(c.label)} ${icon("arrow-down-up")}</button>` : esc(c.label)}</th>`).join("")}${actions.length ? "<th>操作</th>" : ""}</tr></thead><tbody>${items.map((row, i) => `<tr>${columns.map((c) => `<td>${c.render ? c.render(row[c.key], row) : esc(row[c.key] ?? "—")}</td>`).join("")}${actions.length ? `<td><div class="rowacts">${actions.map((a, j) => (!a.when || a.when(row) ? `<button type="button" class="link ${a.danger ? "danger" : ""}" data-row="${i}" data-act="${j}">${esc(typeof a.label === "function" ? a.label(row) : a.label)}</button>` : "")).join("")}</div></td>` : ""}</tr>`).join("")}</tbody></table></div>${items.length ? "" : empty("没有符合条件的记录")}<div class="pager"><span class="total">共 ${data.total} 条</span><select aria-label="每页条数">${options(
        [
          [10, "10 条 / 页"],
          [20, "20 条 / 页"],
          [50, "50 条 / 页"],
        ],
        query.pageSize,
      )}</select><button class="iconbtn prev" type="button" aria-label="上一页" ${data.page <= 1 ? "disabled" : ""}>${icon("chevron-left")}</button><span>${data.page} / ${Math.max(1, Math.ceil(data.total / query.pageSize))}</span><button class="iconbtn next" type="button" aria-label="下一页" ${data.page * query.pageSize >= data.total ? "disabled" : ""}>${icon("chevron-right")}</button></div>`;
      out.querySelectorAll("[data-act]").forEach(
        (b) =>
          (b.onclick = async () => {
            b.disabled = true;
            try {
              await actions[+b.dataset.act].run(items[+b.dataset.row], load, { ...query });
            } catch (e) {
              toast(e.message, true);
            } finally {
              b.disabled = false;
            }
          }),
      );
      out.querySelectorAll("[data-sort]").forEach(
        (b) =>
          (b.onclick = () => {
            const sort = columns[+b.dataset.sort].sort;
            query.dir = query.sort === sort && query.dir === "asc" ? "desc" : "asc";
            query.sort = sort;
            query.page = 1;
            load();
          }),
      );
      $(".prev", out).onclick = () => {
        query.page--;
        load();
      };
      $(".next", out).onclick = () => {
        query.page++;
        load();
      };
      $(".pager select", out).onchange = (e) => {
        query.pageSize = +e.target.value;
        query.page = 1;
        load();
      };
    } catch (e) {
      if (current !== ticket) return;
      out.innerHTML = `<div class="errorbox">${esc(e.message)}${button("retry", "重试")}</div>`;
      bind(out, "#retry", load);
    }
  };
  const search = $("input[type=search]", root);
  $(".bar", root).onsubmit = (e) => {
    e.preventDefault();
    query.keyword = search.value.trim();
    query.page = 1;
    load();
  };
  root.querySelectorAll("[data-filter]").forEach((el) => {
    el.value = query[el.dataset.filter] ?? "";
    el.onchange = () => {
      query[el.dataset.filter] = el.value;
      query.keyword = search.value.trim();
      query.page = 1;
      load();
    };
  });
  bind(root, ".export", async (e) => {
    const b = e.currentTarget || $(".export", root);
    b.disabled = true;
    try {
      let all = [],
        p = 1,
        total;
      do {
        const d = await api(path, { query: { ...query, page: p, pageSize: 200 } });
        all.push(...d.items);
        total = d.total;
        if (!d.items.length || d.page < p) break;
        p++;
      } while (all.length < total);
      exportCsv(title, columns, all);
      toast("已导出 " + all.length + " 条记录");
    } finally {
      b.disabled = false;
    }
  });
  await load();
  return load;
}
export const dateTime = (value) =>
  String(value || "")
    .replace("T", " ")
    .slice(0, 16);
export const slot = (r) => `周${weekdays[r.weekday]} · 第 ${r.periodStart}–${r.periodEnd} 节`;
export const stateFilter = {
  key: "status",
  label: "全部状态",
  choices: ["PENDING", "APPROVED", "REJECTED", "CANCELLED"],
};
