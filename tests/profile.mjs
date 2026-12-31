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
await new Promise(r=>srv.listen(5303,r))
const B='http://127.0.0.1:5303'
const br=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']})
const c=await br.newContext({viewport:{width:1500,height:1050},locale:'ar-EG'})
const p=await c.newPage(); p.setDefaultTimeout(20000)
const errs=[]; p.on('pageerror',e=>errs.push(String(e).slice(0,200)))
await p.goto(B+'/',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1000)
await p.fill('input[autocomplete="username"]','minafoodics@gmail.com'); await p.fill('input[autocomplete="current-password"]','King@2026')
await p.click('button[type="submit"]'); await p.waitForTimeout(2600)
console.log('nav profile link:', await p.locator('a[href="/profile"]').count())
await p.goto(B+'/profile',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1500)
await p.screenshot({path:'/tmp/pf-1.png',fullPage:true})
// save info
const nameInput = p.locator('input').first()
await p.fill('input[dir="ltr"]','minafoodics@gmail.com')
// password change: wrong current
const pwInputs = p.locator('input[type="password"]')
console.log('pw inputs:', await pwInputs.count())
await pwInputs.nth(0).fill('wrong'); await pwInputs.nth(1).fill('NewPass@2026'); await pwInputs.nth(2).fill('NewPass@2026')
await p.locator('button').filter({hasText:'تغيير الباسورد'}).first().click(); await p.waitForTimeout(500)
console.log('err shown:', await p.locator('text=الباسورد الحالي مش صح').count())
await pwInputs.nth(0).fill('King@2026'); await pwInputs.nth(1).fill('King@2027'); await pwInputs.nth(2).fill('King@2027')
await p.locator('button').filter({hasText:'تغيير الباسورد'}).first().click(); await p.waitForTimeout(800)
await p.screenshot({path:'/tmp/pf-2.png',fullPage:true})
// logout then login with new password
await p.locator('button').filter({hasText:'تسجيل الخروج'}).first().click(); await p.waitForTimeout(1800)
await p.fill('input[autocomplete="username"]','minafoodics@gmail.com'); await p.fill('input[autocomplete="current-password"]','King@2027')
await p.click('button[type="submit"]'); await p.waitForTimeout(2500)
console.log('login with new pw ok:', p.url().includes('/dashboard'))
// restore
await p.goto(B+'/profile',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1400)
const pw2 = p.locator('input[type="password"]')
await pw2.nth(0).fill('King@2027'); await pw2.nth(1).fill('King@2026'); await pw2.nth(2).fill('King@2026')
await p.locator('button').filter({hasText:'تغيير الباسورد'}).first().click(); await p.waitForTimeout(700)
// admin users tab: reset password buttons
await p.goto(B+'/admin',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1600)
await p.locator('button.seg-btn').filter({hasText:'المستخدمين'}).first().click(); await p.waitForTimeout(800)
console.log('reset buttons:', await p.getByText('إعادة تعيين الباسورد').count(), 'edit buttons:', await p.getByText('تعديل البيانات').count())
await p.screenshot({path:'/tmp/pf-3.png',fullPage:true})
await p.getByText('إعادة تعيين الباسورد').nth(1).click(); await p.waitForTimeout(700)
await p.screenshot({path:'/tmp/pf-4.png'})
console.log('errors:', errs.slice(0,3))
await br.close(); srv.close()
