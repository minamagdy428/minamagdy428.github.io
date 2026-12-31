import { chromium } from 'playwright-core'
const B='https://minamagdy428.github.io'
const br=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']})
const c=await br.newContext({viewport:{width:1500,height:950},locale:'ar-EG'})
const p=await c.newPage(); p.setDefaultTimeout(25000)
await p.goto(B+'/',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(2500)
await p.fill('input[autocomplete="username"]','minafoodics@gmail.com'); await p.fill('input[autocomplete="current-password"]','King@2026')
await p.click('button[type="submit"]'); await p.waitForTimeout(4000)
console.log('live login ->', p.url())
for (const path of ['/dashboard','/orders','/products','/staff']) {
  await p.goto(B+path,{waitUntil:'domcontentloaded'}); await p.waitForTimeout(2200)
  const rows = await p.locator('table tbody tr').count()
  const txt = await p.locator('body').innerText()
  console.log(path, 'rows', rows, 'hasEmoji', /[\u{1F300}-\u{1FAFF}]/u.test(txt), 'pager', /من \d+/.test(txt))
  await p.screenshot({path:'/tmp/live/'+path.replace(/\//g,'_')+'.png'})
}
await br.close()
