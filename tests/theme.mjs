import { chromium } from 'playwright-core'
const B='http://127.0.0.1:5301'
const br=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']})
const c=await br.newContext({viewport:{width:1500,height:950},locale:'ar-EG'})
const p=await c.newPage(); p.setDefaultTimeout(20000)
await p.goto(B+'/',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(900)
await p.fill('input[autocomplete="username"]','minafoodics@gmail.com'); await p.fill('input[autocomplete="current-password"]','King@2026')
await p.click('button[type="submit"]'); await p.waitForTimeout(3000)
await p.screenshot({path:'/tmp/theme-dark.png'})
// switch to light
await p.goto(B+'/settings',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1500)
await p.locator('button.seg-btn').filter({hasText:'المظهر'}).first().click(); await p.waitForTimeout(600)
await p.locator('button').filter({hasText:'فاتح'}).first().click(); await p.waitForTimeout(900)
console.log('theme attr', await p.evaluate(()=>document.documentElement.dataset.theme))
await p.goto(B+'/dashboard',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1600)
await p.screenshot({path:'/tmp/theme-light.png'})
// accent blue
await p.goto(B+'/settings',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1400)
await p.locator('button.seg-btn').filter({hasText:'المظهر'}).first().click(); await p.waitForTimeout(500)
await p.locator('button').filter({hasText:'أزرق'}).first().click(); await p.waitForTimeout(700)
await p.goto(B+'/dashboard',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1600)
console.log('accent', await p.evaluate(()=>document.documentElement.dataset.accent))
await p.screenshot({path:'/tmp/theme-blue.png'})
await br.close()
