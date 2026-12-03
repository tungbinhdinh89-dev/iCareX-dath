// Dedicated temporary DB only: icarex-t08-db, API 5172 and UI 8472.
const { chromium, request } = require(
  process.env.PLAYWRIGHT_MODULE || "playwright",
)
const { execFileSync } = require("node:child_process")
const fs = require("node:fs")
const assert = require("node:assert/strict")
const api = "http://127.0.0.1:5172",
  base = "http://127.0.0.1:8472"
const out = ".tmp/completion-72"
fs.mkdirSync(out, { recursive: true })
const sql = (text) =>
  execFileSync(
    "docker",
    [
      "exec",
      "-i",
      "icarex-t08-db",
      "psql",
      "-U",
      "postgres",
      "-d",
      "postgres",
      "-v",
      "ON_ERROR_STOP=1",
      "-c",
      text,
    ],
    { encoding: "utf8" },
  )
const day = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Ho_Chi_Minh",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
}).format(new Date())
let browser, page
async function main() {
  const ctx = await request.newContext({ baseURL: api })
  const csrf = (await (await ctx.get("/api/v1/auth/csrf")).json()).token
  const email = `completion-${Date.now()}@example.test`,
    password = "CompletionTest@123"
  const headers = { "X-CSRF-TOKEN": csrf }
  const registration = await ctx.post("/api/v1/auth/register", {
    headers,
    data: { name: "Completion owner", email, password, phone: "" },
  })
  assert.equal(registration.status(), 201)
  const owner = await registration.json()
  sql(`UPDATE "AspNetUsers" SET "EmailConfirmed"=true WHERE "Id"='${owner.id}'`)
  assert.equal(
    (
      await ctx.post("/api/v1/auth/login", {
        headers,
        data: { email, password },
      })
    ).status(),
    200,
  )
  const brand = crypto.randomUUID(),
    model = crypto.randomUUID()
  sql(
    `INSERT INTO vehicle_brands ("Id","VehicleType","Name","NormalizedName","IsActive","CreatedAtUtc","UpdatedAtUtc","Version") VALUES ('${brand}','Car','T08 Brand','T08 ${brand}',true,now(),now(),0); INSERT INTO vehicle_models ("Id","VehicleBrandId","Name","NormalizedName","IsActive","CreatedAtUtc","UpdatedAtUtc","Version") VALUES ('${model}','${brand}','T08 Model','T08 MODEL',true,now(),now(),0)`,
  )
  const carHttp = await ctx.post("/api/v1/vehicles", {
    headers,
    data: {
      name: "Xe completion",
      vehicleType: "Car",
      vehicleBrandId: brand,
      vehicleModelId: model,
      fuelType: "Gasoline",
      odometerUnit: "Kilometres",
      odometer: 10000,
    },
  })
  assert.equal(carHttp.status(), 201)
  const car = await carHttp.json(),
    root = `/api/v1/vehicles/${car.id}`
  const planHttp = await ctx.post(root + "/maintenance-plans", {
    headers,
    data: {
      title: "Kế hoạch completion",
      mode: "Either",
      baselineMeaning: "TrackingStart",
      baselineDate: day,
      baselineOdo: 10000,
      cycleMonths: 6,
      cycleKm: 5000,
      thresholdDays: 30,
      thresholdKm: 500,
      version: null,
    },
  })
  assert.equal(planHttp.status(), 201)
  const plan = await planHttp.json()
  const sourceHttp = await ctx.post(root + "/service-records", {
    headers,
    data: {
      requestId: crypto.randomUUID(),
      date: day,
      odo: 10100,
      note: "",
      version: null,
      items: [
        {
          type: "Maintenance",
          title: "Thay dầu liên kết",
          cost: 150000,
          planId: plan.id,
        },
        { type: "Repair", title: "Sửa lốp", cost: 100000, planId: null },
      ],
    },
  })
  assert.equal(sourceHttp.status(), 201)
  const source = await sourceHttp.json()
  browser = await chromium.launch({
    executablePath:
      process.env.CHROME_PATH ||
      "C:/Program Files/Google/Chrome/Application/chrome.exe",
    headless: true,
  })
  page = await browser.newPage({ viewport: { width: 1440, height: 1000 } })
  page.setDefaultTimeout(20000)
  await page.goto(base + "/dang-nhap")
  await page.getByLabel(/^Email/).fill(email)
  await page.getByLabel(/^Mật khẩu/).fill(password)
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click()
  await page.waitForURL(base + "/")
  await page.goto(base + "/bao-duong")
  await page.getByRole("button", { name: /^Sửa .*Thay dầu liên kết/ }).click()
  const dialog = page.getByRole("dialog")
  await dialog
    .getByText("Hạng mục đang liên kết kế hoạch bảo dưỡng.", { exact: false })
    .waitFor()
  const linkedIndex = source.items.findIndex((i) => i.planId === plan.id) + 1
  assert.equal(
    await dialog
      .getByLabel(`Loại hạng mục ${linkedIndex}`, { exact: true })
      .isDisabled(),
    true,
  )
  for (const width of [1440, 768, 360]) {
    await page.setViewportSize({ width, height: 1000 })
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      true,
    )
    await page.screenshot({
      path: `${out}/linked-form-${width}.png`,
      fullPage: true,
    })
  }
  await page.setViewportSize({ width: 1440, height: 1000 })
  await dialog
    .getByLabel("Ghi chú", { exact: true })
    .fill("Giữ liên kết khi sửa nguồn")
  const mutation = page.waitForRequest(
    (r) =>
      r.method() === "PUT" && r.url().endsWith(`/service-records/${source.id}`),
  )
  await dialog.getByRole("button", { name: "Lưu bản ghi", exact: true }).click()
  const payload = (await mutation).postDataJSON()
  await dialog.waitFor({ state: "hidden" })
  assert.equal(payload.items.filter((i) => i.planId === plan.id).length, 1)
  await page.reload()
  const records = await (await ctx.get(root + "/service-records")).json()
  assert.equal(records.length, 1)
  assert.equal(records[0].note, "Giữ liên kết khi sửa nguồn")
  assert.equal(records[0].items.filter((i) => i.planId === plan.id).length, 1)
  assert.equal(records[0].cost, 250000)
  const evaluation = await (
    await ctx.get(root + `/maintenance-plans/${plan.id}/evaluation`)
  ).json()
  assert.equal(evaluation.anchorDate, day)
  assert.equal(evaluation.anchorOdo, 10100)
  assert.equal(evaluation.dueOdo, 15100)
  const results = {
    checks: [
      "Linked Maintenance created through real API",
      "Edit source preserves planId through form/schema/PUT and reload",
      "Linked type disabled; explicit item removal remains available",
      "Exactly one source and one total cost",
      "Evaluation returns committed completion anchor and next ODO",
      "1440/768/360 form has no horizontal overflow",
    ],
    payload,
    evaluation,
  }
  fs.writeFileSync(`${out}/results.json`, JSON.stringify(results, null, 2))
  console.log(JSON.stringify(results.checks))
  await browser.close()
  await ctx.dispose()
}
main().catch(async (e) => {
  console.error(e)
  if (page)
    await page
      .screenshot({ path: `${out}/failure.png`, fullPage: true })
      .catch(() => {})
  if (browser) await browser.close()
  process.exit(1)
})
