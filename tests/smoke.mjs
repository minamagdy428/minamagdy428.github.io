import http from 'http'; import fs from 'fs'; import path from 'path'
import { chromium } from 'playwright-core'
const ROOT='/workspace/mina-king-pos/out'
const srv=http.createServer((req,res)=>{let p=decodeURIComponent(req.url.split('?')[0]); if(p==='/')p='/index.html'; let f=path.join(ROOT,p)
 if(!fs.existsSync(f)||fs.statSync(f).isDirectory()){ if(fs.existsSync(f+'.html')) f=f+'.html'; else if(fs.existsSync(path.join(f,'index.html'))) f=path.join(f,'index.html'); else {res.writeHead(404);return res.end('nf')} }
 const ext=path.extname(f); const t={'.html':'text/html','.js':'text/javascript','.css':'text/css'}[ext]||'application/octet-stream'
 res.writeHead(200,{'content-type':t}); fs.createReadStream(f).pipe(res)})
await new Promise(r=>srv.listen(6191,r))
const B='http://127.0.0.1:6191'
const br=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']})
const p=await (await br.newContext({locale:'ar-EG'})).newPage(); p.setDefaultTimeout(12000)
p.on('console',m=>{ if(m.type()==='error') console.log('ERR:', m.text().slice(0,300)) })
p.on('pageerror',e=>console.log('PAGEERR:', String(e).slice(0,300)))
await p.goto(B+'/',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(3500)
console.log('URL:', p.url())
console.log('BODY:', (await p.locator('body').innerText()).replace(/\s+/g,' ').slice(0,300))
await br.close(); srv.close()
