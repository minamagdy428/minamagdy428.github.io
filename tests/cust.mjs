import { chromium } from 'playwright-core'
const B='http://127.0.0.1:5301'
const br=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']})
const c=await br.newContext({viewport:{width:1500,height:950},locale:'ar-EG'})
const p=await c.newPage(); p.setDefaultTimeout(20000)
await p.goto(B+'/',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(900)
await p.fill('input[autocomplete="username"]','minafoodics@gmail.com'); await p.fill('input[autocomplete="current-password"]','King@2026')
await p.click('button[type="submit"]'); await p.waitForTimeout(3000)
await p.goto(B+'/customers',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1800)
const t=await p.locator('body').innerText()
console.log('stats', /عملاء VIP/.test(t), '| tabs', /زيارات قليلة/.test(t), '| rows', await p.locator('table tbody tr').count())
await p.screenshot({path:'/tmp/customers2.png'})
await br.close()
