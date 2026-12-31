import http from 'http'; import fs from 'fs'; import path from 'path'
import { chromium } from 'playwright-core'
const ROOT='/workspace/mina-king-pos/out'
const srv=http.createServer((req,res)=>{let p=decodeURIComponent(req.url.split('?')[0]); if(p==='/')p='/index.html'; let f=path.join(ROOT,p)
 if(!fs.existsSync(f)||fs.statSync(f).isDirectory()){ if(fs.existsSync(f+'.html')) f=f+'.html'; else if(fs.existsSync(path.join(f,'index.html'))) f=path.join(f,'index.html'); else {res.writeHead(404);return res.end('nf')} }
 const ext=path.extname(f); const t={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.png':'image/png','.svg':'image/svg+xml','.json':'application/json'}[ext]||'application/octet-stream'
 res.writeHead(200,{'content-type':t}); fs.createReadStream(f).pipe(res)})
await new Promise(r=>srv.listen(6114,r))
const B='http://127.0.0.1:6114'
const br=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']})
const ctx=await br.newContext({viewport:{width:1400,height:1000},locale:'ar-EG'})
const p=await ctx.newPage()
const errs=[]; p.on('pageerror',e=>errs.push(String(e).slice(0,140)))
await p.goto(B+'/',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(900)
await p.fill('input[autocomplete="username"]','minafoodics@gmail.com'); await p.fill('input[autocomplete="current-password"]','King@2026')
await p.click('button[type="submit"]'); await p.waitForTimeout(2200)
await p.goto(B+'/appointments',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1800)
// open first appointment row if possible
// click the first appointment block in the agenda
const btn = p.locator('button[title*="-"]').first()
if (await btn.count()) { await btn.click(); await p.waitForTimeout(900) }
const t0=(await p.locator('body').innerText()).replace(/\s+/g,' ')
console.log('booking confirm button in modal:', /تأكيد الحجز/.test(t0))
const [pop] = await Promise.all([
  ctx.waitForEvent('page', { timeout: 6000 }).catch(() => null),
  p.getByRole('button', { name: /تأكيد الحجز/ }).click().catch(() => {})
])
if (pop) { await pop.waitForTimeout(700); const ht=(await pop.locator('body').innerText()).replace(/\s+/g,' '); console.log('slip:', ht.slice(0,120)); await pop.close() } else console.log('slip: no popup')
console.log('errors:', errs)
await br.close(); srv.close()
