import { chromium } from 'playwright-core'
const B=process.env.BASE_URL||'https://minamagdy428.github.io'
const br=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']})
const c=await br.newContext({viewport:{width:1450,height:900},locale:'ar-EG'})
const p=await c.newPage(); p.setDefaultTimeout(25000)
async function login(email, pw) {
  await p.goto(B+'/',{waitUntil:'domcontentloaded'}); await p.evaluate(()=>localStorage.clear())
  await p.goto(B+'/',{waitUntil:'networkidle'}); await p.waitForTimeout(1500)
  await p.fill('input[autocomplete="username"]',email); await p.fill('input[autocomplete="current-password"]',pw)
  await p.click('button[type="submit"]'); await p.waitForTimeout(3500)
}
await login('manager@minakingpos.app','Manager@2026')
console.log('manager url', p.url(), '| admin link', await p.locator('a[href="/admin"]').count())
await p.goto(B+'/admin',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1800)
console.log('manager /admin body:', (await p.locator('body').innerText()).slice(0,120).replace(/\n+/g,' | '))
await p.goto(B+'/staff',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1500)
const staffTxt = await p.locator('body').innerText()
console.log('platform owner listed in staff?', /مينا شحاتة/.test(staffTxt), '| users shown', (staffTxt.match(/(\d+) مستخدم/)||[])[1])
await login('cashier@minakingpos.app','Cashier@2026')
await p.goto(B+'/accounts',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1500)
console.log('cashier /accounts:', (await p.locator('body').innerText()).slice(0,90).replace(/\n+/g,' | '))
await br.close()
