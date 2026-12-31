import { chromium } from 'playwright-core'
const B='http://127.0.0.1:5301'
const br=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']})
const c=await br.newContext({viewport:{width:1400,height:900},locale:'ar-EG'})
const p=await c.newPage(); p.setDefaultTimeout(12000); p.on('dialog',d=>d.accept())
await p.goto(B+'/menu/elbaraka',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1600)
await p.locator('button').filter({hasText:'شاورما فراخ'}).first().click(); await p.waitForTimeout(800)
console.log('modal buttons:', await p.locator('button').evaluateAll(b=>b.map(x=>x.innerText.trim()).filter(Boolean).slice(-8)))
await br.close()
