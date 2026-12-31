import http from 'http'; import fs from 'fs'; import path from 'path'
import { chromium } from 'playwright-core'
const ROOT='/workspace/mina-king-pos/out'
const srv=http.createServer((req,res)=>{let p=decodeURIComponent(req.url.split('?')[0]); if(p==='/')p='/index.html'; let f=path.join(ROOT,p)
 if(!fs.existsSync(f)||fs.statSync(f).isDirectory()){ if(fs.existsSync(f+'.html')) f=f+'.html'; else if(fs.existsSync(path.join(f,'index.html'))) f=path.join(f,'index.html'); else {res.writeHead(404);return res.end('nf')} }
 const ext=path.extname(f); const t={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.png':'image/png','.svg':'image/svg+xml','.json':'application/json'}[ext]||'application/octet-stream'
 res.writeHead(200,{'content-type':t}); fs.createReadStream(f).pipe(res)})
await new Promise(r=>srv.listen(5411,r))
const B='http://127.0.0.1:5411'
const br=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']})
const p=await (await br.newContext({viewport:{width:390,height:844},locale:'ar-EG'})).newPage()
const errs=[]; p.on('pageerror',e=>errs.push(String(e).slice(0,160)))
await p.goto(B+'/menu/example',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1600)
const before = await p.locator('main button').count()
await p.fill('input[placeholder="دوّر على صنف في المنيو"]','حمص'); await p.waitForTimeout(600)
const after = await p.locator('main button').count()
const txt = (await p.locator('main').innerText()).replace(/\s+/g,' ')
console.log('menu cards before/after search:', before, after, '| shows hummus:', /حمص/.test(txt))
await p.goto(B+'/',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(800)
await p.fill('input[autocomplete="username"]','minafoodics@gmail.com'); await p.fill('input[autocomplete="current-password"]','King@2026')
await p.click('button[type="submit"]'); await p.waitForTimeout(2000)
await p.goto(B+'/admin',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1500)
await p.getByText('المستخدمين').first().click().catch(()=>{}); await p.waitForTimeout(800)
const uIn = p.locator('input[placeholder="بحث بالاسم أو الإيميل"]')
console.log('admin user search:', await uIn.count())
if (await uIn.count()) { await uIn.fill('هشام'); await p.waitForTimeout(600); console.log('rows:', await p.locator('tbody tr').count()) }
console.log('errors:', errs)
await br.close(); srv.close()
