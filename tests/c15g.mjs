import http from 'http'; import fs from 'fs'; import path from 'path'
import { chromium } from 'playwright-core'
const ROOT='/workspace/mina-king-pos/out'
const srv=http.createServer((req,res)=>{let p=decodeURIComponent(req.url.split('?')[0]); if(p==='/')p='/index.html'; let f=path.join(ROOT,p)
 if(!fs.existsSync(f)||fs.statSync(f).isDirectory()){ if(fs.existsSync(f+'.html')) f=f+'.html'; else if(fs.existsSync(path.join(f,'index.html'))) f=path.join(f,'index.html'); else {res.writeHead(404);return res.end('nf')} }
 const ext=path.extname(f); const t={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.png':'image/png','.svg':'image/svg+xml','.json':'application/json'}[ext]||'application/octet-stream'
 res.writeHead(200,{'content-type':t}); fs.createReadStream(f).pipe(res)})
await new Promise(r=>srv.listen(5955,r))
const B='http://127.0.0.1:5955'
const br=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']})
const p=await (await br.newContext({viewport:{width:390,height:844},locale:'ar-EG'})).newPage()
p.on('pageerror',e=>console.log('ERR', String(e).slice(0,120)))
p.on('console',m=>{ if(m.type()==='error') console.log('CONSOLE', m.text().slice(0,120)) })
await p.goto(B+'/menu/example',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(2500)
await p.locator('main div.grid > button').nth(2).click({force:true})
await p.waitForTimeout(1200)
await p.screenshot({ path: '/downloads/menu-modal.png' })
const t=(await p.locator('body').innerText()).replace(/\s+/g,' ')
console.log('has إضافة:', /إضافة/.test(t), '| tail:', t.slice(-160))
await br.close(); srv.close()
