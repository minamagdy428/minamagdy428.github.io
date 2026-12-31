import http from 'http'; import fs from 'fs'; import path from 'path'
import { chromium } from 'playwright-core'
const ROOT='/workspace/mina-king-pos/out'
const srv=http.createServer((req,res)=>{let p=decodeURIComponent(req.url.split('?')[0]);if(p==='/')p='/index.html';let f=path.join(ROOT,p);if(!fs.existsSync(f)||fs.statSync(f).isDirectory()){if(fs.existsSync(f+'.html'))f=f+'.html';else{res.writeHead(404);return res.end('nf')}}const ext=path.extname(f);const t={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.png':'image/png','.svg':'image/svg+xml','.json':'application/json'}[ext]||'application/octet-stream';res.writeHead(200,{'content-type':t});fs.createReadStream(f).pipe(res)})
await new Promise(r=>srv.listen(5349,r)); const B='http://127.0.0.1:5349'
const br=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']})
const p=await (await br.newContext({viewport:{width:1400,height:1000},locale:'ar-EG'})).newPage()
const errs=[]; p.on('pageerror',e=>errs.push(String(e).slice(0,150)))
await p.goto(B+'/',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1100)
await p.fill('input[autocomplete="username"]','minafoodics@gmail.com'); await p.fill('input[autocomplete="current-password"]','King@2026')
await p.click('button[type="submit"]'); await p.waitForTimeout(2400)
await p.goto(B+'/appointments',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1600)
await p.locator('button').filter({hasText:'حجز جديد'}).first().click(); await p.waitForTimeout(600)
// choose first service chip, first staff, then read slots
const chips = p.locator('button.chip, .chip')
await chips.first().click(); await p.waitForTimeout(500)
const selects = p.locator('select')
if (await selects.count()) { await selects.last().selectOption({index: 1}); await p.waitForTimeout(600) }
const slotBtns = p.locator('.chip')
const n = await slotBtns.count()
let firstSlot = ''
for (let i=0;i<n;i++) { const txt = (await slotBtns.nth(i).innerText()).trim(); if (/^\d{1,2}:\d{2}$/.test(txt)) { firstSlot = txt; break } }
console.log('slots offered:', n, '| first slot:', firstSlot || 'none')
if (firstSlot) {
  await p.locator('.chip').filter({hasText: firstSlot}).first().click(); await p.waitForTimeout(300)
  const save = p.locator('button').filter({hasText:/حفظ|تأكيد/}).last()
  await save.click(); await p.waitForTimeout(1200)
  await p.locator('button').filter({hasText:'حجز جديد'}).first().click(); await p.waitForTimeout(700)
  await p.locator('.chip').first().click(); await p.waitForTimeout(400)
  if (await selects.count()) { await selects.last().selectOption({index: 1}); await p.waitForTimeout(700) }
  const stillThere = await p.locator('.chip').filter({hasText: firstSlot}).count()
  console.log('same slot still offered after booking:', stillThere > 0 ? 'YES (conflict possible)' : 'no (blocked)')
}
console.log('errors:', errs.slice(0,2))
await br.close(); srv.close()
