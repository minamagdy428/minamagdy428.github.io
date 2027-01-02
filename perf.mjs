import { chromium } from 'playwright-core'
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox','--disable-dev-shm-usage'] })
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
const p = await ctx.newPage()
const cdp = await ctx.newCDPSession(p)
await cdp.send('Network.enable')
await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: 1.6 * 1024 * 1024 / 8, uploadThroughput: 750 * 1024 / 8 })
await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })
await p.addInitScript(() => {
  window.__lcp = 0
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lcp = Math.max(window.__lcp, e.startTime) }).observe({ type: 'largest-contentful-paint', buffered: true }) } catch {}
})
await p.goto('https://minamagdy428.github.io/login', { waitUntil: 'load', timeout: 90000 })
await p.waitForTimeout(3000)
const m = await p.evaluate(() => {
  const res = performance.getEntriesByType('resource')
  const js = res.filter((r) => r.name.endsWith('.js') || r.initiatorType === 'script')
  const css = res.filter((r) => r.name.endsWith('.css'))
  const fonts = res.filter((r) => r.name.match(/\.woff2?$/))
  const sum = (a) => a.reduce((x, r) => x + (r.transferSize || r.encodedBodySize || 0), 0)
  return {
    js_count: js.length, js_kb: Math.round(sum(js) / 1024),
    css_count: css.length, css_kb: Math.round(sum(css) / 1024),
    font_count: fonts.length, font_kb: Math.round(sum(fonts) / 1024),
    requests: res.length,
    total_kb: Math.round(sum(res) / 1024),
    lcp_ms: Math.round(window.__lcp),
    dcl_ms: Math.round(performance.timing.domContentLoadedEventEnd - performance.timing.navigationStart),
    load_ms: Math.round(performance.timing.loadEventEnd - performance.timing.navigationStart)
  }
})
console.log(JSON.stringify(m))
await b.close()
