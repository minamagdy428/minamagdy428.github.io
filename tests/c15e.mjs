import http from 'http'; import fs from 'fs'; import path from 'path'
import { chromium } from 'playwright-core'
const ROOT='/workspace/mina-king-pos/out'
const srv=http.createServer((req,res)=>{let p=decodeURIComponent(req.url.split('?')[0]); if(p==='/')p='/index.html'; let f=path.join(ROOT,p)
 if(!fs.existsSync(f)||fs.statSync(f).isDirectory()){ if(fs.existsSync(f+'.html')) f=f+'.html'; else if(fs.existsSync(path.join(f,'index.html'))) f=path.join(f,'index.html'); else {res.writeHead(404);return res.end('nf')} }
 const ext=path.extname(f); const t={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.png':'image/png','.svg':'image/svg+xml','.json':'application/json'}[ext]||'application/octet-stream'
 res.writeHead(200,{'content-type':t}); fs.createReadStream(f).pipe(res)})
await new Promise(r=>srv.listen(5933,r))
const B='http://127.0.0.1:5933'
const br=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']})
const p=await (await br.newContext({viewport:{width:390,height:844},locale:'ar-EG'})).newPage()
p.on('pageerror',e=>console.log('ERR', String(e).slice(0,120)))
await p.goto(B+'/menu/example',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(2500)
const btns = await p.locator('button').count()
console.log('buttons:', btns)
const t=(await p.locator('body').innerText()).replace(/\s+/g,' ')
console.log('body head:', t.slice(0,160))
const prod = p.getByText('حمص بالطحينة').first()
if (await prod.count()) { await prod.click(); await p.waitForTimeout(900)
  console.log('share btn after click:', await p.locator('button[aria-label="مشاركة الصنف"]').count()) }
await br.close(); srv.close()
