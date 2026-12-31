import http from 'http'; import fs from 'fs'; import path from 'path'
import { chromium } from 'playwright-core'
const ROOT='/workspace/mina-king-pos/out'
const srv=http.createServer((req,res)=>{let p=decodeURIComponent(req.url.split('?')[0]);if(p==='/')p='/index.html';let f=path.join(ROOT,p);if(!fs.existsSync(f)||fs.statSync(f).isDirectory()){if(fs.existsSync(f+'.html'))f=f+'.html';else{res.writeHead(404);return res.end('nf')}}const ext=path.extname(f);const t={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.png':'image/png','.svg':'image/svg+xml','.json':'application/json'}[ext]||'application/octet-stream';res.writeHead(200,{'content-type':t});fs.createReadStream(f).pipe(res)})
await new Promise(r=>srv.listen(5342,r)); const B='http://127.0.0.1:5342'
const br=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']})
const p=await (await br.newContext({viewport:{width:1400,height:1000},locale:'ar-EG'})).newPage()
await p.goto(B+'/',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1200)
await p.fill('input[autocomplete="username"]','minafoodics@gmail.com'); await p.fill('input[autocomplete="current-password"]','King@2026')
await p.click('button[type="submit"]'); await p.waitForTimeout(2800)
const counts = await p.evaluate(async () => {
  const db = await new Promise((res, rej) => { const r = indexedDB.open('kingpos'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error) })
  const stores = Array.from(db.objectStoreNames)
  const out = {}
  for (const s of stores) {
    out[s] = await new Promise((res) => { const tx = db.transaction(s, 'readonly'); const c = tx.objectStore(s).count(); c.onsuccess = () => res(c.result); c.onerror = () => res(-1) })
  }
  return out
}).catch(e => ({ error: String(e) }))
console.log(JSON.stringify(counts))
await br.close(); srv.close()
