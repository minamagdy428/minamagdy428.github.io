import { chromium } from 'playwright-core'
const B='https://minamagdy428.github.io'
const br=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']})
const c=await br.newContext({viewport:{width:1400,height:900},locale:'ar-EG'})
const p=await c.newPage(); p.setDefaultTimeout(30000)
const errs=[]; p.on('pageerror',e=>errs.push(String(e).slice(0,150)))
await p.goto(B+'/',{waitUntil:'networkidle'}); await p.waitForTimeout(1200)
await p.fill('input[autocomplete="username"]','minafoodics@gmail.com'); await p.fill('input[autocomplete="current-password"]','King@2026')
await p.click('button[type="submit"]'); await p.waitForTimeout(3000)
await p.goto(B+'/admin',{waitUntil:'networkidle'}); await p.waitForTimeout(1600)
await p.locator('button.seg-btn').filter({hasText:/الحسابات/}).first().click(); await p.waitForTimeout(900)
const t = await p.locator('body').innerText()
console.log('licence numbers visible:', /\d+\/\d+/.test(t))
await p.screenshot({path:'/tmp/live-limits.png',fullPage:true})
for (const path of ['/profile','/settings','/dashboard']) {
  await p.goto(B+path,{waitUntil:'networkidle'}); await p.waitForTimeout(1000)
  const x = await p.locator('body').innerText()
  console.log(path, x.includes('Application error') ? 'CRASH' : 'ok')
}
console.log('errors:', errs.slice(0,3))
await br.close()
