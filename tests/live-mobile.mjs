import { chromium } from 'playwright-core'
const B='https://minamagdy428.github.io'
const br=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']})
const c=await br.newContext({viewport:{width:390,height:844},locale:'ar-EG',isMobile:true,hasTouch:true,userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1'})
const p=await c.newPage(); p.setDefaultTimeout(30000)
const errs=[]; p.on('pageerror',e=>errs.push(String(e).slice(0,200))); p.on('console',m=>{if(m.type()==='error')errs.push('C:'+m.text().slice(0,160))})
await p.goto(B+'/',{waitUntil:'networkidle'}); await p.waitForTimeout(1500)
const loginTxt = await p.locator('body').innerText()
console.log('login loads:', loginTxt.includes('تسجيل الدخول'))
await p.fill('input[autocomplete="username"]','minafoodics@gmail.com'); await p.fill('input[autocomplete="current-password"]','King@2026')
await p.click('button[type="submit"]'); await p.waitForTimeout(3500)
console.log('dashboard loads:', (await p.locator('body').innerText()).includes('لوحة التحكم'))
await p.goto(B+'/profile',{waitUntil:'networkidle'}); await p.waitForTimeout(2000)
const body = await p.locator('body').innerText()
console.log('PROFILE OK:', body.includes('حسابي') && !body.includes('Application error') && !body.includes('client-side exception'))
await p.screenshot({path:'/tmp/live-mobile-profile.png',fullPage:true})
for (const path of ['/dashboard','/pos','/admin','/settings','/customers','/reports']) {
  await p.goto(B+path,{waitUntil:'networkidle'}); await p.waitForTimeout(1200)
  const t = await p.locator('body').innerText()
  console.log(path, t.includes('Application error') ? 'CRASH' : 'ok')
}
console.log('errors:', errs.slice(0,4))
await br.close()
