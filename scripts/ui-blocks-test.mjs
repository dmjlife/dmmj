/**
 * Verifies the text-block / headline feature in a real browser against a
 * running app (local or deployed). Runs signed-out, so it only touches the
 * local seed workspace.
 *
 *   node scripts/ui-blocks-test.mjs [baseUrl]
 *
 * Checks: /text conversion, paragraph rendering (no bullet glyph),
 * Enter-inherits-type, /h1 + palette size switch (H1→H2), /bullet back,
 * and the mobile toolbar's block toggle.
 */
import { chromium } from 'playwright'

const BASE = process.argv[2] ?? 'http://localhost:3000'

const browser = await chromium.launch()
const page = await browser.newPage()
page.setDefaultTimeout(15_000)
page.on('pageerror', (e) => console.log(`[pageerror] ${e.message}`))
page.on('response', (r) => {
  if (r.status() >= 400) console.log(`[response ${r.status()}] ${r.request().method()} ${r.url()}`)
})
const step = (s) => console.log(`— ${s}`)

const results = []
function check(name, ok, detail = '') {
  results.push(ok)
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`)
}

const EDITABLE = 'div[role="textbox"]'
const DONE = 'button[aria-label="Toggle done"]'
const PARA = 'div[role="textbox"].leading-\\[26px\\]'
const H1 = 'div[role="textbox"].text-\\[24px\\]'
const H2 = 'div[role="textbox"].text-\\[20px\\]'

try {
  await page.goto(`${BASE}/`, { waitUntil: 'domcontentloaded', timeout: 90_000 })
  await page.locator(EDITABLE).first().waitFor({ timeout: 60_000 })
  await page.waitForTimeout(1500)

  const done0 = await page.locator(DONE).count()
  console.log(`• seed workspace loaded (${done0} bullets)`)

  // ---- /text converts a bullet to a paragraph -----------------------------
  step('open /text slash menu on a seed bullet')
  const target = page.locator(EDITABLE, { hasText: 'Each page is an outline' }).first()
  await target.click()
  await page.keyboard.press('Control+a')
  await page.keyboard.press('Delete')
  await page.keyboard.type('/text')
  await page.waitForTimeout(300)
  step('pick Text — paragraph')
  await page.locator('button:has-text("Text — paragraph")').first().click()
  await page.waitForTimeout(500)
  const done1 = await page.locator(DONE).count()
  check('/text converts bullet → paragraph', done1 === done0 - 1, `done-buttons ${done0} → ${done1}`)
  check('paragraph renders without bullet glyph', (await page.locator(PARA).count()) === 1)

  // ---- Enter inside a paragraph creates another paragraph ------------------
  step('type into the paragraph, Enter, type into the new one')
  await page.locator(PARA).first().click()
  await page.keyboard.type('Para one')
  await page.keyboard.press('Enter')
  await page.waitForTimeout(300)
  await page.keyboard.type('Para two')
  await page.waitForTimeout(300)
  check(
    'Enter in a paragraph inherits the block type',
    (await page.locator(PARA).count()) === 2,
    `paragraphs: ${await page.locator(PARA).count()}`,
  )

  // ---- /h1 creates a large headline ---------------------------------------
  step('open /h1 slash menu on another bullet')
  const headlineTarget = page.locator(EDITABLE, { hasText: 'Make folders to group pages' }).first()
  await headlineTarget.click()
  await page.keyboard.press('Control+a')
  await page.keyboard.press('Delete')
  await page.keyboard.type('/h1')
  await page.waitForTimeout(300)
  await page.locator('button:has-text("H1 — large heading")').first().click()
  await page.waitForTimeout(500)
  check('/h1 creates a large headline', (await page.locator(H1).count()) === 1)
  await page.locator(H1).first().click()
  await page.keyboard.type('Big title')

  // ---- palette popover switches the headline size -------------------------
  step('open the style popover on the headline')
  const headlineRow = page.locator('div.group').filter({ has: page.locator(H1) }).first()
  await headlineRow.locator('button[aria-label="Style"]').click()
  await page.waitForTimeout(300)
  const popover = page.locator('div.fixed.w-64')
  check('style popover has a Block section', (await popover.locator('p:has-text("Block")').count()) === 1)
  check(
    'current block (H1) is highlighted',
    (await popover.locator('button:has-text("H1")').first().evaluate((el) => el.className.includes('font-semibold'))),
  )
  await popover.locator('button:has-text("H2")').first().click()
  await page.waitForTimeout(500)
  check('popover H1 → H2 resizes the headline', (await page.locator(H2).count()) === 1 && (await page.locator(H1).count()) === 0)

  // ---- /bullet converts back ------------------------------------------------
  step('convert the headline back with /bullet')
  await page.locator(H2).first().click()
  await page.keyboard.press('Control+a')
  await page.keyboard.press('Delete')
  await page.keyboard.type('/bullet')
  await page.waitForTimeout(300)
  await page.locator('button:has-text("Bullet — list item")').first().click()
  await page.waitForTimeout(500)
  const done2 = await page.locator(DONE).count()
  check('/bullet converts back to a list item', done2 === done0 - 1 && (await page.locator(H2).count()) === 0, `done-buttons ${done2} (seed ${done0} minus the paragraph)`)

  // ---- "- " at the start of a text line creates a bullet --------------------
  step('hyphen: Enter from a paragraph, then "- item" in the empty line')
  const parasA = await page.locator(PARA).count()
  const doneA = await page.locator(DONE).count()
  await page.locator(PARA).nth(parasA - 1).click() // last paragraph
  await page.keyboard.press('End')
  await page.keyboard.press('Enter') // fresh (empty) paragraph, inherits type
  await page.waitForTimeout(300)
  await page.keyboard.type('- item')
  await page.waitForTimeout(500)
  check(
    'typing "- item" in an empty text line makes a bullet',
    (await page.locator(DONE).count()) === doneA + 1 &&
      (await page.locator(PARA).count()) === parasA &&
      (await page.locator('div[role="textbox"]', { hasText: 'item' }).count()) >= 1,
    `bullets ${doneA} → ${await page.locator(DONE).count()}, paragraphs ${parasA}`,
  )

  step('hyphen: "- " at the start of an existing paragraph')
  const parasB = await page.locator(PARA).count()
  const doneB = await page.locator(DONE).count()
  await page.locator(PARA).first().click()
  await page.keyboard.press('Home')
  await page.keyboard.type('- ')
  await page.waitForTimeout(500)
  check(
    'typing "- " at the start of a paragraph makes it a bullet',
    (await page.locator(PARA).count()) === parasB - 1 &&
      (await page.locator(DONE).count()) === doneB + 1,
    `paragraphs ${parasB} → ${await page.locator(PARA).count()}`,
  )

  // ---- mobile toolbar block toggle ----------------------------------------
  step('mobile viewport: toolbar block toggle')
  await page.setViewportSize({ width: 375, height: 667 })
  await page.waitForTimeout(400)
  await page.locator(PARA).first().click()
  await page.waitForTimeout(400)
  const toggle = page.locator('button[aria-label="To bullet"]')
  check('mobile toolbar shows the To-bullet toggle on a paragraph', (await toggle.count()) === 1)
  const parasBefore = await page.locator(PARA).count()
  await toggle.first().click()
  await page.waitForTimeout(500)
  check(
    'mobile toggle converts the paragraph to a bullet',
    (await page.locator(PARA).count()) === parasBefore - 1 && (await page.locator('button[aria-label="To text"]').count()) >= 1,
    `paragraphs ${parasBefore} → ${await page.locator(PARA).count()}`,
  )
} catch (err) {
  console.error('\n✗ ui test crashed:', err.message)
  process.exitCode = 1
} finally {
  await browser.close()
}

console.log('')
const failed = results.filter((r) => !r).length
console.log(`—— ${results.length - failed}/${results.length} checks passed ——`)
if (failed) process.exitCode = 1
// Hard exit: keeps lingering browser/server handles from hanging the run.
setTimeout(() => process.exit(process.exitCode ?? 0), 200).unref()