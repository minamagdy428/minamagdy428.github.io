import http from 'http'; import fs from 'fs'; import path from 'path'
import { chromium } from 'playwright-core'
const ROOT='/workspace/mina-king-pos/out'
const srv=http.createServer((req,res)=>{let p=decodeURIComponent(req.url.split('?')[0]); if(p==='/')p='/index.html'; let f=path.join(ROOT,p)
 if(!fs.existsSync(f)||fs.statSync(f).isDirectory()){ if(fs.existsSync(f+'.html')) f=f+'.html'; else if(fs.existsSync(path.join(f,'index.html'))) f=path.join(f,'index.html'); else {res.writeHead(404);return res.end('nf')} }
 const ext=path.extname(f); const t={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.png':'image/png','.svg':'image/svg+xml','.json':'application/json'}[ext]||'application/octet-stream'
 res.writeHead(200,{'content-type':t}); fs.createReadStream(f).pipe(res)})
await new Promise(r=>srv.listen(6112,r))
const B='http://127.0.0.1:6112'
const br=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']})
const p=await (await br.newContext({viewport:{width:1400,height:1000},locale:'ar-EG'})).newPage()
const errs=[]; p.on('pageerror',e=>errs.push(String(e).slice(0,140)))
await p.goto(B+'/',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(900)
await p.fill('input[autocomplete="username"]','minafoodics@gmail.com'); await p.fill('input[autocomplete="current-password"]','King@2026')
await p.click('button[type="submit"]'); await p.waitForTimeout(2200)
const t=async(u)=>{await p.goto(B+u,{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1700); return (await p.locator('body').innerText()).replace(/\s+/g,' ')}
let s=await t('/orders'); console.log('orders refresh btn:', /تحديث/.test(s))
await p.getByRole('button',{name:/تحديث/}).first().click().catch(()=>{}); await p.waitForTimeout(800)
s=await t('/reports'); console.log('reports refunds:', /فواتير مرتجعة/.test(s))
await p.evaluate(()=>{const e=[{at:new Date().toISOString(),who:'minafoodics@gmail.com',action:'حذف صنف',target:'قهوة'},{at:new Date().toISOString(),who:'minafoodics@gmail.com',action:'استرجاع فاتورة',target:'#1002'},{at:new Date().toISOString(),who:'manager@minakingpos.app',action:'حذف صنف',target:'شاي'}];localStorage.setItem('mkp-audit',JSON.stringify(e))})
s=await t('/audit'); console.log('audit per-type:', /إجمالي حسب النوع/.test(s))
s=await t('/qr'); console.log('qr booking actions:', /فتح الحجز/.test(s))
s=await t('/dashboard'); console.log('dash held:', /معلّقة/.test(s))
console.log('errors:', errs)
await br.close(); srv.close()
