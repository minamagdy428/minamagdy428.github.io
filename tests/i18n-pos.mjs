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
await new Promise(r=>srv.listen(5329,r))
const B='http://127.0.0.1:5329'
const br=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']})
const p=await (await br.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,locale:'ar-EG'})).newPage()
p.setDefaultTimeout(20000)
const errs=[]; p.on('pageerror',e=>errs.push(String(e).slice(0,200)))
await p.goto(B+'/',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1000)
await p.fill('input[autocomplete="username"]','minafoodics@gmail.com'); await p.fill('input[autocomplete="current-password"]','King@2026')
await p.click('button[type="submit"]'); await p.waitForTimeout(2400)
const setLang = async (...labels) => {
  await p.goto(B+'/profile',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(2200)
  for (const label of labels) {
    const b = p.locator('button').filter({hasText:label}).first()
    if (await b.count()) { await b.click(); await p.waitForTimeout(700); return }
  }
  console.log('lang button not found:', labels)
}
await setLang('الإنجليزية','English')
await p.goto(B+'/pos',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1800)
const t = await p.locator('body').innerText()
console.log('POS EN:', t.includes('Cart is empty') || t.includes('Open shift') || t.includes('Search by name'))
console.log('leftover arabic:', (t.match(/[ء-ي]{4,}/g)||[]).slice(0,8).join(','))
await p.screenshot({path:'/tmp/i18n-pos-en.png',fullPage:true})
await setLang('الألمانية','Deutsch')
await p.goto(B+'/pos',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1800)
const d = await p.locator('body').innerText()
console.log('POS DE:', d.includes('Warenkorb') || d.includes('Schicht') || d.includes('Nach Name'))
await p.screenshot({path:'/tmp/i18n-pos-de.png',fullPage:true})
await setLang('العربية','العربية')
console.log('errors:', errs.slice(0,3))
await br.close(); srv.close()
