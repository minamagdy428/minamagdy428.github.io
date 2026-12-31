import http from 'http'; import fs from 'fs'; import path from 'path'
import { chromium } from 'playwright-core'
const ROOT='/workspace/mina-king-pos/out'
const srv=http.createServer((req,res)=>{let p=decodeURIComponent(req.url.split('?')[0]); if(p==='/')p='/index.html'; let f=path.join(ROOT,p)
 if(!fs.existsSync(f)||fs.statSync(f).isDirectory()){ if(fs.existsSync(f+'.html')) f=f+'.html'; else if(fs.existsSync(path.join(f,'index.html'))) f=path.join(f,'index.html'); else {res.writeHead(404);return res.end('nf')} }
 const ext=path.extname(f); const t={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.png':'image/png','.svg':'image/svg+xml','.json':'application/json'}[ext]||'application/octet-stream'
 res.writeHead(200,{'content-type':t}); fs.createReadStream(f).pipe(res)})
await new Promise(r=>srv.listen(5355,r))
const B='http://127.0.0.1:5355'
const br=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']})
const p=await (await br.newContext({viewport:{width:1400,height:1000},locale:'ar-EG'})).newPage()
const errs=[]; p.on('pageerror',e=>errs.push(String(e).slice(0,160)))
await p.goto(B+'/',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1000)
await p.fill('input[autocomplete="username"]','minafoodics@gmail.com'); await p.fill('input[autocomplete="current-password"]','King@2026')
await p.click('button[type="submit"]'); await p.waitForTimeout(2200)
await p.goto(B+'/marketing',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1600)
console.log('templates card:', await p.getByText('قوالب واتساب جاهزة').count(), '| copy btn:', await p.getByText('نسخ النص').count())
const tplSel = p.locator('select').first()
console.log('customer options:', await tplSel.locator('option').count())
await p.goto(B+'/appointments',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1600)
const chips = await p.locator('button.absolute').count()
if (chips>0) { await p.locator('button.absolute').first().click(); await p.waitForTimeout(800) }
console.log('appt chips:', chips, '| reschedule modal:', await p.getByText('نقل الموعد').count())
await p.goto(B+'/dashboard',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1500)
const dt=(await p.locator('body').innerText()).replace(/\s+/g,' ')
console.log('sub banner:', /الاشتراك/.test(dt), dt.slice(0,120))
console.log('errors:', errs)
await br.close(); srv.close()
