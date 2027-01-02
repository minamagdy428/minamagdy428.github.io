import { chromium } from 'playwright-core'
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox','--disable-dev-shm-usage'] })
const ctx = await browser.newContext({ viewport: { width: 900, height: 700 } })
const p = await ctx.newPage()
await p.goto('https://minamagdy428.github.io/login', { waitUntil: 'domcontentloaded' })
await p.evaluate(() => localStorage.setItem('mkp-device-theme', 'dark'))
const out = []
for (let i = 0; i < 3; i++) {
  await p.goto('https://minamagdy428.github.io/login', { waitUntil: 'commit' })
  const snap = await p.evaluate(() => {
    const r = document.documentElement
    return { theme: r.getAttribute('data-theme'), bg: getComputedStyle(r).backgroundColor, scheme: r.style.colorScheme, bodyBg: getComputedStyle(document.body || r).backgroundColor }
  }).catch(e => ({ err: e.message }))
  out.push(snap)
  await p.waitForTimeout(400)
}
await p.screenshot({ path: 'public/shots/theme-check.png' })
console.log(JSON.stringify(out))
await browser.close()
