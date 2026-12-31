import { chromium } from 'playwright-core'
const B='https://minamagdy428.github.io'
const br=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']})
const p=await (await br.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,locale:'ar-EG'})).newPage()
p.setDefaultTimeout(30000)
const errs=[]; p.on('pageerror',e=>errs.push(String(e).slice(0,150)))
await p.goto(B+'/',{waitUntil:'networkidle'}); await p.waitForTimeout(1200)
await p.fill('input[autocomplete="username"]','minafoodics@gmail.com'); await p.fill('input[autocomplete="current-password"]','King@2026')
await p.click('button[type="submit"]'); await p.waitForTimeout(3200)
for (const path of ['/profile','/dashboard','/products','/admin','/reports','/settings']) {
  await p.goto(B+path,{waitUntil:'networkidle'}); await p.waitForTimeout(900)
  const t = await p.locator('body').innerText()
  const of = await p.evaluate(()=>document.documentElement.scrollWidth > document.documentElement.clientWidth + 2)
  console.log(path, t.includes('Application error')||t.includes('خطأ غير متوقع') ? 'CRASH' : 'ok', of ? 'OVERFLOW' : '')
}
console.log('errors:', errs.slice(0,3))
await br.close()
