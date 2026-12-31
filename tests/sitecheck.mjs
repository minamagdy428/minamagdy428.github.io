import { chromium } from 'playwright-core'
const br=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']})
const p=await (await br.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,locale:'ar-EG'})).newPage(); p.setDefaultTimeout(20000)
// public site for the demo account (no login)
await p.goto('https://minamagdy428.github.io/site?b=example',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(3000)
console.log('SITE:', (await p.locator('body').innerText()).replace(/\s+/g,' ').slice(0,220))
await p.screenshot({path:'/downloads/kp-public-site.png'})
await br.close()
