// Cycle 3: shift open/close, membership daily quota block, offline queue drain
import { chromium } from 'playwright-core'
import fs from 'node:fs'

const BASE = process.env.BASE_URL || 'http://127.0.0.1:5301'
const OUT = '/tmp/shots3'
fs.mkdirSync(OUT, { recursive: true })
const R = []
const step = async (name, fn) => {
  try { const v = await fn(); R.push({ step: name, ok: v?.ok !== false, info: v }); console.log(v?.ok === false ? 'FAIL' : 'PASS', name, JSON.stringify(v).slice(0, 220)) }
  catch (e) { R.push({ step: name, ok: false, err: String(e).slice(0, 250) }); console.log('FAIL', name, String(e).slice(0, 160)) }
}

const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--disable-dev-shm-usage'] })
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'ar-EG' })
const page = await ctx.newPage()
page.setDefaultTimeout(15000)
const errs = []
page.on('pageerror', e => errs.push(String(e).slice(0, 150)))

async function switchBiz(re) {
  await page.locator('header button').filter({ hasText: /البركة|الملوك|باور|مانجو|النخيل|كينج/ }).first().click()
  await page.waitForTimeout(400)
  await page.locator('div.absolute.z-40 button').filter({ hasText: re }).first().click()
  await page.waitForTimeout(1200)
}

try {
  await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('text=Mina King POS')
  await page.waitForTimeout(800)
  await page.fill('input[autocomplete="username"]', 'minafoodics@gmail.com')
  await page.fill('input[autocomplete="current-password"]', '123456')
  await page.click('button[type="submit"]')
  await page.waitForTimeout(2500)

  await page.goto(BASE + '/pos', { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(1500)

  await step('shift: open', async () => {
    const noShift = await page.locator('text=مفيش وردية مفتوحة').count()
    await page.locator('button:has-text("فتح وردية")').first().click()
    await page.waitForTimeout(600)
    await page.locator('.fixed input.input').first().fill('500')
    await page.locator('.fixed button:has-text("فتح")').last().click()
    await page.waitForTimeout(900)
    const body = await page.locator('body').innerText()
    await page.screenshot({ path: OUT + '/shift-open.png' })
    return { ok: noShift > 0 && /وردية مفتوحة/.test(body), noShift }
  })

  await step('sale inside shift', async () => {
    await page.locator('button:has-text("شاورما فراخ")').first().click()
    await page.waitForTimeout(500)
    if (await page.locator('text=إضافة للسلة').count()) { await page.click('text=إضافة للسلة'); await page.waitForTimeout(400) }
    await page.locator('button:has-text("الدفع")').last().click()
    await page.waitForTimeout(600)
    await page.locator('button:has-text("نقدي")').first().click()
    await page.waitForTimeout(300)
    await page.locator('button:has-text("تأكيد الدفع")').click()
    await page.waitForTimeout(1400)
    await page.keyboard.press('Escape')
    await page.waitForTimeout(600)
    const body = await page.locator('body').innerText()
    const m = body.match(/المتوقع في الدرج:\s*([\d.,]+)/)
    await page.screenshot({ path: OUT + '/shift-sale.png' })
    return { ok: !!m && Number(m[1].replace(/,/g, '')) > 500, expected: m?.[1] }
  })

  await step('shift: close (matched drawer)', async () => {
    const body = await page.locator('body').innerText()
    const m = body.match(/المتوقع في الدرج:\s*([\d.,]+)/)
    const expected = m ? m[1].replace(/,/g, '') : '0'
    await page.locator('button:has-text("تقفيل الوردية")').first().click()
    await page.waitForTimeout(600)
    await page.locator('.fixed input.input').first().fill(expected)
    await page.locator('.fixed button:has-text("تأكيد التقفيل")').click()
    await page.waitForTimeout(1000)
    const after = await page.locator('body').innerText()
    await page.screenshot({ path: OUT + '/shift-close.png' })
    return { ok: /الصندوق مطابق/.test(after) && /مفيش وردية مفتوحة/.test(after), expected }
  })

  await step('membership quota blocks 2nd check-in', async () => {
    await switchBiz(/باور/)
    await page.goto(BASE + '/memberships', { waitUntil: 'domcontentloaded' })
    await page.waitForTimeout(1400)
    const row = page.locator('table tbody tr').filter({ hasText: 'شريف عادل' }).first()
    await row.locator('button:has-text("حضور")').click()
    await page.waitForTimeout(800)
    await row.locator('button:has-text("حضور")').click()
    await page.waitForTimeout(800)
    const body = await page.locator('body').innerText()
    await page.screenshot({ path: OUT + '/quota.png' })
    const quotaMsg = (body.match(/استهلك حصة اليوم[^\n]*/) || [''])[0]
    return { ok: !!quotaMsg, quotaMsg, rowAfter: (await row.innerText()).replace(/\s+/g, ' ').slice(0, 90) }
  })

  await step('offline sale queued then synced', async () => {
    await switchBiz(/البركة/)
    await page.goto(BASE + '/pos', { waitUntil: 'domcontentloaded' })
    await page.waitForTimeout(1400)
    await ctx.setOffline(true)
    await page.waitForTimeout(800)
    await page.locator('button:has-text("شاورما فراخ")').first().click()
    await page.waitForTimeout(500)
    if (await page.locator('text=إضافة للسلة').count()) { await page.click('text=إضافة للسلة'); await page.waitForTimeout(400) }
    await page.locator('button:has-text("الدفع")').last().click()
    await page.waitForTimeout(600)
    await page.locator('button:has-text("نقدي")').first().click()
    await page.waitForTimeout(300)
    await page.locator('button:has-text("تأكيد الدفع")').click()
    await page.waitForTimeout(1500)
    await page.keyboard.press('Escape')
    await page.waitForTimeout(500)
    const off = await page.locator('body').innerText()
    const queued = /في الانتظار/.test(off)
    await page.screenshot({ path: OUT + '/offline.png' })
    await ctx.setOffline(false)
    await page.waitForTimeout(4000)
    const on = await page.locator('body').innerText()
    await page.screenshot({ path: OUT + '/online.png' })
    return { ok: queued && !/في الانتظار/.test(on), queued, clearedAfterOnline: !/في الانتظار/.test(on) }
  })
} catch (e) {
  R.push({ step: 'fatal', ok: false, err: String(e).slice(0, 250) })
  console.log('FATAL', String(e).slice(0, 200))
} finally {
  fs.writeFileSync(OUT + '/report.json', JSON.stringify({ results: R, pageErrors: errs }, null, 2))
  await browser.close()
}
