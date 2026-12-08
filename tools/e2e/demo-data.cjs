// Read-only smoke test for the local seeded demo; does not accept invitations or mutate records.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const base = process.env.ICAREX_UI_URL || 'http://localhost:8443'
const vehicleId = 'd3e10000-0000-4000-8000-000000000001'

async function main() {
  const links = JSON.parse(fs.readFileSync('.tmp-demo-invitation-links.json', 'utf8'))
  const invitation = links.find((link) => link.Email === 'owner@demo.icarex.test')
  assert.ok(invitation, 'Seed the local demo before running this check')
  const browser = await chromium.launch({ channel: 'chrome', headless: true })
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })
  const errors = []
  try {
    const page = await context.newPage()
    page.on('pageerror', (error) => errors.push(error.message))
    await page.goto(base + '/login')
    await page.getByLabel(/^Email/).fill('owner@demo.icarex.test')
    await page.getByLabel(/^Mật khẩu/).fill('DemoIcarex@2026')
    await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click()
    await page.waitForURL(base + '/')
    for (const [suffix, count] of [['fuel-records', 3], ['service-records', 2], ['maintenance-plans', 4]]) {
      const response = await context.request.get(`${base}/api/v1/vehicles/${vehicleId}/${suffix}`)
      assert.equal(response.status(), 200)
      assert.equal((await response.json()).length, count)
      console.log(`PASS API ${suffix}: ${count} rows on DEMO-00001`)
    }
    for (const [route, selector] of [['/fuel', '.activity-table tbody tr'], ['/maintenance', '.activity-table tbody tr'],
      ['/maintenance-plans', '.plan-card'], ['/reminders', '.plan-card'], ['/sharing', '.member-row']]) {
      await page.goto(base + route)
      await page.locator(selector).first().waitFor()
      const count = await page.locator(selector).count()
      assert.ok(count > 0)
      if (route === '/sharing') assert.equal(count, 6)
      console.log(`PASS UI ${route}: ${count} visible rows/cards`)
    }
    // Preview keeps the link usable without performing Accept/Reject.
    const linkUrl = new URL(invitation.Url)
    await page.goto(base + linkUrl.pathname + linkUrl.hash)
    await page.waitForURL((url) => url.pathname === linkUrl.pathname && !url.hash)
    await page.getByRole('button', { name: /Chấp nhận/ }).waitFor()
    assert.deepEqual(errors, [])
    console.log('PASS: invitation preview and 5 seeded UI pages, no JavaScript errors; no records or invitation states changed.')
  } finally {
    try {
      const csrf = await (await context.request.get(base + '/api/v1/auth/csrf')).json()
      await context.request.post(base + '/api/v1/auth/logout', { headers: { 'X-CSRF-TOKEN': csrf.token } })
    } finally { await browser.close() }
  }
}
main().catch(() => { console.error('Demo-data browser check failed; inspect local app state. Invitation URLs/tokens are intentionally omitted.'); process.exitCode = 1 })
