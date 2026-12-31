import { chromium } from 'playwright-core'
const br=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']})
const p=await (await br.newContext({viewport:{width:1280,height:900},locale:'ar-EG'})).newPage()
const errs=[]; p.on('pageerror',e=>errs.push(String(e).slice(0,120)))
const resp = await p.goto('https://minamagdy428.github.io/',{waitUntil:'domcontentloaded'})
await p.waitForTimeout(1800)
const logo = await p.locator('img[alt="Mina King POS"]').first().evaluate(el=>({src:el.getAttribute('src'), w:el.naturalWidth}))
console.log('live status', resp.status(), 'logo', JSON.stringify(logo))
for (const u of ['/favicon.ico','/icons/icon-192.png','/icons/icon-180.png','/icons/maskable-512.png','/manifest.webmanifest']) {
  const r = await p.request.get('https://minamagdy428.github.io'+u)
  console.log(u, r.status(), (r.headers()['content-type']||''))
}
await p.screenshot({path:'/downloads/kp-live-login.png'})
console.log('errors', errs)
await br.close()
