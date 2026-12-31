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
await new Promise(r=>srv.listen(5319,r))
const B='http://127.0.0.1:5319'
const br=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']})
const p=await (await br.newContext({viewport:{width:1400,height:1000},locale:'ar-EG'})).newPage()
p.on('pageerror',e=>console.log('ERR', String(e).slice(0,200)))
await p.goto(B+'/',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1000)
await p.fill('input[autocomplete="username"]','minafoodics@gmail.com'); await p.fill('input[autocomplete="current-password"]','King@2026')
await p.click('button[type="submit"]'); await p.waitForTimeout(2200)
await p.goto(B+'/admin',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1800)
console.log('tabs:', await p.locator('button.seg-btn').allInnerTexts())
await p.locator('button.seg-btn').filter({hasText:'إعدادات المنصة'}).first().click(); await p.waitForTimeout(900)
console.log('after tab, has الباقات:', (await p.locator('body').innerText()).includes('الباقات'))
const btns = await p.locator('button').allInnerTexts()
console.log('buttons with باقة:', btns.filter(b=>b.includes('باقة')))
await p.locator('button.btn-gold:has-text("باقة")').first().click({ force: true }); await p.waitForTimeout(900)
const txt = await p.locator('body').innerText()
console.log('modal open:', txt.includes('حفظ الباقة'), '| number inputs:', await p.locator('input[type="number"]').count())
await p.screenshot({path:'/tmp/plan-modal-ok.png',fullPage:true})
await br.close(); srv.close()
