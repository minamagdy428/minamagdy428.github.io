// E2E smoke test for Mina King POS using the system Chrome via playwright-core.
import { chromium } from 'playwright-core'
import fs from 'node:fs'

const BASE = process.env.BASE_URL || 'http://127.0.0.1:5200'
const OUT = process.env.SHOTS || '/tmp/shots'
fs.mkdirSync(OUT, { recursive: true })

const log = []
const step = async (name, fn) => {
  try {
    await fn()
    log.push({ step: name, ok: true })
    console.log('PASS', name)
  } catch (e) {
    log.push({ step: name, ok: false, error: String(e).slice(0, 300) })
    console.log('FAIL', name, String(e).slice(0, 200))
    throw e
  }
}

const browser = await chromium.launch({
  executablePath: '/usr/bin/google-chrome',
  args: ['--no-sandbox', '--disable-dev-shm-usage']
})
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'ar-EG' })
const page = await ctx.newPage()
page.on('pageerror', (e) => console.log('PAGEERROR', String(e).slice(0, 200)))

try {
  await step('login page loads', async () => {
    await page.goto(BASE + '/', { waitUntil: 'networkidle' })
    await page.waitForSelector('text=Mina King POS', { timeout: 30000 })
    await page.waitForTimeout(1500)
    await page.screenshot({ path: OUT + '/01-login.png', fullPage: false })
  })

  await step('login as owner', async () => {
    await page.fill('input[autocomplete="username"]', 'minafoodics@gmail.com')
    await page.fill('input[autocomplete="current-password"]', '123456')
    await page.click('button[type="submit"]')
    await page.waitForTimeout(2500)
    if (!page.url().includes('/dashboard')) {
      await page.waitForTimeout(2500)
    }
    if (!page.url().includes('/dashboard')) throw new Error('no navigation after login: ' + page.url())
    await page.waitForSelector('text=لوحة التحكم', { timeout: 30000 })
    await page.screenshot({ path: OUT + '/02-dashboard.png' })
  })

  await step('open POS', async () => {
    await page.click('a[href="/pos"]')
    await page.waitForSelector('text=الدفع', { timeout: 30000 })
    await page.screenshot({ path: OUT + '/03-pos.png' })
  })

  await step('add product to cart', async () => {
    const tile = page.locator('button:has-text("شاورما فراخ")').first()
    await tile.click()
    await page.waitForTimeout(600)
    // modifier modal may appear
    if (await page.locator('text=إضافة للسلة').count()) {
      await page.click('text=إضافة للسلة')
      await page.waitForTimeout(400)
    }
    const cartText = await page.locator('text=الإجمالي').first().innerText()
    if (!cartText) throw new Error('no total')
    await page.screenshot({ path: OUT + '/04-cart.png' })
  })

  await step('checkout with cash', async () => {
    await page.locator('button:has-text("الدفع")').last().click()
    await page.waitForTimeout(800)
    await page.screenshot({ path: OUT + '/05-payment.png' })
    await page.locator('button:has-text("نقدي")').first().click()
    await page.waitForTimeout(400)
    await page.locator('button:has-text("تأكيد الدفع")').click()
    await page.waitForTimeout(1200)
    await page.screenshot({ path: OUT + '/06-receipt.png' })
    const body = await page.locator('body').innerText()
    if (!/فاتورة/.test(body)) throw new Error('receipt not shown')
  })

  await step('navigate all main pages', async () => {
    for (const path of ['/orders', '/products', '/inventory', '/customers', '/reports', '/settings']) {
      await page.goto(BASE + path, { waitUntil: 'domcontentloaded' })
      await page.waitForTimeout(700)
      const err = await page.locator('text=Application error').count()
      if (err) throw new Error('app error on ' + path)
    }
  })
} finally {
  await browser.close()
  fs.writeFileSync(OUT + '/results.json', JSON.stringify(log, null, 2))
}
