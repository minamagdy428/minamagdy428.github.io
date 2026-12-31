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
await new Promise(r=>srv.listen(5310,r))
const B='http://127.0.0.1:5310'
const br=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']})
const c=await br.newContext({viewport:{width:1400,height:950},locale:'ar-EG'})
const p=await c.newPage(); p.setDefaultTimeout(20000)
const errs=[]; p.on('pageerror',e=>errs.push(String(e).slice(0,200)))
await p.goto(B+'/',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1100)
await p.fill('input[autocomplete="username"]','minafoodics@gmail.com'); await p.fill('input[autocomplete="current-password"]','King@2026')
await p.click('button[type="submit"]'); await p.waitForTimeout(2500)
await p.goto(B+'/admin',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1500)
await p.locator('button.seg-btn').filter({hasText:/الحسابات/}).first().click(); await p.waitForTimeout(800)
const toggles = await p.getByText(/^أونلاين:/).count()
console.log('online toggles in admin:', toggles, '| menu toggles:', await p.getByText(/^منيو:/).count())
await p.screenshot({path:'/tmp/admin-flags.png',fullPage:true})
// close online ordering for baraka (first row)
await p.getByText(/^أونلاين:/).first().click(); await p.waitForTimeout(900)
// visit menu
await p.goto(B+'/menu/elbaraka',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1500)
const t = await p.locator('body').innerText()
console.log('menu readonly:', t.includes('عرض فقط'), '| cart bar:', t.includes('عرض الطلب'))
await p.screenshot({path:'/tmp/menu-ro.png',fullPage:true})
await p.goto(B+'/book/elbaraka',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1300)
console.log('book closed:', (await p.locator('body').innerText()).includes('الطلب أونلاين غير مفعّل'))
await p.screenshot({path:'/tmp/book-closed.png'})
console.log('errors:', errs.slice(0,3))
await br.close(); srv.close()
