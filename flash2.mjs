import { chromium } from 'playwright-core'
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox','--disable-dev-shm-usage'] })
const out = {}
for (const mode of ['dark', 'light']) {
  const ctx = await b.newContext({ viewport: { width: 800, height: 600 } })
  const p = await ctx.newPage()
  await p.goto('https://minamagdy428.github.io/login', { waitUntil: 'domcontentloaded' })
  await p.evaluate((m) => localStorage.setItem('mkp-device-theme', m), mode)
  const snaps = []
  for (let i = 0; i < 3; i++) {
    await p.goto('https://minamagdy428.github.io/login', { waitUntil: 'commit' })
    snaps.push(await p.evaluate(() => ({ t: document.documentElement.getAttribute('data-theme'), bg: getComputedStyle(document.documentElement).backgroundColor })))
    await p.waitForTimeout(200)
  }
  await p.goto('https://minamagdy428.github.io/login', { waitUntil: 'commit' })
  await p.screenshot({ path: `public/shots/firstpaint-${mode}.png` })
  out[mode] = snaps
  await ctx.close()
}
console.log(JSON.stringify(out))
await b.close()
