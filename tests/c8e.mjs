import http from 'http'; import fs from 'fs'; import path from 'path'
import { chromium } from 'playwright-core'
const ROOT='/workspace/mina-king-pos/out'
const srv=http.createServer((req,res)=>{let p=decodeURIComponent(req.url.split('?')[0]); if(p==='/')p='/index.html'; let f=path.join(ROOT,p)
 if(!fs.existsSync(f)||fs.statSync(f).isDirectory()){ if(fs.existsSync(f+'.html')) f=f+'.html'; else if(fs.existsSync(path.join(f,'index.html'))) f=path.join(f,'index.html'); else {res.writeHead(404);return res.end('nf')} }
 const ext=path.extname(f); const t={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.png':'image/png','.svg':'image/svg+xml','.json':'application/json'}[ext]||'application/octet-stream'
 res.writeHead(200,{'content-type':t}); fs.createReadStream(f).pipe(res)})
await new Promise(r=>srv.listen(5466,r))
const B='http://127.0.0.1:5466'
const br=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']})
const p=await (await br.newContext({viewport:{width:1400,height:1000},locale:'ar-EG'})).newPage()
const errs=[]; p.on('pageerror',e=>errs.push(String(e).slice(0,160)))
p.on('dialog', async d => await d.accept())
await p.goto(B+'/',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(800)
await p.fill('input[autocomplete="username"]','minafoodics@gmail.com'); await p.fill('input[autocomplete="current-password"]','King@2026')
await p.click('button[type="submit"]'); await p.waitForTimeout(2000)
// quick customer via reservation
await p.goto(B+'/tables',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1500)
await p.getByText('حجز', { exact: true }).first().click().catch(()=>{})
await p.waitForTimeout(700)
const nameIn = p.locator('input').nth(0)
await nameIn.fill('عميل تجربة سريع')
const inputs = p.locator('input')
const n = await inputs.count()
for (let i=0;i<n;i++) { const ph = await inputs.nth(i).getAttribute('type'); if (ph==='tel' || ph==='text') {} }
await inputs.nth(1).fill('01000000999')
await p.getByRole('button', { name: 'حفظ' }).first().click().catch(()=>{})
await p.waitForTimeout(900)
const t=(await p.locator('body').innerText()).replace(/\s+/g,' ')
console.log('reservation toast:', /تم الحجز/.test(t))
await p.goto(B+'/customers',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1400)
await p.fill('input[placeholder*="بحث"]','01000000999'); await p.waitForTimeout(700)
console.log('customer created:', /عميل تجربة سريع/.test((await p.locator('body').innerText())))
await p.goto(B+'/sessions',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1400)
console.log('sessions projection:', /الساعة الجاية/.test((await p.locator('body').innerText())))
console.log('errors:', errs)
await br.close(); srv.close()
