// Cycle 1: route coverage + console/page error capture for Mina King POS
import { chromium } from 'playwright-core'
import fs from 'node:fs'

const BASE = process.env.BASE_URL || 'http://127.0.0.1:5200'
const OUT = process.env.SHOTS || '/tmp/shots1'
fs.mkdirSync(OUT, { recursive: true })

const report = { routes: [], publics: [], errors: [] }

const browser = await chromium.launch({
  executablePath: '/usr/bin/google-chrome',
  args: ['--no-sandbox', '--disable-dev-shm-usage']
})
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'ar-EG' })
const page = await ctx.newPage()
const errs = []
page.setDefaultTimeout(60000)
page.on('pageerror', (e) => errs.push('PAGEERROR ' + String(e).slice(0, 200)))
page.on('console', (m) => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text().slice(0, 200)) })

const routes = [
  '/dashboard', '/pos', '/orders', '/tables', '/appointments', '/memberships', '/sessions',
  '/products', '/inventory', '/customers', '/marketing', '/reports', '/staff', '/settings', '/qr'
]

try {
  await page.goto(BASE + '/', { waitUntil: 'domcontentloaded', timeout: 60000 })
  await page.waitForSelector('text=Mina King POS', { timeout: 30000 })
  await page.waitForTimeout(1200)
  await page.fill('input[autocomplete="username"]', 'minafoodics@gmail.com')
  await page.fill('input[autocomplete="current-password"]', '123456')
  await page.click('button[type="submit"]')
  await page.waitForTimeout(4000)
  if (!page.url().includes('/dashboard')) throw new Error('login failed: ' + page.url())

  for (const r of routes) {
    errs.length = 0
    await page.goto(BASE + r, { waitUntil: 'domcontentloaded' })
    await page.waitForTimeout(1400)
    const h1 = await page.locator('h1').first().innerText().catch(() => '(no h1)')
    const appErr = await page.locator('text=Application error').count()
    const bodyLen = (await page.locator('body').innerText()).length
    await page.screenshot({ path: `${OUT}${r.replace(/\//g, '_')}.png` })
    report.routes.push({ route: r, h1: h1.trim(), appErr, bodyLen, errors: [...errs] })
    if (appErr || errs.length) report.errors.push({ route: r, appErr, errors: [...errs] })
    console.log((appErr || errs.length ? 'FAIL ' : 'PASS ') + r + ' :: ' + h1.trim())
  }

  for (const [name, url] of [['menu', '/menu/elbaraka'], ['book', '/book/salon-king'], ['menu2', '/menu/nakheel-market']]) {
    errs.length = 0
    await page.goto(BASE + url, { waitUntil: 'domcontentloaded' })
    await page.waitForTimeout(1600)
    const txt = await page.locator('body').innerText()
    const appErr = await page.locator('text=Application error').count()
    await page.screenshot({ path: `${OUT}/public_${name}.png`, fullPage: true })
    report.publics.push({ name, url, len: txt.length, appErr, errors: [...errs], sample: txt.slice(0, 300) })
    console.log((appErr || errs.length ? 'FAIL ' : 'PASS ') + url)
  }
} catch (e) {
  report.fatal = String(e)
  console.log('FATAL', String(e).slice(0, 300))
} finally {
  fs.writeFileSync(OUT + '/report.json', JSON.stringify(report, null, 2))
  await browser.close()
}
