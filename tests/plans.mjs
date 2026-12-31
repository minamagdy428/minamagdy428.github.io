import http from 'http'; import fs from 'fs'; import path from 'path'
import { chromium } from 'playwright-core'
const ROOT='/workspace/mina-king-pos/out'
const srv=http.createServer((req,res)=>{
  let p=decodeURIComponent(req.url.split('?')[0]); if(p==='/')p='/index.html'
  let f=path.join(ROOT,p)
  if(!fs.existsSync(f)||fs.statSync(f).isDirectory()){ if(fs.existsSync(f+'.html')) f=f+'.html'; else if(fs.existsSync(path.join(f,'index.html'))) f=path.join(f,'index.html'); else {res.writeHead(404);return res.end('nf')} }
  const ext=path.extname(f); const t={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.png':'image/png','.svg':'image/svg+xml','.json':'application/json','.txt':'text/plain'}[ext]||'application/octet-stream'
  res.writeHead(200,{'content-type':t}); fs.createReadStream(f).pipe(res)
})
await new Promise(r=>srv.listen(5313,r))
const B='http://127.0.0.1:5313'
const br=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']})
const c=await br.newContext({viewport:{width:1400,height:1000},locale:'ar-EG'})
const p=await c.newPage(); p.setDefaultTimeout(20000)
const errs=[]; p.on('pageerror',e=>errs.push(String(e).slice(0,200)))
await p.goto(B+'/',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1100)
await p.fill('input[autocomplete="username"]','minafoodics@gmail.com'); await p.fill('input[autocomplete="current-password"]','King@2026')
await p.click('button[type="submit"]'); await p.waitForTimeout(2400)
await p.goto(B+'/admin',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1400)
await p.locator('button.seg-btn').filter({hasText:/الحسابات/}).first().click(); await p.waitForTimeout(800)
const selects = await p.locator('table select').count()
console.log('plan selects in table:', selects)
await p.locator('table select').nth(1).selectOption({index:1}); await p.waitForTimeout(900)
const txt = await p.locator('body').innerText()
console.log('plan applied toast:', txt.includes('تم تطبيق'))
await p.screenshot({path:'/tmp/plans-table.png',fullPage:true})
// create modal has plan select
await p.locator('button').filter({hasText:/إنشاء حساب/}).first().click(); await p.waitForTimeout(700)
console.log('create modal plan select:', await p.locator('select').filter({hasText:'بدون باقة'}).count())
await p.screenshot({path:'/tmp/plans-create.png'})
console.log('errors:', errs.slice(0,3))
await br.close(); srv.close()
