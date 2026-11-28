/**
 * Reproduces the browser login flow against a running app and captures every
 * console message / page error with stack traces. Never hardcodes credentials:
 * pass them as env vars, e.g.
 *   TEST_EMAIL=... TEST_PASSWORD=... node scripts/browser-login-test.mjs http://localhost:3000
 */
import { chromium } from 'playwright'

const BASE = process.argv[2] ?? 'https://dmmj.vercel.app'
const EMAIL = process.env.TEST_EMAIL
const PASSWORD = process.env.TEST_PASSWORD
if (!EMAIL || !PASSWORD) {
  console.error('Set TEST_EMAIL and TEST_PASSWORD (env vars) — no credentials are stored in this file.')
  process.exit(1)
}

const browser = await chromium.launch()
const page = await browser.newPage()
page.on('console', (m) => {
  const text = m.text()
  if (!text.includes('Download the React DevTools')) console.log(`[console:${m.type()}] ${text.slice(0, 500)}`)
})
page.on('pageerror', (e) => {
  console.log(`[pageerror] ${e.message}`)
  console.log((e.stack ?? '').split('\n').slice(0, 8).join('\n'))
})
page.on('requestfailed', (r) => console.log(`[requestfailed] ${r.method()} ${r.url()} → ${r.failure()?.errorText}`))
page.on('response', (r) => {
  if (r.status() >= 400) console.log(`[response ${r.status()}] ${r.request().method()} ${r.url()}`)
})

console.log('→ goto', `${BASE}/auth/sign-in`)
await page.goto(`${BASE}/auth/sign-in`, { waitUntil: 'domcontentloaded', timeout: 90_000 })
await page.waitForSelector('form input[name=email]', { timeout: 90_000 })
await page.waitForTimeout(2000)

await page.fill('input[name=email]', EMAIL)
await page.fill('input[name=password]', PASSWORD)
console.log('→ submit sign-in')
await page.click('button[type=submit]')
await page.waitForTimeout(10_000)

console.log('URL after submit:', page.url())
const err = await page.textContent('main p.text-red-600, p.text-xs.text-red-600').catch(() => null)
if (err) console.log('visible form error:', err)
console.log('page title:', await page.title())

// Branding: the word "Neon" must not appear anywhere in the rendered DOM
// (on either the form or the editor).
const html = await page.content()
console.log('"Neon" visible in DOM:', /Neon/.test(html) ? 'YES ✗' : 'no ✓')

// If we landed on the editor, check the sync chip state (it settles after
// the workspace load + realtime subscription), then open the popover.
await page.waitForTimeout(4000)
const chip = await page.textContent('header button:has-text("synced"), header button:has-text("syncing"), header button:has-text("sign in")').catch(() => null)
console.log('sync chip:', chip ? chip.trim().replace(/\s+/g, ' ') : '(not found)')
if (page.url().endsWith('/')) {
  await page.click('header button:has-text("synced"), header button:has-text("syncing")').catch(() => {})
  await page.waitForTimeout(600)
  const panelText = await page.textContent('div.fixed.w-80').catch(() => null)
  console.log('popover:', panelText ? panelText.trim().replace(/\s+/g, ' ').slice(0, 240) : '(not found)')
  console.log('popover mentions "Neon":', panelText ? /Neon/.test(panelText) : 'n/a')
}
console.log('final URL:', page.url())
console.log('final URL:', page.url())

await browser.close()