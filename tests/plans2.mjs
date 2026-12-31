import http from 'http'; import fs from 'fs'; import path from 'path'
import { chromium } from 'playwright-core'
const ROOT='/workspace/mina-king-pos/out'
const srv=http.createServer((req,res)=>{
  let p=decodeURIComponent(req.url.split('?')[0]); if(p==='/')p='/index.html'
  let f=path.join(ROOT,p)
  if(!fs.existsSync(f)||fs.statSync(f).isDirectory()){ if(fs.existsSync(f+'.html')) f=f+'.html'; else {res.writeHead(404);return res.end('nf')} }
  const ext=path.extname(f); const t={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.png':'image/png','.svg':'image/svg+xml','.json':'application/json'}[ext]||'application/octet-stream'
  res.writeHead(200,{'content-type':t}); fs.createReadStream(f).pipe(res)
})
await new Promise(r=>srv.listen(5318,r))
const B='http://127.0.0.1:5318'
const br=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']})
const c=await br.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,locale:'ar-EG'})
const p=await c.newPage(); p.setDefaultTimeout(20000)
const errs=[]; p.on('pageerror',e=>errs.push(String(e).slice(0,200)))
await p.goto(B+'/',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1100)
await p.fill('input[autocomplete="username"]','minafoodics@gmail.com'); await p.fill('input[autocomplete="current-password"]','King@2026')
await p.click('button[type="submit"]'); await p.waitForTimeout(2400)
await p.goto(B+'/admin',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1600)
await p.locator('button.seg-btn').filter({hasText:/إعدادات المنصة/}).first().click(); await p.waitForTimeout(800)
const t = await p.locator('body').innerText()
console.log('plans visible:', t.includes('باقة مجانية'), '| add plan btn:', t.includes('باقة') )
// open new plan modal
const addPlan = p.locator('button.btn-gold').filter({hasText:'باقة'}).first()
await addPlan.scrollIntoViewIfNeeded()
await addPlan.click(); await p.waitForTimeout(800)
const txt0 = await p.locator('body').innerText()
console.log('modal open:', txt0.includes('حفظ الباقة'), '| numbers:', await p.locator('input[type="number"]').count())
await p.screenshot({path:'/tmp/plan-modal0.png'})
console.log('modal fields:', await p.locator('input[type="number"]').count())
await p.screenshot({path:'/tmp/plan-modal.png'})
await p.locator('input.input').first().fill('باقة تجريبية')
await p.locator('button').filter({hasText:'حفظ الباقة'}).first().click(); await p.waitForTimeout(900)
console.log('saved:', (await p.locator('body').innerText()).includes('باقة تجريبية'))
// mobile overflow re-check on reports
await p.goto(B+'/reports',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1300)
const of1 = await p.evaluate(()=>document.documentElement.scrollWidth > document.documentElement.clientWidth + 2)
console.log('reports overflow:', of1)
await p.screenshot({path:'/tmp/reports-m2.png'})
await p.goto(B+'/customers',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1200)
console.log('customers overflow:', await p.evaluate(()=>document.documentElement.scrollWidth > document.documentElement.clientWidth + 2))
console.log('errors:', errs.slice(0,3))
await br.close(); srv.close()
