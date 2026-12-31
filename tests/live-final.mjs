import { chromium } from 'playwright-core'
const B='https://minamagdy428.github.io'
const br=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']})
const c=await br.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,locale:'ar-EG'})
const p=await c.newPage(); p.setDefaultTimeout(30000)
const errs=[]; p.on('pageerror',e=>errs.push(String(e).slice(0,150)))
await p.goto(B+'/',{waitUntil:'networkidle'}); await p.waitForTimeout(1300)
await p.fill('input[autocomplete="username"]','minafoodics@gmail.com'); await p.fill('input[autocomplete="current-password"]','King@2026')
await p.click('button[type="submit"]'); await p.waitForTimeout(3200)
console.log('banner live:', (await p.locator('body').innerText()).includes('أنت داخل كمالك المنصة'))
for (const path of ['/dashboard','/profile','/settings','/reports','/products','/pos','/admin','/qr','/customers']) {
  await p.goto(B+path,{waitUntil:'networkidle'}); await p.waitForTimeout(900)
  const t = await p.locator('body').innerText()
  console.log(path, t.includes('Application error') ? 'CRASH' : 'ok')
}
console.log('errors:', errs.slice(0,3))
await br.close()
