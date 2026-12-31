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
await new Promise(r=>srv.listen(5325,r))
const B='http://127.0.0.1:5325'
const br=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']})
const p=await (await br.newContext({viewport:{width:1400,height:1000},locale:'ar-EG'})).newPage()
p.setDefaultTimeout(20000)
const errs=[]; p.on('pageerror',e=>errs.push(String(e).slice(0,200)))
await p.goto(B+'/',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1000)
await p.fill('input[autocomplete="username"]','minafoodics@gmail.com'); await p.fill('input[autocomplete="current-password"]','King@2026')
await p.click('button[type="submit"]'); await p.waitForTimeout(2200)
// public menu header brand
await p.goto(B+'/menu/elbaraka',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1400)
const mt = await p.locator('body').innerText()
console.log('menu uses brand name:', mt.includes('البركة الأصلي'))
// pos receipt: open an existing sale from orders
await p.goto(B+'/orders',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1500)
const rows = await p.locator('tbody tr').count()
console.log('orders rows:', rows)
const btn = p.locator('tbody tr').first().locator('button').first()
await btn.click().catch(()=>{})
await p.waitForTimeout(900)
const ot = await p.locator('body').innerText()
console.log('receipt brand footer:', ot.includes('البركة إكسبرت') || ot.includes('فرع البركة') || ot.includes('البركة'))
await p.screenshot({path:'/tmp/order-receipt.png',fullPage:true})
// date inputs dir
await p.goto(B+'/reports',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1200)
await p.locator('button.seg-btn').filter({hasText:'فترة مخصصة'}).first().click(); await p.waitForTimeout(600)
const dirs = await p.evaluate(()=>Array.from(document.querySelectorAll('input[type=date]')).map(i=>i.getAttribute('dir')))
console.log('date dirs:', dirs)
console.log('errors:', errs.slice(0,3))
await br.close(); srv.close()
