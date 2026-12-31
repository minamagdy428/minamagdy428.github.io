import http from 'http'; import fs from 'fs'; import path from 'path'
import { chromium } from 'playwright-core'
const ROOT='/workspace/mina-king-pos/out'
const srv=http.createServer((req,res)=>{let p=decodeURIComponent(req.url.split('?')[0]); if(p==='/')p='/index.html'; let f=path.join(ROOT,p)
 if(!fs.existsSync(f)||fs.statSync(f).isDirectory()){ if(fs.existsSync(f+'.html')) f=f+'.html'; else if(fs.existsSync(path.join(f,'index.html'))) f=path.join(f,'index.html'); else {res.writeHead(404);return res.end('nf')} }
 const ext=path.extname(f); const t={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.png':'image/png','.svg':'image/svg+xml','.json':'application/json'}[ext]||'application/octet-stream'
 res.writeHead(200,{'content-type':t}); fs.createReadStream(f).pipe(res)})
await new Promise(r=>srv.listen(5377,r))
const B='http://127.0.0.1:5377'
const br=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']})
const p=await (await br.newContext({viewport:{width:1400,height:1000},locale:'ar-EG'})).newPage()
const errs=[]; p.on('pageerror',e=>errs.push(String(e).slice(0,160)))
await p.goto(B+'/',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(900)
await p.fill('input[autocomplete="username"]','minafoodics@gmail.com'); await p.fill('input[autocomplete="current-password"]','King@2026')
await p.click('button[type="submit"]'); await p.waitForTimeout(2000)
await p.goto(B+'/products',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1600)
console.log('bulk btn:', await p.getByText('تعديل أسعار جماعي').count())
await p.getByText('تعديل أسعار جماعي').click(); await p.waitForTimeout(600)
console.log('bulk modal:', await p.getByText('النسبة % (سالب لتخفيض السعر)').count())
await p.keyboard.press('Escape'); await p.waitForTimeout(400)
await p.goto(B+'/inventory?low=1',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1500)
console.log('low chip on:', await p.locator('.chip-on').count(), '| rows:', await p.locator('tbody tr').count())
await p.goto(B+'/admin',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1600)
console.log('admin CSV btn:', await p.locator('button:has-text("CSV")').count())
await p.goto(B+'/settings',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1200)
await p.getByText('البيانات').first().click().catch(()=>{}); await p.waitForTimeout(900)
console.log('backup card:', await p.getByText('نسخة احتياطية تلقائية').count())
console.log('errors:', errs)
await br.close(); srv.close()
