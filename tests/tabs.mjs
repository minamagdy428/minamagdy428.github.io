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
await new Promise(r=>srv.listen(5320,r))
const B='http://127.0.0.1:5320'
const br=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']})
const p=await (await br.newContext({viewport:{width:1400,height:1000},locale:'ar-EG'})).newPage()
p.setDefaultTimeout(20000)
const errs=[]; p.on('pageerror',e=>errs.push(String(e).slice(0,200)))
await p.goto(B+'/',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1000)
await p.fill('input[autocomplete="username"]','minafoodics@gmail.com'); await p.fill('input[autocomplete="current-password"]','King@2026')
await p.click('button[type="submit"]'); await p.waitForTimeout(2200)
await p.goto(B+'/products',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1400)
for (const tab of ['الأصناف','التصنيفات','الإضافات','العروض']) {
  await p.locator('button.seg-btn').filter({hasText:tab}).first().click(); await p.waitForTimeout(600)
  const btn = await p.locator('button.btn-gold').first().innerText()
  console.log(tab, '→ add button:', btn.replace(/\n/g,' '))
}
await p.screenshot({path:'/tmp/tabs-products.png',fullPage:true})
await p.locator('button.seg-btn').filter({hasText:'الإضافات'}).first().click(); await p.waitForTimeout(600)
console.log('options chips:', await p.locator('span.chip').count(), '| add option btn:', await p.getByText('خيار',{exact:true}).count())
await p.screenshot({path:'/tmp/tabs-modifiers.png',fullPage:true})
console.log('errors:', errs.slice(0,3))
await br.close(); srv.close()
