import http from 'http'; import fs from 'fs'; import path from 'path'
import { chromium } from 'playwright-core'
const ROOT='/workspace/mina-king-pos/out'
const srv=http.createServer((req,res)=>{let p=decodeURIComponent(req.url.split('?')[0]);if(p==='/')p='/index.html';let f=path.join(ROOT,p);if(!fs.existsSync(f)||fs.statSync(f).isDirectory()){if(fs.existsSync(f+'.html'))f=f+'.html';else{res.writeHead(404);return res.end('nf')}}const ext=path.extname(f);const t={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.png':'image/png','.svg':'image/svg+xml','.json':'application/json'}[ext]||'application/octet-stream';res.writeHead(200,{'content-type':t});fs.createReadStream(f).pipe(res)})
await new Promise(r=>srv.listen(5336,r)); const B='http://127.0.0.1:5336'
const br=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']})
const p=await (await br.newContext({viewport:{width:390,height:844},locale:'ar-EG'})).newPage()
const errs=[]; p.on('pageerror',e=>errs.push(String(e).slice(0,140)))
await p.goto(B+'/',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1200)
await p.fill('input[autocomplete="username"]','minafoodics@gmail.com'); await p.fill('input[autocomplete="current-password"]','King@2026')
await p.click('button[type="submit"]'); await p.waitForTimeout(2600)
for (const path of ['/dashboard','/pos','/products']) {
  await p.goto(B+path,{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1400)
  const dir=await p.evaluate(()=>getComputedStyle(document.documentElement).direction)
  const t=await p.locator('body').innerText()
  const ar=(t.match(/[ء-ي]{3,}/g)||[]).length
  const of=await p.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth+2)
  console.log(path,'dir='+dir,'arabicWords='+ar, of?'OVERFLOW':'')
}
console.log('errors:',errs.slice(0,2))
await br.close(); srv.close()
