// Cycle 5: public booking lands in agenda, membership freeze/renew
import { chromium } from 'playwright-core'
import fs from 'node:fs'
const BASE = process.env.BASE_URL || 'http://127.0.0.1:5301'
const OUT = '/tmp/shots5'
fs.mkdirSync(OUT, { recursive: true })
const R = []
const step = async (n, fn) => { try { const v = await fn(); R.push({ step: n, ok: v?.ok !== false, info: v }); console.log(v?.ok === false ? 'FAIL' : 'PASS', n, JSON.stringify(v).slice(0, 220)) } catch (e) { R.push({ step: n, ok: false, err: String(e).slice(0, 200) }); console.log('FAIL', n, String(e).slice(0, 150)) } }
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--disable-dev-shm-usage'] })
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'ar-EG' })
const page = await ctx.newPage(); page.setDefaultTimeout(15000)
const errs = []; page.on('pageerror', e => errs.push(String(e).slice(0, 140)))
async function switchBiz(re) {
  await page.locator('header button').filter({ hasText: /البركة|الملوك|باور|مانجو|النخيل|كينج/ }).first().click()
  await page.waitForTimeout(400)
  await page.locator('div.absolute.z-40 button').filter({ hasText: re }).first().click()
  await page.waitForTimeout(1300)
}
try {
  await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' }); await page.waitForSelector('text=Mina King POS'); await page.waitForTimeout(700)
  await page.fill('input[autocomplete="username"]', 'minafoodics@gmail.com'); await page.fill('input[autocomplete="current-password"]', '123456')
  await page.click('button[type="submit"]'); await page.waitForTimeout(2500)

  const tmr = new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10)
  await step('public booking saved to salon agenda', async () => {
    await page.goto(BASE + '/book/salon-king', { waitUntil: 'domcontentloaded' }); await page.waitForTimeout(1700)
    await page.locator('input[type=date]').first().fill(tmr); await page.waitForTimeout(600)
    await page.locator('button').filter({ hasText: 'قص شعر' }).first().click(); await page.waitForTimeout(800)
    const staff = page.locator('select').nth(1)
    const opts = await staff.locator('option').evaluateAll(o => o.map(x => x.value).filter(Boolean))
    await staff.selectOption(opts[1] || opts[0]); await page.waitForTimeout(1000)
    const slot = await page.locator('button').evaluateAll(b => b.map(x => x.innerText.trim()).find(t => /^\d{1,2}:\d{2}$/.test(t)))
    await page.locator('button').filter({ hasText: new RegExp('^' + slot + '$') }).first().click(); await page.waitForTimeout(400)
    const ins = page.locator('input.input:not([type=date])')
    await ins.nth(0).fill('حجز أونلاين ٥'); await ins.nth(1).fill('01555500001')
    await page.locator('button:has-text("تأكيد الحجز")').last().click(); await page.waitForTimeout(1600)
    const ok = /تم الحجز/.test(await page.locator('body').innerText())
    await page.screenshot({ path: OUT + '/booking-done.png' })
    // check agenda
    await page.goto(BASE + '/appointments', { waitUntil: 'domcontentloaded' }); await page.waitForTimeout(1700)
    await switchBiz(/الملوك/)
    await page.locator('input[type=date]').first().fill(tmr); await page.waitForTimeout(1300)
    const ag = await page.locator('body').innerText()
    await page.screenshot({ path: OUT + '/agenda-salon.png' })
    return { ok: ok && /حجز أونلاين ٥/.test(ag), confirmed: ok, inAgenda: /حجز أونلاين ٥/.test(ag), slot }
  })

  await step('membership freeze blocks check-in', async () => {
    await switchBiz(/باور/)
    await page.goto(BASE + '/memberships', { waitUntil: 'domcontentloaded' }); await page.waitForTimeout(1500)
    const row = page.locator('table tbody tr').filter({ hasText: 'عمرو خالد' }).first()
    await row.locator('button:has-text("تجميد")').click(); await page.waitForTimeout(900)
    const frozen = await row.innerText()
    await row.locator('button:has-text("حضور")').click(); await page.waitForTimeout(900)
    const t = await page.locator('body').innerText()
    await page.screenshot({ path: OUT + '/frozen.png' })
    return { ok: /موقوف/.test(frozen) && /موقوفة/.test(t), frozenRow: frozen.replace(/\s+/g, ' ').slice(0, 80), msg: (t.match(/العضوية موقوفة/) || [''])[0] }
  })

  await step('renew extends end date', async () => {
    const row = page.locator('table tbody tr').filter({ hasText: 'عمرو خالد' }).first()
    await row.locator('button:has-text("تفعيل")').click(); await page.waitForTimeout(700)
    const before = (await row.innerText()).match(/\d{1,2} \S+ \d{4}/g)
    await row.locator('button:has-text("تجديد")').click(); await page.waitForTimeout(900)
    const after = (await row.innerText()).match(/\d{1,2} \S+ \d{4}/g)
    await page.screenshot({ path: OUT + '/renew.png' })
    return { ok: !!before && !!after && before[1] !== after[1], before: before?.[1], after: after?.[1] }
  })
} catch (e) { R.push({ step: 'fatal', ok: false, err: String(e).slice(0, 200) }); console.log('FATAL', String(e).slice(0, 180)) }
finally { fs.writeFileSync(OUT + '/report.json', JSON.stringify({ results: R, pageErrors: errs }, null, 2)); await browser.close() }
