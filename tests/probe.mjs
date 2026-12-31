import http from 'http'; import fs from 'fs'; import path from 'path'
import { chromium } from 'playwright-core'
const ROOT='/workspace/mina-king-pos/out'
const srv=http.createServer((req,res)=>{let p=decodeURIComponent(req.url.split('?')[0]); if(p==='/')p='/index.html'; let f=path.join(ROOT,p)
 if(!fs.existsSync(f)||fs.statSync(f).isDirectory()){ if(fs.existsSync(f+'.html')) f=f+'.html'; else if(fs.existsSync(path.join(f,'index.html'))) f=path.join(f,'index.html'); else {res.writeHead(404);return res.end('nf')} }
 const ext=path.extname(f); const t={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.png':'image/png','.svg':'image/svg+xml','.ico':'image/x-icon','.json':'application/json','.webmanifest':'application/manifest+json'}[ext]||'application/octet-stream'
 res.writeHead(200,{'content-type':t}); fs.createReadStream(f).pipe(res)})
await new Promise(r=>srv.listen(6126,r))
const B='http://127.0.0.1:6126'
const br=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']})
const p=await (await br.newContext({viewport:{width:1440,height:1000},locale:'ar-EG'})).newPage()
p.setDefaultTimeout(6000)
await p.goto(B+'/',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(900)
await p.fill('input[autocomplete="username"]','minafoodics@gmail.com'); await p.fill('input[autocomplete="current-password"]','King@2026')
await p.click('button[type="submit"]'); await p.waitForTimeout(2400)
await p.goto(B+'/products',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1600)
const btns=await p.locator('button').allInnerTexts()
console.log('buttons:', JSON.stringify(btns.filter(Boolean).slice(0,20)))
// click the add button
await p.getByRole('button',{name:/صنف/}).first().click(); await p.waitForTimeout(1000)
const root=p.locator('div.fixed.inset-0.z-50').last()
console.log('modal root count:', await p.locator('div.fixed.inset-0.z-50').count())
const mi=await root.locator('input').evaluateAll(els=>els.map((e,i)=>({i,t:e.type,ph:e.placeholder})))
console.log('modal inputs:', JSON.stringify(mi))
const total=await p.locator('input').count()
console.log('inputs total:', total)
const inputs=await p.locator('input').evaluateAll(els=>els.map((e,i)=>({i,t:e.type,ph:e.placeholder,im:e.getAttribute('inputmode')})))
console.log('inputs:', JSON.stringify(inputs.slice(-10)))
const mt=(await p.locator('body').innerText()).replace(/\s+/g,' ')
console.log('has modal title:', /صنف جديد|تعديل صنف/.test(mt))
const sel=await p.locator('select').count(); console.log('selects:', sel)
await br.close(); srv.close()
