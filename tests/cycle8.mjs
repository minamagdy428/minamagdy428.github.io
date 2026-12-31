// Cycle 8: public menu + booking on a phone viewport
import { chromium } from 'playwright-core'
import fs from 'node:fs'
const BASE = process.env.BASE_URL || 'http://127.0.0.1:5301'
const OUT = '/tmp/shots8'; fs.mkdirSync(OUT, { recursive: true })
const R = []
const step = async (n, fn) => { try { const v = await fn(); R.push({ step: n, ok: v?.ok !== false, info: v }); console.log(v?.ok === false ? 'FAIL' : 'PASS', n, JSON.stringify(v).slice(0, 200)) } catch (e) { R.push({ step: n, ok: false, err: String(e).slice(0, 180) }); console.log('FAIL', n, String(e).slice(0, 140)) } }
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--disable-dev-shm-usage'] })
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'ar-EG' })
const page = await ctx.newPage(); page.setDefaultTimeout(14000)
page.on('dialog', d => d.accept())
const errs = []; page.on('pageerror', e => errs.push(String(e).slice(0, 140)))
try {
  await step('mobile menu: renders, no overflow, cart works', async () => {
    await page.goto(BASE + '/menu/elbaraka', { waitUntil: 'domcontentloaded' }); await page.waitForTimeout(1600)
    const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    await page.locator('button').filter({ hasText: 'شاورما فراخ' }).first().click(); await page.waitForTimeout(700)
    await page.locator('button').filter({ hasText: /^إضافة —/ }).last().click(); await page.waitForTimeout(800)
    if (!(await page.locator('button:has-text("إرسال للكاشير")').count())) { await page.locator('header button.relative').first().click(); await page.waitForTimeout(700) }
    const hasSend = await page.locator('button:has-text("إرسال للكاشير")').count()
    await page.screenshot({ path: OUT + '/m-menu.png', fullPage: false })
    return { ok: over <= 2 && hasSend > 0, overflow: over, hasSend }
  })
  await step('mobile booking: renders + slots list', async () => {
    await page.goto(BASE + '/book/salon-king', { waitUntil: 'domcontentloaded' }); await page.waitForTimeout(1700)
    const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    const tmr = new Date(Date.now() + 4 * 86400000).toISOString().slice(0, 10)
    await page.locator('input[type=date]').first().fill(tmr); await page.waitForTimeout(600)
    await page.locator('button').filter({ hasText: 'قص شعر' }).first().click(); await page.waitForTimeout(700)
    const staff = page.locator('select').nth(1)
    const opts = await staff.locator('option').evaluateAll(o => o.map(x => x.value).filter(Boolean))
    await staff.selectOption(opts[0]); await page.waitForTimeout(1000)
    const slots = await page.locator('button').evaluateAll(b => b.map(x => x.innerText.trim()).filter(t => /^\d{1,2}:\d{2}$/.test(t)).length)
    await page.screenshot({ path: OUT + '/m-book.png', fullPage: false })
    return { ok: over <= 2 && slots > 0, overflow: over, slots }
  })
} catch (e) { R.push({ step: 'fatal', ok: false, err: String(e).slice(0, 180) }); console.log('FATAL', String(e).slice(0, 140)) }
finally { fs.writeFileSync(OUT + '/report.json', JSON.stringify({ results: R, pageErrors: errs }, null, 2)); await browser.close() }
