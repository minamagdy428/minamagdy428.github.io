// Real end-to-end sync test against the live Supabase project (two devices).
import http from 'http'; import fs from 'fs'; import path from 'path'
import { chromium } from 'playwright-core'

const SB = 'https://zvtpnnigyqcruayeujuz.supabase.co'
const KEY = 'sb_publishable_piKvLLlPb4munKKtGj5NXw_4x_1LEyz'
const ROOT = '/workspace/mina-king-pos/out'
const PORT = 6124

const srv = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]); if (p === '/') p = '/index.html'
  let f = path.join(ROOT, p)
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) {
    if (fs.existsSync(f + '.html')) f += '.html'
    else if (fs.existsSync(path.join(f, 'index.html'))) f = path.join(f, 'index.html')
    else { res.writeHead(404); return res.end('nf') }
  }
  const ext = path.extname(f)
  const t = { '.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.png':'image/png','.svg':'image/svg+xml','.ico':'image/x-icon','.json':'application/json','.webmanifest':'application/manifest+json' }[ext] || 'application/octet-stream'
  res.writeHead(200, { 'content-type': t }); fs.createReadStream(f).pipe(res)
})
await new Promise((r) => srv.listen(PORT, r))
const B = `http://127.0.0.1:${PORT}`

async function api(pathname, body, token) {
  const r = await fetch(SB + pathname, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: KEY, ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: JSON.stringify(body)
  })
  const txt = await r.text()
  return { status: r.status, json: txt ? JSON.parse(txt) : null }
}

const stamp = Date.now().toString(36)
const A = { email: `kp.a.${stamp}@example.com`, pass: 'TestPass!2026' }
const Buser = { email: `kp.b.${stamp}@example.com`, pass: 'TestPass!2026' }

for (const u of [A, Buser]) {
  const r = await api('/auth/v1/signup', { email: u.email, password: u.pass })
  u.token = r.json?.access_token
  u.id = r.json?.user?.id
  console.log('signup', u.email, '->', r.status, u.token ? 'session-ok' : 'no-session(confirm-email ON?)')
}
if (!A.token || !Buser.token) { console.log('STOP: email confirmation is blocking test users'); srv.close(); process.exit(0) }

const br = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--disable-dev-shm-usage'] })

async function device() {
  const ctx = await br.newContext({ viewport: { width: 1400, height: 1000 }, locale: 'ar-EG' })
  const page = await ctx.newPage()
  const errs = []; page.on('pageerror', (e) => errs.push(String(e).slice(0, 120)))
  await page.goto(B + '/', { waitUntil: 'domcontentloaded' }); await page.waitForTimeout(1000)
  await page.fill('input[autocomplete="username"]', 'minafoodics@gmail.com')
  await page.fill('input[autocomplete="current-password"]', 'King@2026')
  await page.click('button[type="submit"]'); await page.waitForTimeout(2400)
  return { ctx, page, errs }
}

async function cloudLogin(page, u) {
  await page.goto(B + '/settings', { waitUntil: 'domcontentloaded' }); await page.waitForTimeout(1600)
  await page.getByRole('button', { name: 'البيانات' }).first().click().catch(() => {}); await page.waitForTimeout(900)
  const card = page.locator('div.rounded-xl').filter({ hasText: 'تسجيل دخول المزامنة' }).first()
  if (await card.count()) {
    await card.locator('input').first().fill(u.email)
    await card.locator('input[type="password"]').first().fill(u.pass)
    await page.getByRole('button', { name: /دخول ومزامنة/ }).click()
    await page.waitForTimeout(6000)
  }
  return (await page.locator('body').innerText()).replace(/\s+/g, ' ')
}

const a = await device()
let t = await cloudLogin(a.page, A)
console.log('A status ok:', /متزامنة|جاهزة/.test(t))
const code = (t.match(/كود الربط[^A-Z0-9]*([A-Z0-9]{4}-[A-Z0-9]{4})/) || [])[1] || ''
console.log('A join code:', code)

// A creates a customer
await a.page.goto(B + '/customers', { waitUntil: 'domcontentloaded' }); await a.page.waitForTimeout(1500)
await a.page.getByRole('button', { name: /عميل/ }).first().click().catch(() => {}); await a.page.waitForTimeout(800)
await a.page.locator('div.animate-in').last().locator('input.input').first().fill('عميل مزامنة حقيقية')
await a.page.locator('div.animate-in').last().getByRole('button', { name: 'حفظ' }).click()
await a.page.waitForTimeout(5000)

// check the row landed in Supabase
const check = await fetch(`${SB}/rest/v1/sync_rows?cloud_key=eq.MK-1001&entity=eq.customers&select=row_id,payload`, {
  headers: { apikey: KEY, Authorization: 'Bearer ' + A.token }
})
const rows = await check.json()
const pushed = Array.isArray(rows) && rows.some((r) => JSON.stringify(r.payload || {}).includes('عميل مزامنة حقيقية'))
console.log('A pushed to Supabase:', pushed, '| total customer rows in cloud:', Array.isArray(rows) ? rows.length : rows)

// device B: same business, different user -> needs the join code
const b = await device()
t = await cloudLogin(b.page, Buser)
console.log('B asks for join code:', /كود الربط اللي ظاهر هناك|need-join-code/.test(t))
if (code) {
  await b.page.locator('input[placeholder="XXXX-XXXX"]').fill(code)
  await b.page.getByRole('button', { name: 'انضم' }).click()
  await b.page.waitForTimeout(6000)
  await b.page.goto(B + '/customers', { waitUntil: 'domcontentloaded' }); await b.page.waitForTimeout(2200)
  await b.page.locator('input[placeholder="بحث بالاسم أو التليفون"]').fill('عميل مزامنة حقيقية')
  await b.page.waitForTimeout(900)
  const bt = (await b.page.locator('body').innerText()).replace(/\s+/g, ' ')
  console.log('B sees A data after joining:', /عميل مزامنة حقيقية/.test(bt))
}
console.log('errors A:', a.errs, 'B:', b.errs)
await br.close(); srv.close()
