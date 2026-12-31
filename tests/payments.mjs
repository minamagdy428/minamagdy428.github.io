import http from 'http'; import fs from 'fs'; import path from 'path'
import { chromium } from 'playwright-core'
const ROOT='/workspace/mina-king-pos/out'
const srv=http.createServer((req,res)=>{let p=decodeURIComponent(req.url.split('?')[0]); if(p==='/')p='/index.html'; let f=path.join(ROOT,p)
 if(!fs.existsSync(f)||fs.statSync(f).isDirectory()){ if(fs.existsSync(f+'.html')) f=f+'.html'; else if(fs.existsSync(path.join(f,'index.html'))) f=path.join(f,'index.html'); else {res.writeHead(404);return res.end('nf')} }
 const ext=path.extname(f); const t={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.png':'image/png','.svg':'image/svg+xml','.ico':'image/x-icon','.json':'application/json','.webmanifest':'application/manifest+json'}[ext]||'application/octet-stream'
 res.writeHead(200,{'content-type':t}); fs.createReadStream(f).pipe(res)})
await new Promise(r=>srv.listen(6131,r))
const B='http://127.0.0.1:6131'
const br=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']})
const p=await (await br.newContext({viewport:{width:1440,height:1000},locale:'ar-EG'})).newPage(); p.setDefaultTimeout(9000)
const errs=[]; p.on('pageerror',e=>errs.push(String(e).slice(0,120)))
await p.goto(B+'/',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1000)
await p.fill('input[autocomplete="username"]','minafoodics@gmail.com'); await p.fill('input[autocomplete="current-password"]','King@2026')
await p.click('button[type="submit"]'); await p.waitForTimeout(2400)
await p.goto(B+'/pos',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1800)
await p.locator('button').filter({hasText:'حمص بالطحينة'}).last().click({force:true}); await p.waitForTimeout(900)
await p.locator('button').filter({hasText:'الدفع'}).last().click(); await p.waitForTimeout(1200)
const t=(await p.locator('body').innerText()).replace(/\s+/g,' ')
for (const m of ['كاش','محفظة إلكترونية','كارت بنكي','ماكينة POS']) console.log(m, ':', t.includes(m))
await p.screenshot({path:'/downloads/kp-payments.png'})
// QR menu: no cart
await p.goto(B+'/menu/example',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1800)
const mt=(await p.locator('body').innerText()).replace(/\s+/g,' ')
console.log('menu cart hidden:', !/عرض الطلب/.test(mt), '| menu shows items:', /حمص|كفتة|مشويات/.test(mt))
console.log('errors:', errs)
await br.close(); srv.close()
