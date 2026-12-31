// Cycle 6: QR menu order -> POS held, reports CSV export
import { chromium } from 'playwright-core'
import fs from 'node:fs'
const BASE = process.env.BASE_URL || 'http://127.0.0.1:5301'
const OUT = '/tmp/shots6'; fs.mkdirSync(OUT, { recursive: true })
const R = []
const step = async (n, fn) => { try { const v = await fn(); R.push({ step: n, ok: v?.ok !== false, info: v }); console.log(v?.ok === false ? 'FAIL' : 'PASS', n, JSON.stringify(v).slice(0, 220)) } catch (e) { R.push({ step: n, ok: false, err: String(e).slice(0, 200) }); console.log('FAIL', n, String(e).slice(0, 150)) } }
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--disable-dev-shm-usage'] })
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'ar-EG', acceptDownloads: true })
const page = await ctx.newPage(); page.setDefaultTimeout(15000)
page.on('dialog', async d => { await d.accept() })
const errs = []; page.on('pageerror', e => errs.push(String(e).slice(0, 140)))
try {
  await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' }); await page.waitForSelector('text=Mina King POS'); await page.waitForTimeout(700)
  await page.fill('input[autocomplete="username"]', 'minafoodics@gmail.com'); await page.fill('input[autocomplete="current-password"]', '123456')
  await page.click('button[type="submit"]'); await page.waitForTimeout(2500)

  await step('QR order reaches POS held list', async () => {
    await page.goto(BASE + '/menu/elbaraka', { waitUntil: 'domcontentloaded' }); await page.waitForTimeout(1600)
    await page.locator('button').filter({ hasText: 'شاورما فراخ' }).first().click(); await page.waitForTimeout(700)
    await page.locator('button').filter({ hasText: /^إضافة —/ }).last().click(); await page.waitForTimeout(900)
    // open the cart sheet from the header cart button
    if (!(await page.locator('button:has-text("إرسال للكاشير")').count())) {
      await page.locator('header button.relative').first().click()
      await page.waitForTimeout(800)
    }
    await page.locator('button:has-text("إرسال للكاشير")').first().click()
    await page.waitForTimeout(1500)
    await page.screenshot({ path: OUT + '/qr-sent.png' })
    await page.goto(BASE + '/pos', { waitUntil: 'domcontentloaded' }); await page.waitForTimeout(1600)
    const posText = await page.locator('body').innerText()
    const held = (posText.match(/المعلّقة\s*(\d+)/) || [])[1]
    await page.screenshot({ path: OUT + '/pos-held.png' })
    return { ok: Number(held || 0) > 0, heldBadge: held }
  })

  await step('reports CSV downloads', async () => {
    await page.goto(BASE + '/reports', { waitUntil: 'domcontentloaded' }); await page.waitForTimeout(1500)
    const [dl] = await Promise.all([
      page.waitForEvent('download', { timeout: 8000 }).catch(() => null),
      page.locator('button:has-text("CSV")').first().click()
    ])
    const name = dl ? dl.suggestedFilename() : ''
    if (dl) { const p = '/tmp/' + name; await dl.saveAs(p); }
    return { ok: !!dl && /\.csv$/.test(name), file: name, size: dl ? fs.statSync('/tmp/' + name).size : 0 }
  })
} catch (e) { R.push({ step: 'fatal', ok: false, err: String(e).slice(0, 200) }); console.log('FATAL', String(e).slice(0, 180)) }
finally { fs.writeFileSync(OUT + '/report.json', JSON.stringify({ results: R, pageErrors: errs }, null, 2)); await browser.close() }
