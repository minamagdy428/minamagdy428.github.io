import http from 'http'; import fs from 'fs'; import path from 'path'
import { chromium } from 'playwright-core'
const ROOT='/workspace/mina-king-pos/out'
const srv=http.createServer((req,res)=>{let p=decodeURIComponent(req.url.split('?')[0]); if(p==='/')p='/index.html'; let f=path.join(ROOT,p)
 if(!fs.existsSync(f)||fs.statSync(f).isDirectory()){ if(fs.existsSync(f+'.html')) f=f+'.html'; else if(fs.existsSync(path.join(f,'index.html'))) f=path.join(f,'index.html'); else {res.writeHead(404);return res.end('nf')} }
 const ext=path.extname(f); const t={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.png':'image/png','.svg':'image/svg+xml','.json':'application/json'}[ext]||'application/octet-stream'
 res.writeHead(200,{'content-type':t}); fs.createReadStream(f).pipe(res)})
await new Promise(r=>srv.listen(5811,r))
const B='http://127.0.0.1:5811'
const br=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']})
const p=await (await br.newContext({viewport:{width:1400,height:1000},locale:'ar-EG'})).newPage()
const errs=[]; p.on('pageerror',e=>errs.push(String(e).slice(0,120)))
await p.goto(B+'/',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(900)
await p.fill('input[autocomplete="username"]','minafoodics@gmail.com'); await p.fill('input[autocomplete="current-password"]','King@2026')
await p.click('button[type="submit"]'); await p.waitForTimeout(2200)
await p.goto(B+'/customers',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1600)
await p.locator('tbody tr button').first().click(); await p.waitForTimeout(900)
const t=(await p.locator('body').innerText()).replace(/\s+/g,' ')
console.log('balance section:', /تعديل الرصيد/.test(t), /الرصيد الحالي/.test(t))
const inp = p.locator('input[placeholder="0"]').first()
if (await inp.count()) { await inp.fill('50'); await p.getByText('تطبيق').first().click(); await p.waitForTimeout(800)
  console.log('updated toast:', /تم تعديل الرصيد/.test((await p.locator('body').innerText()))) }
console.log('errors:', errs)
await br.close(); srv.close()
