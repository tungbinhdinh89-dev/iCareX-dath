// UI-only acceptance with intercepted API fixtures: never writes to the live database.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright")
const assert = require("node:assert/strict")
const fs = require("node:fs")
const out = ".tmp/number-previews-74"
fs.mkdirSync(out, { recursive: true })
const carId = "17400000-0000-4000-8000-000000000001"
const car = {
  id: carId,
  name: "Xe xem trước",
  plate: "74A-12345",
  vehicleType: "Car",
  vehicleTypeName: "Ô tô",
  vehicleBrandId: "brand",
  vehicleBrandName: "Toyota",
  vehicleModelId: "model",
  vehicleModelName: "Vios",
  odometer: 10000,
  currentOdo: 10000,
  odometerUnit: "Kilometres",
  fuelType: "Gasoline",
  version: 0,
  isArchived: false,
}
let browser, page, payload
async function main() {
  browser = await chromium.launch({
    executablePath:
      process.env.CHROME_PATH ||
      "C:/Program Files/Google/Chrome/Application/chrome.exe",
    headless: true,
  })
  page = await browser.newPage({ viewport: { width: 1440, height: 1000 } })
  page.setDefaultTimeout(15000)
  await page.route("**/api/**", async (route) => {
    const req = route.request(),
      path = new URL(req.url()).pathname
    let data = []
    if (req.method() !== "GET") {
      assert.equal(req.method(), "POST")
      assert.ok(path.endsWith("/fuel-records"))
      payload = req.postDataJSON()
      return route.fulfill({
        status: 400,
        json: { title: "Lỗi validation kiểm thử", status: 400 },
      })
    }
    if (path.endsWith("/auth/me"))
      data = {
        id: "preview-user",
        name: "Preview",
        email: "preview@example.test",
        phone: "",
        accountStatus: "Active",
        emailVerified: true,
      }
    else if (path.endsWith("/auth/csrf")) data = { token: "preview-csrf" }
    else if (path.endsWith("/me/permissions"))
      data = {
        userId: "preview-user",
        globalRoles: [],
        vehicles: [
          {
            vehicleId: carId,
            role: "Owner",
            permissions: [
              "vehicle.read",
              "vehicle.update",
              "fuel.read",
              "fuel.create",
              "maintenance.read",
              "maintenance.create",
              "odometer.create",
              "maintenance_plan.read",
              "maintenance_plan.create",
            ].map((code) => ({ code, scope: "all" })),
          },
        ],
      }
    else if (path.endsWith("/vehicles")) data = { vehicles: [car] }
    else if (path === `/api/v1/vehicles/${carId}`) data = car
    else if (path.endsWith("/vehicle-catalog/types"))
      data = [{ id: "Car", name: "Ô tô" }]
    else if (path.endsWith("/brands"))
      data = [
        { id: "brand", vehicleType: "Car", name: "Toyota", isActive: true },
      ]
    else if (path.endsWith("/models"))
      data = [{ id: "model", vehicleBrandId: "brand", name: "Vios" }]
    return route.fulfill({ json: data })
  })
  const dialog = page.getByRole("dialog")
  const preview = async (label, value, text) => {
    const input = dialog.getByLabel(label, { exact: true })
    await input.fill(value)
    await input
      .locator("xpath=../..")
      .getByText(text, { exact: true })
      .waitFor()
    assert.equal(await input.inputValue(), value)
  }
  await page.goto("http://localhost:8443/nhien-lieu")
  await page
    .getByRole("button", { name: "Thêm nhiên liệu", exact: true })
    .click()
  await preview("Chi phí (VNĐ)", "50000", "50.000 đ")
  await preview("ODO (km)", "50000", "50.000 KM")
  await preview("Chi phí (VNĐ)", "0", "0 đ")
  await dialog.getByLabel("Chi phí (VNĐ)", { exact: true }).fill("")
  assert.equal(await dialog.getByText("NaN đ", { exact: true }).count(), 0)
  await preview("Chi phí (VNĐ)", "50000", "50.000 đ")
  for (const width of [1440, 768, 360]) {
    await page.setViewportSize({ width, height: 1000 })
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    )
    await page.screenshot({ path: `${out}/fuel-${width}.png`, fullPage: true })
  }
  await dialog.getByLabel("Lượng nhiên liệu (lít)", { exact: true }).fill("10")
  await dialog.getByRole("button", { name: "Lưu bản ghi", exact: true }).click()
  await dialog.getByRole("alert").waitFor()
  assert.equal(payload.cost, 50000)
  assert.equal(payload.odo, 50000)
  await dialog.getByRole("button", { name: "Hủy", exact: true }).click()
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.goto("http://localhost:8443/bao-duong")
  await page.getByRole("button", { name: "Thêm dịch vụ", exact: true }).click()
  await preview("Chi phí 1 (VNĐ)", "50000", "50.000 đ")
  await dialog.getByRole("button", { name: "Hủy", exact: true }).click()
  await page.goto("http://localhost:8443/ke-hoach")
  await page.getByRole("button", { name: "Tạo kế hoạch", exact: true }).click()
  await preview("ODO mốc (km)", "50000", "50.000 KM")
  await preview("Chu kỳ (km)", "50000", "50.000 KM")
  await preview("Ngưỡng nhắc (km)", "1000", "1.000 KM")
  await dialog.getByRole("button", { name: "Hủy", exact: true }).click()
  await page.goto(`http://localhost:8443/xe/${carId}`)
  await page
    .getByRole("button", { name: "Sửa thông tin xe", exact: true })
    .click()
  await preview("Giá mua (VNĐ)", "500000000", "500.000.000 đ")
  await preview("Giá bán (VNĐ)", "400000000", "400.000.000 đ")
  await preview("ODO ban đầu *", "50000", "50.000 KM")
  await dialog.getByLabel("Đơn vị ODO *", { exact: true }).click()
  await page.getByRole("option", { name: "Dặm (mi)", exact: true }).click()
  await dialog.getByText("50.000 mi", { exact: true }).waitFor()
  await page.screenshot({ path: `${out}/vehicle-miles.png`, fullPage: true })
  await dialog.getByRole("button", { name: "Hủy", exact: true }).click()
  car.odometerUnit = "Miles"
  await page.goto(`http://localhost:8443/xe/${carId}`)
  await page.getByRole("button", { name: "Cập nhật ODO", exact: true }).first().click()
  await preview("Số ODO *", "50000", "50.000 mi")
  await page.screenshot({ path: `${out}/manual-odo.png`, fullPage: true })
  const results = {
    mode: "UI fixtures; no live API writes",
    checks: [
      "Live typing fuel/service money and ODO",
      "Empty/zero values",
      "Validation stays visible",
      "API payload cost/odo remain numbers",
      "Plan baseline/cycle/threshold previews",
      "Vehicle purchase/sale/ODO and unit switch",
      "1440/768/360 layouts",
    ],
    capturedPayload: { cost: payload.cost, odo: payload.odo },
  }
  fs.writeFileSync(`${out}/results.json`, JSON.stringify(results, null, 2))
  console.log(JSON.stringify(results))
  await browser.close()
}
main().catch(async (error) => {
  console.error(error)
  if (page)
    await page
      .screenshot({ path: `${out}/failure.png`, fullPage: true })
      .catch(() => {})
  if (browser) await browser.close()
  process.exit(1)
})
