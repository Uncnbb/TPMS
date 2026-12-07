const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const url = process.argv[2];
if (!url || !/^http:\/\/127\.0\.0\.1:\d+$/.test(url))
  throw Error("Run this suite through ui_smoke.py, which creates an isolated database.");
const imageDir = process.env.TPMS_QA_DIR;
const edgePaths = [
  process.env.TPMS_BROWSER,
  process.env["ProgramFiles(x86)"] &&
    path.join(process.env["ProgramFiles(x86)"], "Microsoft/Edge/Application/msedge.exe"),
  process.env.ProgramFiles && path.join(process.env.ProgramFiles, "Google/Chrome/Application/chrome.exe"),
].filter(Boolean);
let completed = 0;
const errors = [];
const roles = {
  student: ["学生", "2023080909001"],
  teacher: ["教师", "T2018007"],
  admin: ["教务管理员", "A2012003"],
};
const freshPassword = "Browser-Demo-19";
async function check(title, task) {
  await task();
  completed++;
  console.log("PASS", title);
}
async function shot(page, name) {
  if (imageDir) {
    fs.mkdirSync(imageDir, { recursive: true });
    await page.screenshot({ path: path.join(imageDir, name + ".png"), fullPage: true });
  }
}
async function heading(p, name) {
  await p.getByRole("heading", { name, exact: true, level: 1 }).waitFor();
}
async function goto(p, id) {
  await p.locator('nav a[href$="/' + id + '"]').click();
  await p.locator('nav a.active[href$="/' + id + '"]').waitFor();
  await p.locator("#main h1").waitFor();
  if (await p.locator("#main .results").count()) await p.locator("#main .pager").first().waitFor();
}
async function modal(p, name) {
  const d = p.getByRole("dialog", { name, exact: true });
  await d.waitFor();
  return d;
}
async function put(d, name, value) {
  await d.locator('[name="' + name + '"]').fill(value);
}
async function save(p, d) {
  await d.locator("#submit-form").click();
  await d.waitFor({ state: "detached" });
}
async function accept(p) {
  const yes = p.locator("dialog[open] #yes-confirm");
  await yes.click();
  await yes.waitFor({ state: "detached" });
}
async function roleLogin(browser, role) {
  const ctx = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    locale: "zh-CN",
    acceptDownloads: true,
  });
  const p = await ctx.newPage();
  p.setDefaultTimeout(6500);
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("dialog", (d) => d.accept());
  await p.goto(url);
  await heading(p, "账号登录");
  if (role === "student") await shot(p, "login");
  await p.getByRole("button", { name: roles[role][0], exact: true }).click();
  assert.equal(await p.locator("[name=account]").inputValue(), roles[role][1]);
  await p.locator("[name=password]").fill("123456");
  await p.getByRole("button", { name: "登录工作台" }).click();
  await heading(p, "首次登录改密");
  await put(p, "oldPassword", "123456");
  await put(p, "newPassword", freshPassword);
  await put(p, "repeat", freshPassword);
  await p.getByRole("button", { name: "保存并进入工作台" }).click();
  await p.locator("#main .stats").waitFor();
  await shot(p, role + "-dashboard");
  assert.equal(await p.locator("nav a").count(), { student: 6, teacher: 8, admin: 9 }[role]);
  return p;
}
function future(days) {
  const t = new Date(process.env.TPMS_TEST_TODAY + "T12:00:00Z");
  t.setUTCDate(t.getUTCDate() + days);
  return t.toISOString().slice(0, 10);
}
(async () => {
  const browser = await chromium.launch({
    headless: true,
    executablePath: edgePaths.find((x) => fs.existsSync(x)),
    args: ["--disable-gpu", "--disable-background-networking"],
  });
  let s, t, a;
  try {
    await check("Student login and mandatory password change", async () => {
      s = await roleLogin(browser, "student");
    });
    await check("Enrollment, withdrawal, selection restored", async () => {
      await goto(s, "enroll");
      const row = s.getByRole("row").filter({ hasText: "软件工程" }).first();
      await row.getByRole("button", { name: "选课", exact: true }).click();
      await accept(s);
      await row.getByRole("button", { name: "退课" }).waitFor();
      await row.getByRole("button", { name: "退课" }).click();
      await accept(s);
      await row.getByRole("button", { name: "选课", exact: true }).waitFor();
      await row.getByRole("button", { name: "选课", exact: true }).click();
      await accept(s);
      await row.getByRole("button", { name: "退课" }).waitFor();
    });
    await check("Student leave submission", async () => {
      await goto(s, "leaves");
      await s.getByRole("button", { name: "申请请假" }).click();
      const d = await modal(s, "提交请假申请");
      await put(d, "startTime", future(3) + "T08:00");
      await put(d, "endTime", future(3) + "T12:00");
      await d.locator('[name=scheduleIds][value="2"]').check();
      await put(d, "reason", "界面测试学生请假");
      await save(s, d);
      await s.getByRole("row").filter({ hasText: "事假" }).first().waitFor();
    });
    await check("Classroom availability, reservation and cancellation", async () => {
      await goto(s, "reservations");
      await s.getByRole("tab", { name: "可用教室" }).click();
      const row = s.getByRole("row").filter({ hasText: "C301" });
      await row.getByRole("button", { name: "申请借用" }).click();
      const d = await modal(s, "申请借用教室");
      await put(d, "useDate", future(5));
      await put(d, "purpose", "界面测试教研");
      await save(s, d);
      await s.getByRole("tab", { name: "我的借用" }).click();
      await s.getByRole("row").filter({ hasText: "C301" }).getByRole("button", { name: "取消" }).click();
      await accept(s);
      await s.getByRole("cell", { name: "已取消", exact: true }).waitFor();
    });
    await check("Student profile and Ctrl+K scope search", async () => {
      await goto(s, "profile");
      await s.getByRole("button", { name: "编辑", exact: true }).click();
      const d = await modal(s, "编辑联系方式");
      await put(d, "email", "student@example.edu");
      await save(s, d);
      await s.getByText("student@example.edu").waitFor();
      await s.keyboard.press("Control+k");
      const search = await modal(s, "全局搜索");
      await search.getByRole("searchbox").fill("软件工程");
      await search.locator(".resultbtn").first().click();
      await heading(s, "选课与退课");
    });
    await check("Teacher login and teaching roster", async () => {
      t = await roleLogin(browser, "teacher");
      await goto(t, "students");
      await t.getByRole("row").filter({ hasText: "林知远" }).first().waitFor();
    });
    await check("Teacher reads a course-related leave", async () => {
      await goto(t, "teacher-leaves");
      const row = t.getByRole("row").filter({ hasText: "林知远" }).first();
      await row.getByRole("button", { name: "标记已阅" }).click();
      await row.getByText("已阅", { exact: true }).waitFor();
    });
    await check("Teacher submits a schedule change", async () => {
      await goto(t, "changes");
      await t.getByRole("button", { name: "申请调课" }).click();
      const d = await modal(t, "提交调课申请");
      await d.locator("[name=scheduleId]").selectOption("1");
      await d.locator("[name=changeType]").selectOption("time");
      await d.locator("[name=newWeekday]").selectOption("7");
      await put(d, "reason", "界面测试调课");
      await save(t, d);
      await t.getByRole("row").filter({ hasText: "软件工程" }).waitFor();
    });
    await check("Publish notification to a course", async () => {
      await goto(t, "publish");
      await t.getByRole("button", { name: "发布通知", exact: true }).click();
      const d = await modal(t, "发布通知");
      await put(d, "title", "界面测试课程通知");
      await put(d, "content", "本次课程的阅读任务已更新。");
      await d.locator("[name=scopeType]").selectOption("course");
      await d.locator("[name=scopeValue]").selectOption("2");
      await save(t, d);
      await t.getByRole("row").filter({ hasText: "界面测试课程通知" }).waitFor();
    });
    await check("Student opens a notification, teacher sees receipt and withdraws", async () => {
      await goto(s, "notices");
      await s
        .getByRole("row")
        .filter({ hasText: "界面测试课程通知" })
        .getByRole("button", { name: "查看" })
        .click();
      const note = await modal(s, "界面测试课程通知");
      await note.getByText("本次课程的阅读任务已更新。").waitFor();
      await note.getByRole("button", { name: "关闭" }).click();
      const row = t.getByRole("row").filter({ hasText: "界面测试课程通知" });
      await row.getByRole("button", { name: "回执" }).click();
      const receipts = await modal(t, "阅读回执");
      await receipts
        .getByRole("row")
        .filter({ hasText: "林知远" })
        .getByText("已读", { exact: true })
        .waitFor();
      await receipts.getByRole("button", { name: "关闭" }).click();
      await row.getByRole("button", { name: "撤回" }).click();
      await accept(t);
      await row.getByText("已撤回", { exact: true }).waitFor();
    });
    await check("Admin login and both cross-role approvals", async () => {
      a = await roleLogin(browser, "admin");
      await goto(a, "approvals");
      for (const applicant of ["林知远", "陈思源"]) {
        const row = a.getByRole("row").filter({ hasText: applicant }).first();
        await row.getByRole("button", { name: "详情" }).click();
        await a.getByRole("dialog").getByRole("button", { name: "关闭" }).click();
        await row.getByRole("button", { name: "通过" }).click();
        const d = await modal(a, "通过申请");
        await put(d, "comment", "界面核准");
        await d.locator("#submit-form").click();
        await accept(a);
        await d.waitFor({ state: "detached" });
        await row.waitFor({ state: "detached" });
      }
      await goto(s, "leaves");
      await s.getByRole("row").filter({ hasText: "界面核准" }).getByText("已通过").waitFor();
    });
    await check("Admin creates and edits personnel", async () => {
      await goto(a, "users");
      await a.getByRole("button", { name: "新增人员", exact: true }).click();
      let d = await modal(a, "新增人员");
      await put(d, "number", "2026000119");
      await put(d, "name", "界面学生");
      await save(a, d);
      const row = a.getByRole("row").filter({ hasText: "2026000119" });
      await row.getByRole("button", { name: "编辑" }).click();
      d = await modal(a, "编辑人员");
      await put(d, "name", "界面学生甲");
      await save(a, d);
      await row.getByText("界面学生甲").waitFor();
    });
    await check("Admin creates room, course and timetable entry", async () => {
      await goto(a, "rooms");
      await a.getByRole("button", { name: "新增教室" }).click();
      let d = await modal(a, "新增教室");
      await put(d, "roomNo", "Z019");
      await put(d, "building", "测试楼");
      await save(a, d);
      await a.getByText("Z019", { exact: true }).waitFor();
      await goto(a, "courses");
      await a.getByRole("button", { name: "新增课程" }).click();
      d = await modal(a, "新增课程");
      await put(d, "courseNo", "UX019");
      await put(d, "courseName", "界面课程");
      await put(d, "enrollEnd", future(14) + "T23:00");
      await save(a, d);
      await a.getByRole("row").filter({ hasText: "UX019" }).getByRole("button", { name: "排课" }).click();
      d = await modal(a, "新增排课");
      await d.locator("[name=weekday]").selectOption("6");
      await d.locator("[name=classroomId]").selectOption({ label: "测试楼 · Z019" });
      await save(a, d);
      await a.getByRole("tab", { name: "排课安排" }).click();
      await a.getByRole("row").filter({ hasText: "UX019" }).getByText("Z019").waitFor();
    });
    await check("Audit list and downloadable CSV", async () => {
      await goto(a, "logs");
      const dl = a.waitForEvent("download");
      await a.getByRole("button", { name: "导出 CSV" }).click();
      const f = await dl;
      assert.match(f.suggestedFilename(), /\.csv$/);
      const content = fs.readFileSync(await f.path(), "utf8");
      assert.ok(content.includes("操作时间") && content.includes("审批通过"));
    });
    await check("Admin creates a database backup", async () => {
      await goto(a, "settings");
      await a.getByRole("button", { name: "创建备份" }).click();
      await a.getByRole("row").filter({ hasText: "手动备份" }).waitFor();
    });
    await check("All 23 role pages and responsive navigation", async () => {
      for (const p of [s, t, a]) {
        const links = await p
          .locator("nav a")
          .evaluateAll((xs) =>
            xs.map((x) => [x.getAttribute("href").split("/").pop(), x.textContent.trim()]),
          );
        for (const [id, title] of links) {
          await goto(p, id);
          await heading(p, title);
          assert.equal(await p.locator("#main .errorbox").count(), 0);
        }
        const role = p === s ? "student" : p === t ? "teacher" : "admin";
        await p.setViewportSize({ width: 1280, height: 800 });
        for (const [id, title] of links) {
          await p.goto(url + "/" + role + "/" + id + ".html");
          await heading(p, title);
          assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        }
      }
      await s.setViewportSize({ width: 390, height: 844 });
      await s.getByRole("button", { name: "打开菜单" }).click();
      await s.locator('nav a[href$="/home"]').click();
      await s.locator(".stats").waitFor();
      assert.ok(await s.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await shot(s, "mobile");
      assert.deepEqual(errors, []);
    });
    console.log("TOTAL " + completed + " PASS / 0 FAIL");
  } catch (err) {
    for (const [i, p] of [s, t, a].entries()) if (p) await shot(p, "failure-" + i);
    throw err;
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
