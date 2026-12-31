// Cycle 4: business isolation, void, role permissions, public booking -> appointments
import { chromium } from 'playwright-core'
import fs from 'node:fs'

const BASE = process.env.BASE_URL || 'http://127.0.0.1:5301'
const OUT = '/tmp/shots4'
fs.mkdirSync(OUT, { recursive: true })
const R = []
const step = async (name, fn) => {
  try { const v = await fn(); R.push({ step: name, ok: v?.ok !== false, info: v }); console.log(v?.ok === false ? 'FAIL' : 'PASS', name, JSON.stringify(v).slice(0, 240)) }
  catch (e) { R.push({ step: name, ok: false, err: String(e).slice(0, 250) }); console.log('FAIL', name, String(e).slice(0, 160)) }
}
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--disable-dev-shm-usage'] })
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'ar-EG' })
const page = await ctx.newPage()
page.setDefaultTimeout(15000)
const errs = []
page.on('pageerror', e => errs.push(String(e).slice(0, 150)))

async function login(email) {
  await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' })
  await page.evaluate(() => localStorage.clear())
  await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('text=Mina King POS')
  await page.waitForTimeout(700)
  await page.fill('input[autocomplete="username"]', email)
  await page.fill('input[autocomplete="current-password"]', '123456')
  await page.click('button[type="submit"]')
  await page.waitForTimeout(2500)
}
async function switchBiz(re) {
  await page.locator('header button').filter({ hasText: /البركة|الملوك|باور|مانجو|النخيل|كينج/ }).first().click()
  await page.waitForTimeout(400)
  await page.locator('div.absolute.z-40 button').filter({ hasText: re }).first().click()
  await page.waitForTimeout(1200)
}

try {
  await login('minafoodics@gmail.com')

  await step('isolation: products differ per business', async () => {
    await page.goto(BASE + '/products', { waitUntil: 'domcontentloaded' })
    await page.waitForTimeout(1200)
    const a = await page.locator('table tbody tr').count()
    const aText = await page.locator('body').innerText()
    await switchBiz(/مانجو/)
    await page.waitForTimeout(1200)
    const b = await page.locator('table tbody tr').count()
    const bText = await page.locator('body').innerText()
    await page.screenshot({ path: OUT + '/iso.png' })
    const overlap = /شاورما فراخ/.test(bText)
    return { ok: a > 0 && b > 0 && !overlap, barakaRows: a, juiceRows: b, barakaItemsLeak: overlap }
  })

  await step('isolation: play business seeded', async () => {
    await switchBiz(/كينج/)
    await page.goto(BASE + '/sessions', { waitUntil: 'domcontentloaded' })
    await page.waitForTimeout(1300)
    const t = await page.locator('body').innerText()
    return { ok: /PS5|بلياردو/.test(t), devicesShown: (t.match(/PS5|بلياردو/g) || []).length }
  })

  await step('void invoice', async () => {
    await switchBiz(/البركة/)
    await page.goto(BASE + '/orders', { waitUntil: 'domcontentloaded' })
    await page.waitForTimeout(1300)
    const btn = page.locator('button[title="إلغاء"]').first()
    if (!(await btn.count())) return { ok: false, err: 'no void button' }
    await btn.click()
    await page.waitForTimeout(1200)
    const t = await page.locator('body').innerText()
    await page.screenshot({ path: OUT + '/void.png' })
    return { ok: /ملغاة|تم إلغاء/.test(t), toast: (t.match(/تم إلغاء[^\n]*/) || [''])[0] }
  })

  await step('public booking creates appointment', async () => {
    await page.goto(BASE + '/book/salon-king', { waitUntil: 'domcontentloaded' })
    await page.waitForTimeout(1500)
    const tmr = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10)
    const dateInput = page.locator('input[type=date]').first()
    if (await dateInput.count()) { await dateInput.fill(tmr); await page.waitForTimeout(600) }
    await page.locator('button').filter({ hasText: 'قص شعر' }).first().click()
    await page.waitForTimeout(900)
    const staffSel = page.locator('select').nth(1)
    if (await staffSel.count()) {
      const o = await staffSel.locator('option').evaluateAll(x => x.map(y => y.value).filter(Boolean))
      if (o.length) { await staffSel.selectOption(o[0]); await page.waitForTimeout(900) }
    }
    const slot = page.locator('button').filter({ hasText: /^\d{1,2}:\d{2}$/ }).first()
    if (!(await slot.count())) return { ok: false, err: 'no public slots' }
    await slot.click()
    await page.waitForTimeout(400)
    const nameInput = page.locator('input.input').nth(0)
    await nameInput.fill('حجز أونلاين تست')
    const phoneInput = page.locator('input.input').nth(1)
    await phoneInput.fill('01555500000')
    await page.locator('button:has-text("تأكيد")').last().click()
    await page.waitForTimeout(1500)
    const t = await page.locator('body').innerText()
    await page.screenshot({ path: OUT + '/public-booking.png' })
    const confirmed = /تم|تأكيد|حجزك/.test(t)
    // verify it lands in the salon agenda (same browser profile = same local DB)
    await page.goto(BASE + '/appointments', { waitUntil: 'domcontentloaded' })
    await page.waitForTimeout(1600)
    if (!page.url().includes('dashboard')) await login('minafoodics@gmail.com')
    await switchBiz(/الملوك/)
    await page.waitForTimeout(1200)
    const dateBox = page.locator('input[type=date]').first()
    await dateBox.fill(tmr)
    await page.waitForTimeout(1200)
    const agenda = await page.locator('body').innerText()
    await page.screenshot({ path: OUT + '/agenda-after-public.png' })
    return { ok: confirmed && /حجز أونلاين تست/.test(agenda), confirmed, inAgenda: /حجز أونلاين تست/.test(agenda) }
  })

  await step('role: cashier restricted', async () => {
    await page.evaluate(() => localStorage.clear())
    await login('cashier@minakingpos.app')
    await page.goto(BASE + '/settings', { waitUntil: 'domcontentloaded' })
    await page.waitForTimeout(1400)
    const settingsText = await page.locator('body').innerText()
    await page.goto(BASE + '/reports', { waitUntil: 'domcontentloaded' })
    await page.waitForTimeout(1400)
    const reportsText = await page.locator('body').innerText()
    await page.screenshot({ path: OUT + '/cashier-reports.png' })
    const denied = /مش مسموح بالدخول/.test(settingsText) && /مش مسموح بالدخول/.test(reportsText)
    const bizSwitcher = await page.locator('header button').filter({ hasText: /البركة/ }).count()
    return { ok: denied, denied, cashierSeesOnlyBaraka: bizSwitcher > 0, settingsLen: settingsText.length, reportsLen: reportsText.length }
  })
} catch (e) {
  R.push({ step: 'fatal', ok: false, err: String(e).slice(0, 250) })
  console.log('FATAL', String(e).slice(0, 200))
} finally {
  fs.writeFileSync(OUT + '/report.json', JSON.stringify({ results: R, pageErrors: errs }, null, 2))
  await browser.close()
}
