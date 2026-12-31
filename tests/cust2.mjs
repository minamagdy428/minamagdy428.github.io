import { chromium } from 'playwright-core'
const B='http://127.0.0.1:5301'
const br=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']})
const c=await br.newContext({viewport:{width:1400,height:900},locale:'ar-EG'})
const p=await c.newPage(); p.setDefaultTimeout(15000)
const errs=[]; p.on('pageerror',e=>errs.push(String(e).slice(0,250)))
await p.goto(B+'/',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(900)
await p.fill('input[autocomplete="username"]','minafoodics@gmail.com'); await p.fill('input[autocomplete="current-password"]','King@2026')
await p.click('button[type="submit"]'); await p.waitForTimeout(2500)
await p.goto(B+'/customers',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1800)
console.log('body len', (await p.locator('body').innerText()).length, 'errs', errs.slice(0,2))
await br.close()
