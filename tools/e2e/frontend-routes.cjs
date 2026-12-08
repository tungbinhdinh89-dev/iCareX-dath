// Read-only route smoke test against the explicitly seeded local demo database.
// Requires Playwright and Chrome; no vehicle/record mutations or email sends.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright')
const assert = require('node:assert/strict')
const base = process.env.ICAREX_UI_URL || 'http://localhost:8443'
const vehicle = 'd3e10000-0000-4000-8000-000000000001'
const protectedRoutes = ['/', '/vehicles', `/vehicles/${vehicle}`, `/vehicles/${vehicle}/members`,
  '/fuel', '/maintenance', '/maintenance-plans', '/reminders', '/history', '/reports',
  '/profile', '/profile/change-password', '/sharing', '/settings', '/help']

async function main() {
  const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || 'chrome', headless: true })
  const errors = []
  let checks = 0
  let context
  try {
    context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })
    const page = await context.newPage()
    page.on('pageerror', (error) => errors.push(error.message))
    page.on('request', (request) => {
      if (request.url().includes('route-smoke-token')) errors.push('Secret fragment leaked into a network URL')
    })
    for (const route of ['/login', '/register', '/forgot-password', '/reset-password', '/verify-email', '/invitations/test-id']) {
      await page.goto(base + route)
      await page.locator('main').waitFor()
      assert.equal(new URL(page.url()).pathname, route)
      assert.equal(await page.getByText('Không tìm thấy trang', { exact: true }).count(), 0)
      checks++
    }
    console.log('PASS: 6 public routes')
    for (const route of protectedRoutes) {
      await page.goto(base + route)
      await page.waitForURL(base + '/login')
      await page.getByRole('button', { name: 'Đăng nhập', exact: true }).waitFor()
      checks++
    }
    console.log(`PASS: ${protectedRoutes.length} guest session redirects`)
    // Preserve legacy email fragments until the destination consumes them in memory.
    await page.goto(base + '/dat-lai-mat-khau#email=demo%40example.test&token=route-smoke-token')
    await page.waitForURL((url) => url.pathname === '/reset-password' && !url.hash)
    checks++
    // A legacy protected bookmark must restore the English resource path after login.
    await page.goto(base + `/xe/${vehicle}/thanh-vien`)
    await page.waitForURL(base + '/login')
    await page.getByLabel(/^Email/).fill('owner@demo.icarex.test')
    await page.getByLabel(/^Mật khẩu/).fill('DemoIcarex@2026')
    await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click()
    await page.waitForURL(base + `/vehicles/${vehicle}/members`)
    checks++
    console.log('PASS: legacy email fragment and post-login bookmark return')
    for (const route of protectedRoutes) {
      await page.goto(base + route)
      await page.locator('main h1').first().waitFor()
      assert.equal(new URL(page.url()).pathname, route)
      assert.equal(await page.getByText('Không tìm thấy trang', { exact: true }).count(), 0)
      if (route === '/maintenance-plans') {
        assert.equal(await page.locator('.app-shell > .sidebar [aria-current="page"]').getAttribute('aria-label'), 'Kế hoạch bảo dưỡng')
        checks++
      }
      checks++
    }
    console.log(`PASS: ${protectedRoutes.length} authenticated routes`)
    await page.goto(base + '/profile')
    await page.getByRole('button', { name: 'Xe của tôi', exact: true }).click()
    await page.waitForURL(base + '/vehicles')
    await page.waitForFunction(() => document.title === 'Xe của tôi | iCareX')
    checks++
    console.log('PASS: desktop menu navigation')
    await page.setViewportSize({ width: 360, height: 800 })
    await page.getByRole('button', { name: 'Mở điều hướng', exact: true }).click()
    await page.locator('.mobile-drawer').getByRole('button', { name: 'Tổng quan', exact: true }).click()
    await page.waitForURL(base + '/')
    checks++
    assert.deepEqual(errors, [])
    console.log(`PASS: ${checks} browser route checks; no JavaScript errors or token URL leaks.`)
  } catch (error) {
    const page = context?.pages()[0]
    if (page) await page.screenshot({ path: '.tmp-route-browser/failure.png' })
    throw error
  } finally {
    try {
      // Revoke only this test's session, including when a route assertion fails.
      if (context) {
        const csrf = await context.request.get(base + '/api/v1/auth/csrf')
        const { token } = await csrf.json()
        await context.request.post(base + '/api/v1/auth/logout', { headers: { 'X-CSRF-TOKEN': token } })
      }
    } finally { await browser.close() }
  }
}
main().catch((error) => { console.error(error); process.exitCode = 1 })
