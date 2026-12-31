import http from 'http'; import fs from 'fs'; import path from 'path'
import { chromium } from 'playwright-core'
const ROOT='/workspace/mina-king-pos/out'
const srv=http.createServer((req,res)=>{
  let p=decodeURIComponent(req.url.split('?')[0]); if(p==='/')p='/index.html'
  let f=path.join(ROOT,p)
  if(!fs.existsSync(f)||fs.statSync(f).isDirectory()){ if(fs.existsSync(f+'.html')) f=f+'.html'; else if(fs.existsSync(path.join(f,'index.html'))) f=path.join(f,'index.html'); else {res.writeHead(404);return res.end('nf')} }
  const ext=path.extname(f); const t={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.png':'image/png','.svg':'image/svg+xml','.json':'application/json','.txt':'text/plain'}[ext]||'application/octet-stream'
  res.writeHead(200,{'content-type':t}); fs.createReadStream(f).pipe(res)
})
await new Promise(r=>srv.listen(5309,r))
const B='http://127.0.0.1:5309'
const br=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']})
const c=await br.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,locale:'ar-EG'})
const p=await c.newPage(); p.setDefaultTimeout(20000)
const errs=[]; p.on('pageerror',e=>errs.push(String(e).slice(0,200)))
// menu read-only
await p.goto(B+'/menu/elbaraka',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1800)
const t = await p.locator('body').innerText()
console.log('readonly notice:', t.includes('عرض فقط'), '| cart icon:', await p.locator('button:has(svg)').count())
await p.screenshot({path:'/tmp/menu-ro.png',fullPage:true})
// open an item -> no add button
await p.locator('main button').first().click(); await p.waitForTimeout(600)
const modalTxt = await p.locator('body').innerText()
console.log('item modal no add:', !modalTxt.includes('إضافة —'), '| has readonly line:', modalTxt.includes('للعرض فقط'))
await p.screenshot({path:'/tmp/menu-ro-item.png'})
// booking closed message
await p.goto(B+'/book/elbaraka',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1500)
const bt = await p.locator('body').innerText()
console.log('book closed msg:', bt.includes('الطلب أونلاين غير مفعّل'))
await p.screenshot({path:'/tmp/book-closed.png'})
console.log('errors:', errs.slice(0,3))
await br.close(); srv.close()
