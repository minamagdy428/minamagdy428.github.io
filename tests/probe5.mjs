import { chromium } from 'playwright-core'
const B='http://127.0.0.1:5301'
const br=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']})
const c=await br.newContext({viewport:{width:1500,height:950},locale:'ar-EG'})
const p=await c.newPage(); p.setDefaultTimeout(15000)
await p.goto(B+'/',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(800)
await p.fill('input[autocomplete="username"]','minafoodics@gmail.com'); await p.fill('input[autocomplete="current-password"]','King@2026')
await p.click('button[type="submit"]'); await p.waitForTimeout(3000)
console.log('login ->', p.url())
for (const path of ['/dashboard','/orders','/products','/customers','/reports','/staff']) {
  await p.goto(B+path,{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1600)
  const rows = await p.locator('table tbody tr').count()
  const stats = await p.locator('.card').count()
  console.log(path, 'rows', rows, 'cards', stats)
  await p.screenshot({path:'/tmp/shots9/'+path.replace(/\//g,'_')+'.png', fullPage:false})
}
await br.close()
