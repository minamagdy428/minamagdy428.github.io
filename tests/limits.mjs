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
await new Promise(r=>srv.listen(5307,r))
const B='http://127.0.0.1:5307'
const br=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']})
const c=await br.newContext({viewport:{width:1500,height:1000},locale:'ar-EG'})
const p=await c.newPage(); p.setDefaultTimeout(20000)
const errs=[]; p.on('pageerror',e=>errs.push(String(e).slice(0,200)))
await p.goto(B+'/',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1200)
await p.fill('input[autocomplete="username"]','minafoodics@gmail.com'); await p.fill('input[autocomplete="current-password"]','King@2026')
await p.click('button[type="submit"]'); await p.waitForTimeout(2600)
await p.goto(B+'/admin',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1600)
const txt = await p.locator('body').innerText()
console.log('licence column:', txt.includes('مستخدم/مسموح'))
await p.screenshot({path:'/tmp/limits-admin.png',fullPage:true})
// open create modal, check fields
await p.locator('button').filter({hasText:/إنشاء حساب/}).first().click(); await p.waitForTimeout(800)
console.log('create has branch limit field:', await p.getByText('عدد الفروع المسموح').count())
await p.screenshot({path:'/tmp/limits-create.png'})
await p.locator('button').filter({hasText:'إلغاء'}).first().click(); await p.waitForTimeout(400)
// settings branches: pick a business at its limit (MK-1004 juice has 1)
await p.goto(B+'/settings',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1400)
await p.locator('button.seg-btn').filter({hasText:'الأنشطة والحسابات'}).first().click(); await p.waitForTimeout(500)
const switchBtns = p.locator('button').filter({hasText:'تبديل'})
console.log('switch buttons:', await switchBtns.count())
if (await switchBtns.count() >= 3) { await switchBtns.nth(2).click(); await p.waitForTimeout(1200) }
await p.goto(B+'/settings',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1200)
await p.locator('button.seg-btn').filter({hasText:'الفروع'}).first().click(); await p.waitForTimeout(600)
const branchesTxt = await p.locator('body').innerText()
console.log('branch counter shown:', /الفروع: \d+\/\d+/.test(branchesTxt))
await p.locator('button').filter({hasText:'فرع'}).first().click(); await p.waitForTimeout(700)
const after = await p.locator('body').innerText()
console.log('blocked message:', after.includes('وصلت للحد الأقصى من الفروع'))
await p.screenshot({path:'/tmp/limits-branch.png'})
console.log('errors:', errs.slice(0,3))
await br.close(); srv.close()
