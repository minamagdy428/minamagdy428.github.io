import http from 'http'; import fs from 'fs'; import path from 'path'
import { chromium } from 'playwright-core'
const ROOT='/workspace/mina-king-pos/out'
const srv=http.createServer((req,res)=>{let p=decodeURIComponent(req.url.split('?')[0]); if(p==='/')p='/index.html'; let f=path.join(ROOT,p)
 if(!fs.existsSync(f)||fs.statSync(f).isDirectory()){ if(fs.existsSync(f+'.html')) f=f+'.html'; else if(fs.existsSync(path.join(f,'index.html'))) f=path.join(f,'index.html'); else {res.writeHead(404);return res.end('nf')} }
 const ext=path.extname(f); const t={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.png':'image/png','.svg':'image/svg+xml','.json':'application/json'}[ext]||'application/octet-stream'
 res.writeHead(200,{'content-type':t}); fs.createReadStream(f).pipe(res)})
await new Promise(r=>srv.listen(5344,r))
const B='http://127.0.0.1:5344'
const br=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']})
const ctx=await br.newContext({viewport:{width:390,height:844},locale:'ar-EG'})
const p=await ctx.newPage(); p.setDefaultTimeout(20000)
const errs=[]; p.on('pageerror',e=>errs.push(String(e).slice(0,160)))
await p.goto(B+'/',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1000)
await p.fill('input[autocomplete="username"]','minafoodics@gmail.com'); await p.fill('input[autocomplete="current-password"]','King@2026')
await p.click('button[type="submit"]'); await p.waitForTimeout(2200)
for (const r of ['/tables','/sessions','/qr','/products','/settings','/reports','/orders']) {
  await p.goto(B+r,{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1500)
  const t=(await p.locator('body').innerText()).replace(/\s+/g,' ')
  const tables=await p.locator('table:visible').count()
  console.log(r,'len',t.length,'visibleTables',tables)
}
await p.goto(B+'/sessions',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1200)
console.log('quickBtn:', await p.getByText('جلسة سريعة').count())
await p.goto(B+'/qr',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1500)
console.log('qr branch chips:', await p.getByText('كل الفروع').count())
// public menu with branch param
const bId = await p.evaluate(()=>{ try { const raw=localStorage.getItem('mkp-v1')||localStorage.getItem('mina-king-pos'); return '' } catch { return '' } })
await p.goto(B+'/menu/example?branch=x',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1800)
const mt=(await p.locator('body').innerText()).replace(/\s+/g,' ')
console.log('menu:', mt.slice(0,140))
console.log('errors:', errs)
await br.close(); srv.close()
