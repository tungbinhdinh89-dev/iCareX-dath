// Dedicated icarex-avatar-db only. API5176/UI8476; never run against the live DB.
const { chromium, request } = require(
  process.env.PLAYWRIGHT_MODULE || "playwright",
)
const { execFileSync } = require("node:child_process")
const fs = require("node:fs"),
  assert = require("node:assert/strict")
const base = "http://127.0.0.1:8476",
  out = ".tmp/avatar-76"
fs.mkdirSync(out, { recursive: true })
let browser, page
async function main() {
  const api = await request.newContext({ baseURL: "http://127.0.0.1:5176" })
  const token = (await (await api.get("/api/v1/auth/csrf")).json()).token
  const accounts = []
  for (const name of ["Avatar A", "Avatar B"]) {
    const email = `avatar-${crypto.randomUUID()}@example.test`,
      password = "AvatarBrowser@123"
    const r = await api.post("/api/v1/auth/register", {
      headers: { "X-CSRF-TOKEN": token },
      data: { name, email, password, phone: "" },
    })
    assert.equal(r.status(), 201)
    const actor = await r.json()
    execFileSync("docker", [
      "exec",
      "-i",
      "icarex-avatar-db",
      "psql",
      "-U",
      "postgres",
      "-d",
      "postgres",
      "-v",
      "ON_ERROR_STOP=1",
      "-c",
      `UPDATE "AspNetUsers" SET "EmailConfirmed"=true WHERE "Id"='${actor.id}'`,
    ])
    accounts.push({ email, password })
  }
  browser = await chromium.launch({
    executablePath:
      process.env.CHROME_PATH ||
      "C:/Program Files/Google/Chrome/Application/chrome.exe",
    headless: true,
  })
  page = await browser.newPage({ viewport: { width: 1440, height: 1000 } })
  page.setDefaultTimeout(20000)
  const png = async (color) =>
    Buffer.from(
      await page.evaluate((color) => {
        const c = document.createElement("canvas")
        c.width = 80
        c.height = 40
        const ctx = c.getContext("2d")
        ctx.fillStyle = color
        ctx.fillRect(0, 0, 80, 40)
        return c.toDataURL("image/png").split(",")[1]
      }, color),
      "base64",
    )
  const green = await png("#2F6B4A"),
    blue = await png("#3268BF")
  const choose = (data) =>
    page
      .locator("input[type=file]")
      .setInputFiles({
        name: "avatar.png",
        mimeType: "image/png",
        buffer: data,
      })
  async function login(account) {
    await page.goto(base + "/dang-nhap")
    await page.getByLabel(/^Email/).fill(account.email)
    await page.getByLabel(/^Mật khẩu/).fill(account.password)
    await page.getByRole("button", { name: "Đăng nhập", exact: true }).click()
    await page.waitForURL((url) => url.pathname !== "/dang-nhap")
    await page.goto(base + "/ho-so")
    await page
      .getByRole("heading", { name: "Hồ sơ cá nhân", exact: true })
      .waitFor()
  }
  async function logout() {
    await page.getByRole("button", { name: /Tài khoản/ }).click()
    await page.getByRole("menuitem", { name: "Đăng xuất", exact: true }).click()
    await page.waitForURL(base + "/dang-nhap")
  }
  const profileImage = page.getByAltText("Ảnh đại diện của bạn"),
    topbar = page.locator(".topbar-avatar img")
  await login(accounts[0])
  await choose(green)
  await page.getByText("Ảnh xem trước chưa được lưu.").waitFor()
  await page
    .getByRole("button", { name: "Lưu ảnh đại diện", exact: true })
    .click()
  await page.getByText("Đã cập nhật ảnh đại diện.", { exact: true }).waitFor()
  await topbar.waitFor()
  let firstUrl = await topbar.getAttribute("src")
  assert.ok(firstUrl.includes("/api/v1/auth/me/avatar?v="))
  await page.reload()
  await profileImage.waitFor()
  await page.waitForFunction(
    () =>
      document.querySelector('img[alt="Ảnh đại diện của bạn"]')
        ?.naturalWidth === 512,
  )
  for (const width of [1440, 768, 360]) {
    await page.setViewportSize({ width, height: 1000 })
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    )
    await page.screenshot({
      path: `${out}/profile-${width}.png`,
      fullPage: true,
    })
  }
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.getByLabel("Họ và tên *", { exact: true }).fill("Avatar A Updated")
  await page.getByRole("button", { name: "Lưu thông tin", exact: true }).click()
  await page.getByText("Đã cập nhật hồ sơ cá nhân.", { exact: true }).waitFor()
  assert.equal(await topbar.getAttribute("src"), firstUrl)
  await logout()
  await login(accounts[1])
  assert.equal(await topbar.count(), 0)
  assert.equal(await profileImage.count(), 0)
  await logout()
  await login(accounts[0])
  await topbar.waitFor()
  assert.equal(await topbar.getAttribute("src"), firstUrl)
  await page
    .locator("input[type=file]")
    .setInputFiles({
      name: "bad.svg",
      mimeType: "image/svg+xml",
      buffer: Buffer.from("<svg/>"),
    })
  await page.getByRole("alert").filter({ hasText: "Chọn ảnh JPEG" }).waitFor()
  assert.equal(await topbar.getAttribute("src"), firstUrl)
  await choose(Buffer.from("not an actual png"))
  await page
    .getByRole("button", { name: "Lưu ảnh đại diện", exact: true })
    .click()
  await page
    .getByRole("alert")
    .filter({ hasText: "File không phải ảnh" })
    .waitFor()
  assert.equal(await topbar.getAttribute("src"), firstUrl)
  await choose(blue)
  let fail = true
  await page.route("**/api/v1/auth/me/avatar", async (route) => {
    if (route.request().method() === "POST" && fail) {
      fail = false
      return route.abort("failed")
    }
    return route.continue()
  })
  await page
    .getByRole("button", { name: "Lưu ảnh đại diện", exact: true })
    .click()
  await page
    .getByRole("alert")
    .filter({ hasText: "Không thể kết nối" })
    .waitFor()
  assert.equal(await topbar.getAttribute("src"), firstUrl)
  await page.screenshot({ path: `${out}/retry.png`, fullPage: true })
  await page
    .getByRole("button", { name: "Lưu ảnh đại diện", exact: true })
    .click()
  await page.getByText("Đã cập nhật ảnh đại diện.", { exact: true }).waitFor()
  assert.notEqual(await topbar.getAttribute("src"), firstUrl)
  await page
    .getByRole("button", { name: "Xóa ảnh đại diện", exact: true })
    .click()
  await page.getByText("Đã xóa ảnh đại diện.", { exact: true }).waitFor()
  await page.reload()
  await page
    .getByRole("heading", { name: "Hồ sơ cá nhân", exact: true })
    .waitFor()
  assert.equal(await topbar.count(), 0)
  const result = {
    checks: [
      "Upload and profile/topbar sync through real API",
      "Reload/login persistence",
      "Account switch removes previous avatar",
      "Profile text update preserves avatar",
      "Client SVG and server corrupt image rejected, old avatar intact",
      "Network failure preserves selection and retry succeeds",
      "Replace and delete persist",
      "1440/768/360 layouts without horizontal overflow",
    ],
  }
  fs.writeFileSync(`${out}/results.json`, JSON.stringify(result, null, 2))
  console.log(JSON.stringify(result))
  await browser.close()
  await api.dispose()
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
