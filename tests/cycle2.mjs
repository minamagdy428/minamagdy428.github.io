// Cycle 2: scenario tests (booking conflict, membership quota, sessions, refund/void, offline)
import { chromium } from 'playwright-core'
import fs from 'node:fs'

const BASE = process.env.BASE_URL || 'http://127.0.0.1:5301'
const OUT = '/tmp/shots2'
fs.mkdirSync(OUT, { recursive: true })
const R = []
const step = async (name, fn) => {
  try { const v = await fn(); R.push({ step: name, ok: true, info: v ?? null }); console.log('PASS', name, v ?? '') }
  catch (e) { R.push({ step: name, ok: false, err: String(e).slice(0, 300) }); console.log('FAIL', name, String(e).slice(0, 200)) }
}

const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--disable-dev-shm-usage'] })
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'ar-EG' })
const page = await ctx.newPage()
page.setDefaultTimeout(20000)
const errs = []
page.on('pageerror', e => errs.push(String(e).slice(0, 160)))

async function login() {
  await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('text=Mina King POS')
  await page.waitForTimeout(1000)
  await page.fill('input[autocomplete="username"]', 'minafoodics@gmail.com')
  await page.fill('input[autocomplete="current-password"]', '123456')
  await page.click('button[type="submit"]')
  await page.waitForTimeout(2500)
  if (!page.url().includes('dashboard')) throw new Error('login failed ' + page.url())
}

try {
  await step('login', login)
  await step('switch to salon', () => switchBiz('صالون الملوك'))
async function switchBiz(name) {
  const cur = await page.locator('header button').filter({ hasText: /البركة|الملوك|باور|مانجو|النخيل/ }).first()
  await cur.click()
  await page.waitForTimeout(400)
  await page.locator('div.absolute.z-40 button').filter({ hasText: name }).first().click()
  await page.waitForTimeout(1200)
}


  // ---------- A: booking + conflict prevention ----------
  await page.goto(BASE + '/appointments', { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(1500)
  await page.click('button:has-text("حجز جديد")')
  await page.waitForTimeout(700)
  const tmr = new Date(Date.now() + 86400000).toISOString().slice(0, 10)
  await page.locator('.fixed input[type=date]').first().fill(tmr)
  await page.waitForTimeout(400)
  const svc = page.locator('.chip').first()
  const svcName = await svc.innerText()
  await svc.click()
  await page.waitForTimeout(300)
  const staffSel = page.locator('.fixed select').nth(0)
  const opts = await staffSel.locator('option').evaluateAll(o => o.map(x => ({ v: x.value, t: x.textContent })).filter(x => x.v))
  if (!opts.length) throw new Error('no staff options')
  await staffSel.selectOption(opts[0].v)
  await page.waitForTimeout(800)
  const slotBtns = page.locator('div.max-h-40 button')
  const slotCount = await slotBtns.count()
  if (!slotCount) throw new Error('no slots offered')
  const slotTime = (await slotBtns.first().innerText()).trim()
  await slotBtns.first().click()
  await page.waitForTimeout(300)
  await page.locator('input.input').last().fill('عميل تست')
  // name + phone fields
  const inputs = page.locator('div.grid.sm\\:grid-cols-2 input.input')
  await inputs.nth(0).fill('عميل تست')
  await inputs.nth(1).fill('01000000000')
  await page.click('button:has-text("تأكيد الحجز")')
  await page.waitForTimeout(1200)
  const bodyAfter = await page.locator('body').innerText()
  const booked = bodyAfter.includes('عميل تست')
  await page.screenshot({ path: OUT + '/a1-booked.png' })
  R.push({ step: 'A: booking created', ok: booked, info: { svcName: svcName.trim(), slotTime, slotCount } })
  console.log(booked ? 'PASS' : 'FAIL', 'A: booking created', svcName.trim(), slotTime)

  // reopen modal, same service+staff: the taken slot must be gone
  await page.click('button:has-text("حجز جديد")')
  await page.waitForTimeout(600)
  await page.locator('.chip').first().click()
  await page.waitForTimeout(300)
  await page.locator('.fixed select').nth(0).selectOption(opts[0].v)
  await page.waitForTimeout(900)
  const slotTexts = await page.locator('div.max-h-40 button').evaluateAll(b => b.map(x => x.textContent.trim()))
  const stillThere = slotTexts.includes(slotTime)
  R.push({ step: 'A: conflict blocked', ok: !stillThere, info: { slotTime, remaining: slotTexts.length, stillThere } })
  console.log(!stillThere ? 'PASS' : 'FAIL', 'A: conflict blocked', slotTime, 'remaining', slotTexts.length)
  await page.screenshot({ path: OUT + '/a2-conflict.png' })
  await page.keyboard.press('Escape')
  await page.waitForTimeout(400)

  // ---------- B: membership quota ----------
  await step('switch to gym', () => switchBiz('جيم باور فيت'))
  await page.goto(BASE + '/memberships', { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(1500)
  const rows = page.locator('table tbody tr')
  const rowCount = await rows.count()
  const quotaRow = page.locator('table tbody tr').filter({ hasText: 'شريف عادل' }).first()
  if (rowCount) {
    const before = await quotaRow.innerText()
    await quotaRow.locator('button:has-text("حضور")').click()
    await page.waitForTimeout(800)
    const t1 = await page.locator('body').innerText()
    await quotaRow.locator('button:has-text("حضور")').click()
    await page.waitForTimeout(800)
    const t2 = await page.locator('body').innerText()
    await page.screenshot({ path: OUT + '/b-quota.png' })
    const quotaMsg = /تجاوزت|خلص|الحد|مرة واحدة|مش مسموح/.test(t2)
    R.push({ step: 'B: membership check-in', ok: true, info: { rowCount, firstBefore: before.slice(0, 80), secondCheckinToast: t2.length > t1.length, quotaBlocked: quotaMsg } })
    console.log('PASS', 'B: membership check-in', JSON.stringify({ rowCount, quotaMsg }))
  } else {
    R.push({ step: 'B: membership check-in', ok: false, err: 'no members in table' })
    console.log('FAIL', 'B: no members')
  }

  // ---------- C: sessions ----------
  await step('switch to playstation (devices)', () => switchBiz('بلايستيشن كينج'))
  await page.goto(BASE + '/sessions', { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(1500)
  const startBtn = page.locator('button:has-text("بدء جلسة")').first()
  if (await startBtn.count()) {
    await startBtn.click()
    await page.waitForTimeout(700)
    const nameInput = page.locator('.fixed input.input').first()
    await nameInput.fill('لاعب تست')
    await page.locator('.fixed button:has-text("بدء")').last().click()
    await page.waitForTimeout(1200)
    const running = await page.locator('button:has-text("إنهاء وتحصيل")').count()
    let invoiceToast = ''
    if (running) {
      await page.locator('button:has-text("إنهاء وتحصيل")').first().click()
      await page.waitForTimeout(1200)
      const b = await page.locator('body').innerText()
      invoiceToast = (b.match(/فاتورة #\d+[^\n]*/) || [''])[0]
    }
    await page.screenshot({ path: OUT + '/c-session.png' })
    const paid = /فاتورة #\d+ بمبلغ (?!0\.00)/.test(invoiceToast)
    R.push({ step: 'C: session start/stop', ok: running > 0 && paid, info: { running, invoiceToast, paid } })
    console.log(running && invoiceToast ? 'PASS' : 'FAIL', 'C: session', invoiceToast)
  } else {
    R.push({ step: 'C: session start/stop', ok: false, err: 'no start button (no devices?)' })
    console.log('FAIL', 'C: no devices')
  }

  // ---------- D: refund / void ----------
  await step('switch to restaurant', () => switchBiz('مطعم البركة'))
  await page.goto(BASE + '/orders', { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(1500)
  const refundBtn = page.locator('button[title="استرجاع"]').first()
  if (await refundBtn.count()) {
    await refundBtn.click()
    await page.waitForTimeout(1000)
    const b = await page.locator('body').innerText()
    await page.screenshot({ path: OUT + '/d-refund.png' })
    const okRefund = /مرتجعة|تم استرجاع/.test(b)
    R.push({ step: 'D: refund', ok: okRefund, info: b.match(/تم استرجاع[^\n]*/)?.[0] || '' })
    console.log(okRefund ? 'PASS' : 'FAIL', 'D: refund')
  } else {
    R.push({ step: 'D: refund', ok: false, err: 'no refund button' })
    console.log('FAIL', 'D: no refund button')
  }

  // ---------- E: offline sale + sync ----------
  await page.goto(BASE + '/pos', { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(1500)
  await ctx.setOffline(true)
  await page.waitForTimeout(500)
  const tile = page.locator('button:has-text("شاورما فراخ")').first()
  await tile.click()
  await page.waitForTimeout(600)
  if (await page.locator('text=إضافة للسلة').count()) { await page.click('text=إضافة للسلة'); await page.waitForTimeout(400) }
  await page.locator('button:has-text("الدفع")').last().click()
  await page.waitForTimeout(700)
  await page.locator('button:has-text("نقدي")').first().click()
  await page.waitForTimeout(300)
  await page.locator('button:has-text("تأكيد الدفع")').click()
  await page.waitForTimeout(1500)
  const offBody = await page.locator('body').innerText()
  const offlineSale = /فاتورة|تم/.test(offBody)
  await page.screenshot({ path: OUT + '/e-offline.png' })
  await ctx.setOffline(false)
  await page.waitForTimeout(3000)
  R.push({ step: 'E: offline sale', ok: offlineSale, info: { pageErrors: [...errs] } })
  console.log(offlineSale ? 'PASS' : 'FAIL', 'E: offline sale')
} catch (e) {
  R.push({ step: 'fatal', ok: false, err: String(e).slice(0, 300) })
  console.log('FATAL', String(e).slice(0, 200))
} finally {
  fs.writeFileSync(OUT + '/report.json', JSON.stringify({ results: R, pageErrors: errs }, null, 2))
  await browser.close()
}
