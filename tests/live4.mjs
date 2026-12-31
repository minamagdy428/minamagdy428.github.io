import { chromium } from 'playwright-core'
const B='https://minamagdy428.github.io'
const br=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']})
const c=await br.newContext({viewport:{width:1500,height:950},locale:'ar-EG'})
const p=await c.newPage(); p.setDefaultTimeout(30000)
await p.goto(B+'/',{waitUntil:'networkidle'}); await p.waitForTimeout(2000)
await p.fill('input[autocomplete="username"]','minafoodics@gmail.com'); await p.fill('input[autocomplete="current-password"]','King@2026')
await p.click('button[type="submit"]'); await p.waitForTimeout(4500)
const t=await p.locator('body').innerText()
console.log('url', p.url(), '| top', /أفضل الأصناف/.test(t), '| trend', /آخر ٧ أيام/.test(t))
await p.screenshot({path:'/tmp/live/dash4.png'})
await br.close()
