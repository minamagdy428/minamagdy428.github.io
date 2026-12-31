import http from 'http'; import fs from 'fs'; import path from 'path'
import { chromium } from 'playwright-core'
const ROOT='/workspace/mina-king-pos/out'
const srv=http.createServer((req,res)=>{
  let p=decodeURIComponent(req.url.split('?')[0]); if(p==='/')p='/index.html'
  let f=path.join(ROOT,p)
  if(!fs.existsSync(f)||fs.statSync(f).isDirectory()){ if(fs.existsSync(f+'.html')) f=f+'.html'; else if(fs.existsSync(path.join(f,'index.html'))) f=f+'/index.html'; else {res.writeHead(404);return res.end('nf')} }
  const ext=path.extname(f); const t={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.png':'image/png','.svg':'image/svg+xml','.json':'application/json','.txt':'text/plain'}[ext]||'application/octet-stream'
  res.writeHead(200,{'content-type':t}); fs.createReadStream(f).pipe(res)
})
await new Promise(r=>srv.listen(5315,r))
const B='http://127.0.0.1:5315'
const br=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']})
const c=await br.newContext({viewport:{width:1400,height:1000},locale:'ar-EG'})
const p=await c.newPage(); p.setDefaultTimeout(20000)
const errs=[]; p.on('pageerror',e=>errs.push(String(e).slice(0,200)))
await p.goto(B+'/',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1100)
const loginType = await p.locator('input[autocomplete="current-password"]').getAttribute('type')
await p.locator('button[aria-label="إظهار كلمة المرور"], button:has(svg)').first().click().catch(()=>{})
await p.waitForTimeout(300)
const loginType2 = await p.locator('input[autocomplete="current-password"]').getAttribute('type')
console.log('login: hidden by default:', loginType==='password', '| toggled:', loginType2==='text')
await p.fill('input[autocomplete="username"]','minafoodics@gmail.com'); await p.fill('input[autocomplete="current-password"]','King@2026')
await p.click('button[type="submit"]'); await p.waitForTimeout(2500)
await p.goto(B+'/profile',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1400)
const eyes = await p.locator('button[aria-label="إظهار الباسورد"]').count()
console.log('profile eye buttons:', eyes)
await p.locator('button[aria-label="إظهار الباسورد"]').first().click(); await p.waitForTimeout(300)
console.log('revealed type:', await p.locator('input[autocomplete="current-password"]').getAttribute('type'))
await p.screenshot({path:'/tmp/eye-profile.png',fullPage:true})
await p.goto(B+'/admin',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1400)
const adminTxt = await p.locator('body').innerText()
console.log('admin rendered:', adminTxt.slice(0, 120).replace(/\n/g,' | '))
console.log('errors so far:', errs.slice(0,2))
await p.locator('button.seg-btn').filter({hasText: /المستخدمين/ }).first().click({ timeout: 5000 }).catch(()=>console.log('tab click failed'))
await p.waitForTimeout(700)
await p.getByText('إعادة تعيين الباسورد').nth(1).click(); await p.waitForTimeout(600)
console.log('reset modal eye:', await p.locator('button[aria-label="إظهار الباسورد"]').count())
await p.screenshot({path:'/tmp/eye-reset.png'})
console.log('errors:', errs.slice(0,3))
await br.close(); srv.close()
