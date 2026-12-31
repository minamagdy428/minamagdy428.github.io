// End-to-end cloud sync test against the local Supabase stub:
// device A signs in, adds a customer, it lands in the "cloud"; device B (fresh
// browser profile) signs in and pulls that customer down.
import http from 'http'
import fs from 'fs'
import path from 'path'
import { spawn } from 'child_process'
import { chromium } from 'playwright-core'

const ROOT = '/workspace/mina-king-pos/out'
const STUB_PORT = 7999
const APP_PORT = 6121
const CLOUD = `http://127.0.0.1:${STUB_PORT}`

const stub = spawn('node', ['/workspace/mina-king-pos/tests/supabase-stub.mjs', String(STUB_PORT)], { stdio: 'inherit' })
await new Promise((r) => setTimeout(r, 800))

const srv = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0])
  if (p === '/') p = '/index.html'
  let f = path.join(ROOT, p)
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) {
    if (fs.existsSync(f + '.html')) f = f + '.html'
    else if (fs.existsSync(path.join(f, 'index.html'))) f = path.join(f, 'index.html')
    else {
      res.writeHead(404)
      return res.end('nf')
    }
  }
  const ext = path.extname(f)
  const t =
    { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json' }[ext] ||
    'application/octet-stream'
  res.writeHead(200, { 'content-type': t })
  fs.createReadStream(f).pipe(res)
})
await new Promise((r) => srv.listen(APP_PORT, r))
const B = `http://127.0.0.1:${APP_PORT}`

const stats = async () => (await fetch(`${CLOUD}/__stats`)).json()
const cloudRows = async () => (await fetch(`${CLOUD}/__rows`)).json()

const br = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--disable-dev-shm-usage'] })

async function device(label) {
  const ctx = await br.newContext({ viewport: { width: 1400, height: 1000 }, locale: 'ar-EG' })
  await ctx.addInitScript(
    ([url, key]) => {
      localStorage.setItem('mkp-cloud-cfg', JSON.stringify({ url, key }))
    },
    [CLOUD, 'stub-anon-key']
  )
  const page = await ctx.newPage()
  const errs = []
  page.on('pageerror', (e) => errs.push(String(e).slice(0, 140)))
  await page.goto(B + '/', { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(1000)
  await page.fill('input[autocomplete="username"]', 'minafoodics@gmail.com')
  await page.fill('input[autocomplete="current-password"]', 'King@2026')
  await page.click('button[type="submit"]')
  await page.waitForTimeout(2400)
  console.log(label, 'logged in')
  return { ctx, page, errs }
}

async function cloudSignIn(page, email) {
  await page.goto(B + '/settings', { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(1600)
  await page.getByRole('button', { name: 'البيانات' }).first().click().catch(() => {})
  await page.waitForTimeout(900)
  const card = page.locator('div.rounded-xl').filter({ hasText: 'تسجيل دخول المزامنة' }).first()
  await card.locator('input').first().fill(email)
  await page.locator('input[type="password"]').first().fill('Passw0rd!23')
  await page.getByRole('button', { name: /دخول ومزامنة/ }).click()
  await page.waitForTimeout(3500)
  const body = (await page.locator('body').innerText()).replace(/\s+/g, ' ')
  return body
}

// ---------- device A ----------
const a = await device('A')
let body = await cloudSignIn(a.page, 'owner-a@example.com')
const emailShown = (body.match(/[\w.+-]+@[\w.-]+/g) || []).slice(0, 2)
console.log('A sync card:', /متزامنة|جاهزة|بيزامن/.test(body), '| email shown:', JSON.stringify(emailShown))
let s = await stats()
console.log('A pushed rows to cloud:', s.rows, '| members:', s.members)

// add a customer on A
await a.page.goto(B + '/customers', { waitUntil: 'domcontentloaded' })
await a.page.waitForTimeout(1500)
await a.page.getByRole('button', { name: /عميل/ }).first().click().catch(() => {})
await a.page.waitForTimeout(900)
const modal = a.page.locator('div.animate-in').last()
await modal.locator('input.input').first().fill('عميل السحابة')
await a.page.waitForTimeout(200)
await a.page.locator('div.animate-in').last().getByRole('button', { name: 'حفظ' }).click()
await a.page.waitForTimeout(4500)
await a.page.locator('input[placeholder="بحث بالاسم أو التليفون"]').fill('عميل السحابة')
await a.page.waitForTimeout(600)
const aText = (await a.page.locator('body').innerText()).replace(/\s+/g, ' ')
console.log('A customer created in UI:', /عميل السحابة/.test(aText))
const afterAdd = await stats()
const all = await cloudRows()
const found = all.find((r) => r.entity === 'customers' && JSON.stringify(r.payload || {}).includes('عميل السحابة'))
console.log('A customer pushed:', !!found, '| rows now:', afterAdd.rows)

// ---------- offline then back online ----------
await a.ctx.setOffline(true)
await a.page.goto(B + '/customers', { waitUntil: 'domcontentloaded' })
await a.page.waitForTimeout(1200)
await a.page.getByRole('button', { name: /عميل/ }).first().click().catch(() => {})
await a.page.waitForTimeout(700)
await a.page.locator('div.animate-in').last().locator('input.input').first().fill('عميل أوفلاين')
await a.page.locator('div.animate-in').last().getByRole('button', { name: 'حفظ' }).click()
await a.page.waitForTimeout(2500)
const offlineRows = (await cloudRows()).filter((r) => JSON.stringify(r.payload || {}).includes('عميل أوفلاين'))
console.log('offline change NOT uploaded yet:', offlineRows.length === 0)
await a.ctx.setOffline(false)
await a.page.goto(B + '/settings', { waitUntil: 'domcontentloaded' })
await a.page.waitForTimeout(1500)
await a.page.getByRole('button', { name: 'البيانات' }).first().click().catch(() => {})
await a.page.waitForTimeout(700)
await a.page.getByRole('button', { name: /زامن الآن/ }).click().catch(() => {})
await a.page.waitForTimeout(3500)
const onlineRows = (await cloudRows()).filter((r) => JSON.stringify(r.payload || {}).includes('عميل أوفلاين'))
console.log('offline change uploaded after reconnect:', onlineRows.length > 0)

// ---------- device B ----------
const b = await device('B')
body = await cloudSignIn(b.page, 'owner-b@example.com')
await b.page.waitForTimeout(2500)
await b.page.goto(B + '/customers', { waitUntil: 'domcontentloaded' })
await b.page.waitForTimeout(2200)
await b.page.locator('input[placeholder="بحث بالاسم أو التليفون"]').fill('عميل السحابة')
await b.page.waitForTimeout(800)
const bText = (await b.page.locator('body').innerText()).replace(/\s+/g, ' ')
console.log('B sees the customer from A:', /عميل السحابة/.test(bText))
const s2 = await stats()
console.log('cloud rows after B:', s2.rows, '| members:', s2.members)
console.log('errors A:', a.errs, 'B:', b.errs)

await br.close()
srv.close()
stub.kill()
