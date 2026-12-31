import { chromium } from 'playwright-core'
const B='https://minamagdy428.github.io'
const br=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']})
const c=await br.newContext({viewport:{width:1500,height:950},locale:'ar-EG'})
const p=await c.newPage(); p.setDefaultTimeout(30000)
const errs=[]; p.on('pageerror',e=>errs.push(String(e).slice(0,200)))
await p.goto(B+'/',{waitUntil:'networkidle'}); await p.waitForTimeout(2000)
await p.fill('input[autocomplete="username"]','minafoodics@gmail.com'); await p.fill('input[autocomplete="current-password"]','King@2026')
await p.click('button[type="submit"]'); await p.waitForTimeout(4000)
// nav shows platform console
const navHasAdmin = await p.locator('a[href="/admin"]').count()
console.log('nav admin link:', navHasAdmin)
await p.goto(B+'/admin',{waitUntil:'networkidle'}); await p.waitForTimeout(2500)
const t=await p.locator('body').innerText()
console.log('admin tabs:', ['نظرة عامة','الحسابات','المستخدمين','الفيتشرز والباقات','إعدادات المنصة','سجل النشاط'].map(x=>t.includes(x)))
await p.screenshot({path:'/tmp/live/admin1.png'})
for (const [tab, label] of [['features','الفيتشرز والباقات'],['users','المستخدمين']]) {
  await p.locator('button.seg-btn').filter({hasText: label}).first().click(); await p.waitForTimeout(1200)
  await p.screenshot({path:`/tmp/live/admin-${tab}.png`})
}
console.log('errors', errs.slice(0,2))
await br.close()
