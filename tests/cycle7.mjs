// Cycle 7: purchase order, coupon creation, mobile RTL layout
import { chromium } from 'playwright-core'
import fs from 'node:fs'
const BASE = process.env.BASE_URL || 'http://127.0.0.1:5301'
const OUT = '/tmp/shots7'; fs.mkdirSync(OUT, { recursive: true })
const R = []
const step = async (n, fn) => { try { const v = await fn(); R.push({ step: n, ok: v?.ok !== false, info: v }); console.log(v?.ok === false ? 'FAIL' : 'PASS', n, JSON.stringify(v).slice(0, 220)) } catch (e) { R.push({ step: n, ok: false, err: String(e).slice(0, 200) }); console.log('FAIL', n, String(e).slice(0, 150)) } }
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--disable-dev-shm-usage'] })
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'ar-EG' })
const page = await ctx.newPage(); page.setDefaultTimeout(14000)
page.on('dialog', d => d.accept())
const errs = []; page.on('pageerror', e => errs.push(String(e).slice(0, 140)))
try {
  await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' }); await page.waitForSelector('text=Mina King POS'); await page.waitForTimeout(700)
  await page.fill('input[autocomplete="username"]', 'minafoodics@gmail.com'); await page.fill('input[autocomplete="current-password"]', '123456')
  await page.click('button[type="submit"]'); await page.waitForTimeout(2500)

  await step('purchase order created', async () => {
    await page.goto(BASE + '/inventory', { waitUntil: 'domcontentloaded' }); await page.waitForTimeout(1600)
    const before = await page.locator('body').innerText()
    await page.locator('button.btn-gold').first().click(); await page.waitForTimeout(800)
    await page.locator('button:has-text("إضافة صنف")').first().click().catch(() => {})
    await page.waitForTimeout(600)
    const sel = page.locator('.fixed select').first()
    const opts = await sel.locator('option').evaluateAll(o => o.map(x => x.value).filter(Boolean))
    if (!opts.length) return { ok: false, err: 'no product options' }
    await sel.selectOption(opts[0]); await page.waitForTimeout(400)
    const qty = page.locator('.fixed input[type=number]').first()
    await qty.fill('5')
    await page.locator('.fixed button:has-text("إنشاء")').last().click().catch(async () => { await page.locator('.fixed .btn-gold').last().click() })
    await page.waitForTimeout(1500)
    const after = await page.locator('body').innerText()
    await page.screenshot({ path: OUT + '/po.png' })
    return { ok: /أمر شراء|PO-|تم إنشاء/.test(after) && after.length > before.length - 200, snippet: (after.match(/أمر شراء[^\n]*/) || [''])[0] }
  })

  await step('coupon created', async () => {
    await page.goto(BASE + '/marketing', { waitUntil: 'domcontentloaded' }); await page.waitForTimeout(1500)
    const tabs = page.locator('.seg-btn')
    for (let i = 0; i < await tabs.count(); i++) {
      if (/كوبون|خصم/.test(await tabs.nth(i).innerText())) { await tabs.nth(i).click(); break }
    }
    await page.waitForTimeout(800)
    const addBtn = page.locator('button.btn-gold').first()
    await addBtn.click(); await page.waitForTimeout(700)
    const inputs = page.locator('.fixed input.input')
    await inputs.nth(0).fill('TEST25')
    const nums = page.locator('.fixed input[type=number]')
    if (await nums.count()) await nums.nth(0).fill('25')
    await page.locator('.fixed .btn-gold').last().click()
    await page.waitForTimeout(1200)
    const t = await page.locator('body').innerText()
    await page.screenshot({ path: OUT + '/coupon.png' })
    return { ok: /TEST25/.test(t) }
  })

  await step('mobile layout: no horizontal overflow', async () => {
    const m = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'ar-EG', isMobile: true, hasTouch: true })
    const mp = await m.newPage(); mp.setDefaultTimeout(14000)
    await mp.goto(BASE + '/', { waitUntil: 'domcontentloaded' }); await mp.waitForTimeout(1200)
    await mp.fill('input[autocomplete="username"]', 'minafoodics@gmail.com'); await mp.fill('input[autocomplete="current-password"]', '123456')
    await mp.click('button[type="submit"]'); await mp.waitForTimeout(2800)
    const res = {}
    for (const path of ['/dashboard', '/pos', '/memberships', '/reports']) {
      await mp.goto(BASE + path, { waitUntil: 'domcontentloaded' }); await mp.waitForTimeout(1500)
      const over = await mp.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
      res[path] = over
      await mp.screenshot({ path: OUT + '/m' + path.replace(/\//g, '_') + '.png', fullPage: false })
    }
    await m.close()
    const worst = Math.max(...Object.values(res))
    return { ok: worst <= 2, overflow: res }
  })
} catch (e) { R.push({ step: 'fatal', ok: false, err: String(e).slice(0, 200) }); console.log('FATAL', String(e).slice(0, 180)) }
finally { fs.writeFileSync(OUT + '/report.json', JSON.stringify({ results: R, pageErrors: errs }, null, 2)); await browser.close() }
