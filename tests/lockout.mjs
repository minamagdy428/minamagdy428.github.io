import http from 'http'; import fs from 'fs'; import path from 'path'
import { chromium } from 'playwright-core'
const ROOT='/workspace/mina-king-pos/out'
const srv=http.createServer((req,res)=>{let p=decodeURIComponent(req.url.split('?')[0]);if(p==='/')p='/index.html';let f=path.join(ROOT,p);if(!fs.existsSync(f)||fs.statSync(f).isDirectory()){if(fs.existsSync(f+'.html'))f=f+'.html';else{res.writeHead(404);return res.end('nf')}}const ext=path.extname(f);const t={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.png':'image/png','.svg':'image/svg+xml','.json':'application/json'}[ext]||'application/octet-stream';res.writeHead(200,{'content-type':t});fs.createReadStream(f).pipe(res)})
await new Promise(r=>srv.listen(5346,r)); const B='http://127.0.0.1:5346'
const br=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']})
const p=await (await br.newContext({viewport:{width:1200,height:900},locale:'ar-EG'})).newPage()
await p.goto(B+'/',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1200)
await p.fill('input[autocomplete="username"]','minafoodics@gmail.com')
for (let i=0;i<5;i++) {
  await p.fill('input[autocomplete="current-password"]','wrong-pass')
  await p.click('button[type="submit"]'); await p.waitForTimeout(500)
}
let t = await p.locator('body').innerText()
console.log('lock message:', /مقفول|محاولات كتير/.test(t) ? 'shown' : 'MISSING')
// correct password should still be blocked for a minute
await p.fill('input[autocomplete="current-password"]','King@2026'); await p.click('button[type="submit"]'); await p.waitForTimeout(800)
t = await p.locator('body').innerText()
console.log('still locked:', /مقفول|محاولات كتير/.test(t) ? 'yes (expected)' : 'no (unexpected)')
await br.close(); srv.close()
