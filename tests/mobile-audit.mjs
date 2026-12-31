import http from 'http'; import fs from 'fs'; import path from 'path'
import { chromium } from 'playwright-core'
const ROOT='/workspace/mina-king-pos/out'
const srv=http.createServer((req,res)=>{
  let p=decodeURIComponent(req.url.split('?')[0]); if(p==='/')p='/index.html'
  let f=path.join(ROOT,p)
  if(!fs.existsSync(f)||fs.statSync(f).isDirectory()){ if(fs.existsSync(f+'.html')) f=f+'.html'; else {res.writeHead(404);return res.end('nf')} }
  const ext=path.extname(f); const t={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.png':'image/png','.svg':'image/svg+xml','.json':'application/json'}[ext]||'application/octet-stream'
  res.writeHead(200,{'content-type':t}); fs.createReadStream(f).pipe(res)
})
await new Promise(r=>srv.listen(5317,r))
const B='http://127.0.0.1:5317'
const br=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']})
const c=await br.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,locale:'ar-EG'})
const p=await c.newPage(); p.setDefaultTimeout(25000)
const errs=[]; p.on('pageerror',e=>errs.push(String(e).slice(0,160)))
await p.goto(B+'/',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1100)
await p.fill('input[autocomplete="username"]','minafoodics@gmail.com'); await p.fill('input[autocomplete="current-password"]','King@2026')
await p.click('button[type="submit"]'); await p.waitForTimeout(2400)
const pages = ['/profile','/dashboard','/pos','/orders','/tables','/appointments','/memberships','/sessions','/products','/inventory','/customers','/qr','/marketing','/reports','/staff','/settings','/admin']
const bad = []
for (const path of pages) {
  await p.goto(B+path,{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1300)
  const info = await p.evaluate(() => {
    const docW = document.documentElement.clientWidth
    const scrollW = document.documentElement.scrollWidth
    const offenders = []
    document.querySelectorAll('body *').forEach((el) => {
      const r = el.getBoundingClientRect()
      if (r.width === 0 || r.height === 0) return
      if (r.right > docW + 2 || r.left < -2) {
        const cls = (el.className || '').toString().slice(0, 60)
        offenders.push(`${el.tagName.toLowerCase()}.${cls} L${Math.round(r.left)} R${Math.round(r.right)}`)
      }
    })
    return { docW, scrollW, offenders: offenders.slice(0, 6) }
  })
  const overflow = info.scrollW > info.docW + 2
  if (overflow) bad.push({ path, ...info })
  console.log(path, overflow ? `OVERFLOW scrollW=${info.scrollW} docW=${info.docW}` : 'ok', info.offenders.length ? '| ' + info.offenders[0] : '')
  await p.screenshot({path:`/tmp/m${path.replace(/\//g,'_')}.png`, fullPage:false})
}
console.log('BAD PAGES:', bad.map(b=>b.path).join(', ') || 'none')
console.log('errors:', errs.slice(0,3))
await br.close(); srv.close()
