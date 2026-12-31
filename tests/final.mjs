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
await new Promise(r=>srv.listen(5311,r))
const B='http://127.0.0.1:5311'
const br=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']})
const c=await br.newContext({viewport:{width:1400,height:950},locale:'ar-EG'})
const p=await c.newPage(); p.setDefaultTimeout(20000)
const errs=[]; p.on('pageerror',e=>errs.push(String(e).slice(0,200)))
await p.goto(B+'/',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1100)
await p.fill('input[autocomplete="username"]','minafoodics@gmail.com'); await p.fill('input[autocomplete="current-password"]','King@2026')
await p.click('button[type="submit"]'); await p.waitForTimeout(2500)
const dash = await p.locator('body').innerText()
console.log('admin banner:', dash.includes('أنت داخل كمالك المنصة'))
await p.screenshot({path:'/tmp/final-banner.png'})
// settings business section
await p.goto(B+'/settings',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1400)
const st = await p.locator('body').innerText()
console.log('business data section:', st.includes('بيانات البيزنس'), '| tax field:', st.includes('الرقم الضريبي'), '| exempt:', st.includes('منشأة معفاة'), '| currency locked:', st.includes('بتتحدد من مالك المنصة'))
// branches: owner no limit
await p.locator('button.seg-btn').filter({hasText:'الفروع'}).first().click(); await p.waitForTimeout(600)
console.log('owner no-limit label:', (await p.locator('body').innerText()).includes('بدون حد'))
await p.screenshot({path:'/tmp/final-branches.png'})
// reports custom range
await p.goto(B+'/reports',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1400)
await p.locator('button.seg-btn').filter({hasText:'فترة مخصصة'}).first().click(); await p.waitForTimeout(700)
const dates = await p.locator('input[type="date"]').count()
console.log('date inputs:', dates)
const before = await p.locator('body').innerText()
await p.locator('input[type="date"]').first().fill('2026-12-01'); await p.waitForTimeout(400)
await p.locator('input[type="date"]').nth(1).fill('2026-12-10'); await p.waitForTimeout(900)
await p.screenshot({path:'/tmp/final-reports.png',fullPage:true})
// profile languages count (all 16 platform enabled)
await p.goto(B+'/profile',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1300)
const langBtns = await p.locator('button:has(span.uppercase)').count()
console.log('language buttons:', langBtns)
await p.screenshot({path:'/tmp/final-langs.png',fullPage:true})
console.log('errors:', errs.slice(0,3))
await br.close(); srv.close()
