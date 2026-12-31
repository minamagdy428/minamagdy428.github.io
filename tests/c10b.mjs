import http from 'http'; import fs from 'fs'; import path from 'path'
import { chromium } from 'playwright-core'
const ROOT='/workspace/mina-king-pos/out'
const srv=http.createServer((req,res)=>{let p=decodeURIComponent(req.url.split('?')[0]); if(p==='/')p='/index.html'; let f=path.join(ROOT,p)
 if(!fs.existsSync(f)||fs.statSync(f).isDirectory()){ if(fs.existsSync(f+'.html')) f=f+'.html'; else if(fs.existsSync(path.join(f,'index.html'))) f=path.join(f,'index.html'); else {res.writeHead(404);return res.end('nf')} }
 const ext=path.extname(f); const t={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.png':'image/png','.svg':'image/svg+xml','.json':'application/json'}[ext]||'application/octet-stream'
 res.writeHead(200,{'content-type':t}); fs.createReadStream(f).pipe(res)})
await new Promise(r=>srv.listen(5577,r))
const B='http://127.0.0.1:5577'
const br=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']})
const p=await (await br.newContext({viewport:{width:1400,height:1000},locale:'ar-EG'})).newPage()
const errs=[]; p.on('pageerror',e=>errs.push(String(e).slice(0,160)))
p.on('dialog', async d => await d.accept())
await p.goto(B+'/',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(800)
await p.fill('input[autocomplete="username"]','minafoodics@gmail.com'); await p.fill('input[autocomplete="current-password"]','King@2026')
await p.click('button[type="submit"]'); await p.waitForTimeout(2200)
await p.goto(B+'/customers',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1600)
console.log('merge btn:', await p.getByText('دمج المكرر').count())
await p.getByText('دمج المكرر').click(); await p.waitForTimeout(800)
const t=(await p.locator('body').innerText()).replace(/\s+/g,' ')
console.log('merge toast:', /مفيش عملاء مكررين|تم دمج/.test(t))
await p.goto(B+'/audit',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1400)
console.log('audit date inputs:', await p.locator('input[type="date"]').count())
await p.goto(B+'/menu/example',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1600)
console.log('menu whatsapp btn:', await p.locator('button[aria-label="اتصل بينا واتساب"]').count())
console.log('errors:', errs)
await br.close(); srv.close()
