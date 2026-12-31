import http from 'http'; import fs from 'fs'; import path from 'path'
import { chromium } from 'playwright-core'
const ROOT='/workspace/mina-king-pos/out'
const srv=http.createServer((req,res)=>{let p=decodeURIComponent(req.url.split('?')[0]); if(p==='/')p='/index.html'; let f=path.join(ROOT,p)
 if(!fs.existsSync(f)||fs.statSync(f).isDirectory()){ if(fs.existsSync(f+'.html')) f=f+'.html'; else if(fs.existsSync(path.join(f,'index.html'))) f=path.join(f,'index.html'); else {res.writeHead(404);return res.end('nf')} }
 const ext=path.extname(f); const t={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.png':'image/png','.svg':'image/svg+xml','.json':'application/json'}[ext]||'application/octet-stream'
 res.writeHead(200,{'content-type':t}); fs.createReadStream(f).pipe(res)})
await new Promise(r=>srv.listen(5744,r))
const B='http://127.0.0.1:5744'
const br=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']})
const p=await (await br.newContext({viewport:{width:390,height:844},locale:'ar-EG'})).newPage()
p.on('pageerror',e=>console.log('ERR@'+p.url().split('/').slice(3).join('/')+': '+String(e).slice(0,120)))
await p.goto(B+'/menu/example',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1500)
console.log('--- click chip')
await p.locator('.chip').first().click().catch(e=>console.log('clickfail'))
await p.waitForTimeout(1200)
await br.close(); srv.close()
