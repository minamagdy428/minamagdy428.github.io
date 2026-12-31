import http from 'http'; import fs from 'fs'; import path from 'path'
import { chromium } from 'playwright-core'
const ROOT='/workspace/mina-king-pos/out'
const srv=http.createServer((req,res)=>{let p=decodeURIComponent(req.url.split('?')[0]); if(p==='/')p='/index.html'; let f=path.join(ROOT,p)
 if(!fs.existsSync(f)||fs.statSync(f).isDirectory()){ if(fs.existsSync(f+'.html')) f=f+'.html'; else if(fs.existsSync(path.join(f,'index.html'))) f=path.join(f,'index.html'); else {res.writeHead(404);return res.end('nf')} }
 const ext=path.extname(f); const t={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.png':'image/png','.svg':'image/svg+xml','.json':'application/json'}[ext]||'application/octet-stream'
 res.writeHead(200,{'content-type':t}); fs.createReadStream(f).pipe(res)})
await new Promise(r=>srv.listen(5544,r))
const B='http://127.0.0.1:5544'
const br=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']})
const p=await (await br.newContext({viewport:{width:1400,height:1000},locale:'ar-EG'})).newPage()
const errs=[]; p.on('pageerror',e=>errs.push(String(e).slice(0,160)))
p.on('dialog', async d => await d.accept())
await p.goto(B+'/',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(800)
await p.fill('input[autocomplete="username"]','minafoodics@gmail.com'); await p.fill('input[autocomplete="current-password"]','King@2026')
await p.click('button[type="submit"]'); await p.waitForTimeout(2200)
await p.goto(B+'/tables',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1600)
const segs = await p.locator('.seg-btn').allInnerTexts()
console.log('tabs:', segs.join(','))
const resTab = p.locator('.seg-btn', { hasText: 'حجوزات' }).first()
if (await resTab.count()) { await resTab.click(); await p.waitForTimeout(900) }
console.log('move selects:', await p.locator('select[aria-label="نقل لطاولة"]').count())
await p.goto(B+'/products',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1500)
await p.getByText('تعديل أسعار جماعي').click(); await p.waitForTimeout(700)
const t=(await p.locator('body').innerText()).replace(/\s+/g,' ')
console.log('margin mode option:', /هامش ربح مستهدف على التكلفة/.test(t))
console.log('errors:', errs)
await br.close(); srv.close()
