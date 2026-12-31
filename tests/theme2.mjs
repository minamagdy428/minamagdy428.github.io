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
await new Promise(r=>srv.listen(5302,r))
const B='http://127.0.0.1:5302'
const br=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']})
const c=await br.newContext({viewport:{width:1500,height:1000},locale:'ar-EG'})
const p=await c.newPage(); p.setDefaultTimeout(20000)
const errs=[]; p.on('pageerror',e=>errs.push(String(e).slice(0,200)))
await p.goto(B+'/',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1000)
await p.fill('input[autocomplete="username"]','minafoodics@gmail.com'); await p.fill('input[autocomplete="current-password"]','King@2026')
await p.click('button[type="submit"]'); await p.waitForTimeout(2800)
await p.screenshot({path:'/tmp/t2-dark.png'})
console.log('admin nav:', await p.locator('a[href="/admin"]').count())
// theme tab
await p.goto(B+'/settings',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1600)
await p.locator('button.seg-btn').filter({hasText:'المظهر'}).first().click(); await p.waitForTimeout(700)
await p.screenshot({path:'/tmp/t2-theme.png'})
console.log('swatches:', await p.locator('input[type="color"]').count())
// pick red accent
await p.locator('button').filter({hasText:'أحمر'}).first().click(); await p.waitForTimeout(500)
console.log('accent red:', await p.evaluate(()=>document.documentElement.dataset.accent))
await p.goto(B+'/dashboard',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1500)
await p.screenshot({path:'/tmp/t2-red.png'})
// custom hex
await p.goto(B+'/settings',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1500)
await p.locator('button.seg-btn').filter({hasText:'المظهر'}).first().click(); await p.waitForTimeout(600)
await p.locator('input[type="color"]').fill('#0f766e'); await p.waitForTimeout(600)
console.log('accent custom:', await p.evaluate(()=>document.documentElement.dataset.accent), await p.evaluate(()=>getComputedStyle(document.documentElement).getPropertyValue('--gold-400')))
await p.goto(B+'/dashboard',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1500)
await p.screenshot({path:'/tmp/t2-custom.png'})
// light mode + custom deep color
await p.goto(B+'/settings',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1500)
await p.locator('button.seg-btn').filter({hasText:'المظهر'}).first().click(); await p.waitForTimeout(600)
await p.locator('button').filter({hasText:'فاتح'}).first().click(); await p.waitForTimeout(900)
await p.goto(B+'/dashboard',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1600)
await p.screenshot({path:'/tmp/t2-light.png'})
console.log('light ink:', await p.evaluate(()=>getComputedStyle(document.documentElement).getPropertyValue('--accent-ink')))
// persistence after reload
await p.reload({waitUntil:'domcontentloaded'}); await p.waitForTimeout(1400)
console.log('persist accent/theme:', await p.evaluate(()=>[document.documentElement.dataset.accent, document.documentElement.dataset.theme].join('/')))
// admin: activity picker
await p.goto(B+'/admin',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1800)
await p.screenshot({path:'/tmp/t2-admin.png'})
await p.locator('button').filter({hasText:/إنشاء حساب|حساب نشاط جديد|إضافة نشاط/}).first().click().catch(async()=>{await p.locator('button').filter({hasText:'حساب'}).first().click()})
await p.waitForTimeout(900)
await p.screenshot({path:'/tmp/t2-admin-modal.png'})
const search=p.locator('input[placeholder*="ابحث في الأنواع"]')
console.log('type search present:', await search.count())
if(await search.count()){ await search.fill('أسنان'); await p.waitForTimeout(500); await p.screenshot({path:'/tmp/t2-types-filter.png'}) }
console.log('errors:', errs.slice(0,4))
await br.close(); srv.close()
