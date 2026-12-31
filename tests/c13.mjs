import http from 'http'; import fs from 'fs'; import path from 'path'
import { chromium } from 'playwright-core'
const ROOT='/workspace/mina-king-pos/out'
const srv=http.createServer((req,res)=>{let p=decodeURIComponent(req.url.split('?')[0]); if(p==='/')p='/index.html'; let f=path.join(ROOT,p)
 if(!fs.existsSync(f)||fs.statSync(f).isDirectory()){ if(fs.existsSync(f+'.html')) f=f+'.html'; else if(fs.existsSync(path.join(f,'index.html'))) f=path.join(f,'index.html'); else {res.writeHead(404);return res.end('nf')} }
 const ext=path.extname(f); const t={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.png':'image/png','.svg':'image/svg+xml','.json':'application/json'}[ext]||'application/octet-stream'
 res.writeHead(200,{'content-type':t}); fs.createReadStream(f).pipe(res)})
await new Promise(r=>srv.listen(5799,r))
const B='http://127.0.0.1:5799'
const br=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']})
const p=await (await br.newContext({viewport:{width:1400,height:1000},locale:'ar-EG'})).newPage()
const errs=[]; p.on('pageerror',e=>errs.push(String(e).slice(0,120)))
await p.goto(B+'/',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(900)
await p.fill('input[autocomplete="username"]','minafoodics@gmail.com'); await p.fill('input[autocomplete="current-password"]','King@2026')
await p.click('button[type="submit"]'); await p.waitForTimeout(2200)
for (const [route,tab] of [['/memberships',null],['/inventory','الحركات'],['/audit',null]]) {
  await p.goto(B+route,{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1500)
  if (tab) { await p.locator('.seg-btn', { hasText: tab }).first().click().catch(()=>{}); await p.waitForTimeout(800) }
  console.log(route, 'CSV buttons:', await p.locator('button:has-text("CSV")').count())
}
await p.goto(B+'/audit',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1400)
console.log('audit selects:', await p.locator('select').count())
console.log('errors:', errs)
await br.close(); srv.close()
