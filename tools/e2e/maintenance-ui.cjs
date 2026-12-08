// Run only with the isolated icarex-t07-db container and the dedicated test API/UI ports.
const { chromium, request } = require(
  process.env.PLAYWRIGHT_MODULE || "playwright",
)
const { execFileSync } = require("node:child_process")
const fs = require("node:fs")
const assert = require("node:assert/strict")
const apiBase = "http://127.0.0.1:5170",
  base = "http://127.0.0.1:8470"
const password = "MaintenanceUiTest@123"
const out = ".tmp/maintenance-70"
fs.mkdirSync(out, { recursive: true })
const sql = (s) =>
  execFileSync(
    "docker",
    [
      "exec",
      "-i",
      "icarex-t07-db",
      "psql",
      "-U",
      "postgres",
      "-d",
      "postgres",
      "-v",
      "ON_ERROR_STOP=1",
      "-c",
      s,
    ],
    { encoding: "utf8" },
  )
const day = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Ho_Chi_Minh",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
}).format(new Date())
const ymd = (d) => d.toISOString().slice(0, 10)
const days = (s, n) => {
  const d = new Date(s + "T00:00:00Z")
  d.setUTCDate(d.getUTCDate() + n)
  return ymd(d)
}
const months = (s, n) => {
  const d = new Date(s + "T00:00:00Z"),
    target = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, 1))
  const last = new Date(
    Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0),
  ).getUTCDate()
  target.setUTCDate(Math.min(d.getUTCDate(), last))
  return ymd(target)
}
let browser
const pages = [],
  results = [],
  commands = []
const card = (p, title) =>
  p.locator(".plan-card").filter({ has: p.getByText(title, { exact: true }) })
async function main() {
  browser = await chromium.launch({
    executablePath:
      process.env.CHROME_PATH ||
      "C:/Program Files/Google/Chrome/Application/chrome.exe",
    headless: true,
  })
  const actors = {}
  for (const role of ["Owner", "Manager", "Contributor", "Viewer"]) {
    const ctx = await request.newContext({ baseURL: apiBase })
    const csrf = (await (await ctx.get("/api/v1/auth/csrf")).json()).token
    const email = `t07-${role.toLowerCase()}-${Date.now()}@example.test`
    const r = await ctx.post("/api/v1/auth/register", {
      headers: { "X-CSRF-TOKEN": csrf },
      data: { name: role, email, password, phone: "" },
    })
    assert.equal(r.status(), 201, await r.text())
    const account = await r.json()
    sql(
      `UPDATE "AspNetUsers" SET "EmailConfirmed"=true WHERE "Id"='${account.id}'`,
    )
    if (role === "Owner" || role === "Manager")
      assert.equal(
        (
          await ctx.post("/api/v1/auth/login", {
            headers: { "X-CSRF-TOKEN": csrf },
            data: { email, password },
          })
        ).status(),
        200,
      )
    actors[role] = { ctx, csrf, email, id: account.id }
  }
  const brand = crypto.randomUUID(),
    model = crypto.randomUUID()
  sql(
    `INSERT INTO vehicle_brands ("Id","VehicleType","Name","NormalizedName","IsActive","CreatedAtUtc","UpdatedAtUtc","Version") VALUES ('${brand}','Car','T07 Brand','T07 ${brand}',true,now(),now(),0); INSERT INTO vehicle_models ("Id","VehicleBrandId","Name","NormalizedName","IsActive","CreatedAtUtc","UpdatedAtUtc","Version") VALUES ('${model}','${brand}','T07 Model','T07 MODEL',true,now(),now(),0)`,
  )
  async function createCar(role, name) {
    const a = actors[role]
    const r = await a.ctx.post("/api/v1/vehicles", {
      headers: { "X-CSRF-TOKEN": a.csrf },
      data: {
        name,
        vehicleType: "Car",
        vehicleBrandId: brand,
        vehicleModelId: model,
        fuelType: "Gasoline",
        odometerUnit: "Kilometres",
        odometer: 10000,
      },
    })
    assert.equal(r.status(), 201, await r.text())
    return r.json()
  }
  const car = await createCar("Owner", "Xe kiểm thử kế hoạch"),
    viewed = await createCar("Manager", "Xe chỉ có quyền xem")
  const member = (vehicle, user, role) =>
    sql(
      `INSERT INTO vehicle_members ("Id","VehicleId","UserId","Role","JoinedAtUtc","CreatedAtUtc","Version") VALUES ('${crypto.randomUUID()}','${vehicle}','${user}','${role}',now(),now(),0)`,
    )
  for (const role of ["Manager", "Contributor", "Viewer"])
    member(car.id, actors[role].id, role)
  member(viewed.id, actors.Owner.id, "Viewer")
  const owner = actors.Owner,
    root = `/api/v1/vehicles/${car.id}/maintenance-plans`
  const planBody = (
    title,
    mode = "Time",
    baselineDate = day,
    cycleMonths = 6,
    thresholdDays = 1,
  ) => ({
    title,
    mode,
    baselineMeaning: "TrackingStart",
    baselineDate: mode === "Distance" ? null : baselineDate,
    baselineOdo: mode === "Time" ? null : 10000,
    cycleMonths: mode === "Distance" ? null : cycleMonths,
    cycleKm: mode === "Time" ? null : 5000,
    thresholdDays: mode === "Distance" ? null : thresholdDays,
    thresholdKm: mode === "Time" ? null : 500,
    version: null,
  })
  async function createPlan(body) {
    const r = await owner.ctx.post(root, {
      headers: { "X-CSRF-TOKEN": owner.csrf },
      data: body,
    })
    assert.equal(r.status(), 201, await r.text())
    return r.json()
  }
  let dueBase, dueCycle
  for (let n = 1; n <= 120; n++) {
    const b = months(day, -n)
    if (months(b, n) === day) {
      dueBase = b
      dueCycle = n
      break
    }
  }
  const period = (Date.parse(months(day, 1)) - Date.parse(day)) / 86400000
  const fixtures = [
    [
      await createPlan(
        planBody("Đến hạn kiểm thử", "Time", dueBase, dueCycle, 0),
      ),
      "Due",
      "Đến hạn",
    ],
    [
      await createPlan(planBody("Sắp hạn kiểm thử", "Time", day, 1, period)),
      "Soon",
      "Sắp đến hạn",
    ],
    [
      await createPlan(
        planBody("Quá hạn kiểm thử", "Time", months(day, -12), 1, 0),
      ),
      "Overdue",
      "Quá hạn",
    ],
    [await createPlan(planBody("Chưa hạn kiểm thử")), "NotDue", "Chưa đến hạn"],
    [
      await createPlan(planBody("ODO cũ kiểm thử", "Distance")),
      "Unknown",
      "Không đủ dữ liệu",
    ],
  ]
  assert.equal(
    (
      await owner.ctx.post(`/api/v1/vehicles/${car.id}/odometer-readings`, {
        headers: { "X-CSRF-TOKEN": owner.csrf },
        data: { date: days(day, -31), odo: 10000, note: "Old measurement" },
      })
    ).status(),
    201,
  )
  const completed = await createPlan(
    planBody("Kế hoạch có lịch sử", "Either", days(day, -1)),
  )
  const record = crypto.randomUUID(),
    item = crypto.randomUUID()
  sql(
    `INSERT INTO maintenance_records ("Id","AccountId","VehicleId","CreatedByUserId","Title","Date","Odo","Cost","Note","CreatedAtUtc","UpdatedAtUtc","Version") VALUES ('${record}','${owner.id}','${car.id}','${owner.id}','Completion fixture','${day}',10000,50000,'',now(),now(),0); INSERT INTO service_items ("Id","MaintenanceRecordId","Type","Title","Cost","PlanId") VALUES ('${item}','${record}','Maintenance','Completion',50000,'${completed.id}')`,
  )
  async function login(p, role) {
    await p.goto(base + "/login")
    await p.getByLabel(/^Email/).fill(actors[role].email)
    await p.getByLabel(/^Mật khẩu/).fill(password)
    await p.getByRole("button", { name: "Đăng nhập", exact: true }).click()
    await p.waitForURL(base + "/")
  }
  async function pageFor(role) {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 1000 },
    })
    const p = await context.newPage()
    p.setDefaultTimeout(20000)
    p.setDefaultNavigationTimeout(25000)
    pages.push(p)
    p.on("request", (r) => {
      if (r.url().includes("maintenance-plans") && r.method() !== "GET")
        commands.push({
          method: r.method(),
          path: new URL(r.url()).pathname,
          body: r.postDataJSON(),
        })
    })
    await login(p, role)
    return p
  }
  const p = await pageFor("Owner")
  await p.goto(base + "/maintenance-plans")
  await p
    .getByRole("heading", { name: "Kế hoạch bảo dưỡng", exact: true })
    .waitFor()
  for (const [plan, status, label] of fixtures) {
    const e = await (
      await owner.ctx.get(root + `/${plan.id}/evaluation`)
    ).json()
    assert.equal(e.status, status)
    await card(p, plan.title).getByText(label, { exact: true }).waitFor()
  }
  await card(p, "ODO cũ kiểm thử")
    .getByText("ODO cũ hoặc thiếu ngày đo", { exact: true })
    .waitFor()
  assert.equal(
    await p
      .getByRole("button", {
        name: `Xóa kế hoạch ${completed.title}`,
        exact: true,
      })
      .isDisabled(),
    true,
  )
  for (const width of [1440, 768, 360]) {
    await p.setViewportSize({ width, height: 1000 })
    assert.equal(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
      true,
    )
    await p.screenshot({ path: `${out}/plans-${width}.png`, fullPage: true })
  }
  await p.setViewportSize({ width: 1440, height: 1000 })
  results.push(
    "All five backend statuses/reasons, stale flag, completion delete guard and1440/768/360 layouts passed",
  )
  await p.getByRole("button", { name: "Tạo kế hoạch", exact: true }).click()
  const d = p.getByRole("dialog")
  await d.getByLabel("Tên kế hoạch", { exact: true }).fill("UI Thay dầu")
  await d.getByLabel("Chế độ", { exact: true }).click()
  await p.getByRole("option", { name: "Theo thời gian", exact: true }).click()
  assert.equal(await d.getByLabel("ODO mốc (km)", { exact: true }).count(), 0)
  await d.getByLabel("Ngưỡng nhắc (ngày)", { exact: true }).fill("9999")
  await d.getByRole("button", { name: "Lưu kế hoạch", exact: true }).click()
  await d
    .getByRole("alert")
    .filter({ hasText: "Ngưỡng ngày vượt chu kỳ" })
    .waitFor()
  assert.equal(
    await d.getByLabel("Tên kế hoạch", { exact: true }).inputValue(),
    "UI Thay dầu",
  )
  await d.getByLabel("Ngưỡng nhắc (ngày)", { exact: true }).fill("30")
  await d.getByRole("button", { name: "Lưu kế hoạch", exact: true }).click()
  await d.waitFor({ state: "hidden" })
  let stored = (await (await owner.ctx.get(root)).json()).find(
    (x) => x.title === "UI Thay dầu",
  )
  assert.equal(stored.mode, "Time")
  assert.equal(stored.baselineOdo, null)
  assert.equal(stored.cycleKm, null)
  assert.equal(stored.thresholdKm, null)
  await p.reload()
  await card(p, "UI Thay dầu").waitFor()
  await p
    .getByRole("button", { name: "Sửa kế hoạch UI Thay dầu", exact: true })
    .click()
  await d.getByLabel("Chế độ", { exact: true }).click()
  await p.getByRole("option", { name: "Theo quãng đường", exact: true }).click()
  await d.getByLabel("ODO mốc (km)", { exact: true }).fill("10000")
  await d.getByLabel("Chu kỳ (km)", { exact: true }).fill("2000")
  await d.getByLabel("Ngưỡng nhắc (km)", { exact: true }).fill("100")
  await d.getByRole("button", { name: "Lưu kế hoạch", exact: true }).click()
  await d.waitFor({ state: "hidden" })
  await p.reload()
  await card(p, "UI Thay dầu").waitFor()
  stored = await (await owner.ctx.get(root + `/${stored.id}`)).json()
  assert.equal(stored.mode, "Distance")
  assert.deepEqual(
    [stored.baselineDate, stored.cycleMonths, stored.thresholdDays],
    [null, null, null],
  )
  results.push(
    "Create Time, switch to Distance, hidden fields null, server validation preserves input and reload persistence passed",
  )
  await p
    .getByRole("button", { name: "Sửa kế hoạch UI Thay dầu", exact: true })
    .click()
  await d.getByLabel("Tên kế hoạch", { exact: true }).fill("Bản nháp được giữ")
  const current = await (await owner.ctx.get(root + `/${stored.id}`)).json()
  const changed = {
    ...planBody("Máy chủ đã đổi", "Distance"),
    cycleKm: 2000,
    thresholdKm: 100,
    version: current.version,
  }
  assert.equal(
    (
      await owner.ctx.put(root + `/${stored.id}`, {
        headers: { "X-CSRF-TOKEN": owner.csrf },
        data: changed,
      })
    ).status(),
    200,
  )
  await d.getByRole("button", { name: "Lưu kế hoạch", exact: true }).click()
  await d
    .getByText("Nội dung nhập được giữ nguyên.", { exact: false })
    .waitFor()
  assert.equal(
    await d.getByLabel("Tên kế hoạch", { exact: true }).inputValue(),
    "Bản nháp được giữ",
  )
  await p.screenshot({ path: `${out}/conflict.png`, fullPage: true })
  await d
    .getByRole("button", {
      name: "Lấy phiên bản mới, giữ nội dung nhập",
      exact: true,
    })
    .click()
  await d.getByText("Máy chủ hiện lưu:", { exact: false }).waitFor()
  assert.equal(
    await d.getByLabel("Tên kế hoạch", { exact: true }).inputValue(),
    "Bản nháp được giữ",
  )
  await d.getByRole("button", { name: "Lưu kế hoạch", exact: true }).click()
  await d.waitFor({ state: "hidden" })
  await p.reload()
  await card(p, "Bản nháp được giữ").waitFor()
  results.push(
    "Real409 preserves draft; explicit version reload keeps draft and displays latest server values before retry",
  )
  await p
    .getByRole("button", { name: "Tạm dừng Bản nháp được giữ", exact: true })
    .click()
  await card(p, "Bản nháp được giữ")
    .getByText("Đang tạm dừng", { exact: true })
    .waitFor()
  await p
    .getByRole("button", { name: "Tiếp tục Bản nháp được giữ", exact: true })
    .click()
  await card(p, "Bản nháp được giữ")
    .getByText("Đang tạm dừng", { exact: true })
    .waitFor({ state: "hidden" })
  // A different role on another vehicle must not leak its plan requests or offer creation.
  await p.locator("#vehicle-filter").click()
  await p
    .getByRole("option", { name: /Xe/ })
    .filter({ hasText: "Xe chỉ có quyền xem" })
    .click()
  await p.getByRole("alert").waitFor()
  assert.equal(
    await p.getByRole("button", { name: "Tạo kế hoạch", exact: true }).count(),
    0,
  )
  results.push("Per-vehicle Owner/Viewer grants respected in the same account")
  const manager = await pageFor("Manager")
  await manager.goto(base + "/maintenance-plans")
  await manager
    .getByRole("button", {
      name: "Sửa kế hoạch Bản nháp được giữ",
      exact: true,
    })
    .click()
  const md = manager.getByRole("dialog")
  await md.getByLabel("Tên kế hoạch", { exact: true }).fill("Manager cập nhật")
  await md.getByRole("button", { name: "Lưu kế hoạch", exact: true }).click()
  await md.waitFor({ state: "hidden" })
  await manager
    .getByRole("button", { name: "Xóa kế hoạch Manager cập nhật", exact: true })
    .click()
  await md.getByRole("button", { name: "Xác nhận xóa", exact: true }).click()
  await md.waitFor({ state: "hidden" })
  await card(manager, "Manager cập nhật").waitFor({ state: "hidden" })
  assert.equal((await owner.ctx.get(root + `/${stored.id}`)).status(), 404)
  results.push(
    "Owner pause/resume and Manager update/delete persisted through real API",
  )
  for (const role of ["Contributor", "Viewer"]) {
    const q = await pageFor(role)
    const requests = []
    q.on("request", (r) => {
      if (r.url().includes("maintenance-plans")) requests.push(r.url())
    })
    await q.goto(base + "/maintenance-plans")
    await q
      .getByText("Mục này chưa khả dụng với quyền truy cập hiện tại.", {
        exact: true,
      })
      .waitFor()
    assert.equal(
      await q
        .getByRole("button", { name: "Tạo kế hoạch", exact: true })
        .count(),
      0,
    )
    assert.equal(requests.length, 0)
    await q.screenshot({
      path: `${out}/${role.toLowerCase()}.png`,
      fullPage: true,
    })
    results.push(role + " has no plan requests or write actions")
  }
  fs.writeFileSync(
    `${out}/results.json`,
    JSON.stringify({ results, commands }, null, 2),
  )
  console.log(JSON.stringify(results, null, 2))
  await browser.close()
}
main().catch(async (e) => {
  console.error(e)
  for (let i = 0; i < pages.length; i++) {
    try {
      await pages[i].screenshot({
        path: `${out}/failure-${i}.png`,
        fullPage: true,
      })
    } catch {}
  }
  if (browser) await browser.close()
  process.exit(1)
})
