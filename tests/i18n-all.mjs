import http from 'http'; import fs from 'fs'; import path from 'path'
import { chromium } from 'playwright-core'
const ROOT='/workspace/mina-king-pos/out'
const srv=http.createServer((req,res)=>{
  let p=decodeURIComponent(req.url.split('?')[0]); if(p==='/')p='/index.html'
  let f=path.join(ROOT,p)
  if(!fs.existsSync(f)||fs.statSync(f).isDirectory()){ if(fs.existsSync(f+'.html')) f=f+'.html'; else {res.writeHead(404);return res.end('nf')} }
  const ext=path.extname(f); const t={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.png':'image/png','.svg':'image/svg+xml','.json':'application/json'}[ext]||'application/octet-stream'
  res.writeHead(200,{'content-type':t}); fs.createReadStream(f).pipe(res)
})
await new Promise(r=>srv.listen(5332,r))
const B='http://127.0.0.1:5332'
const br=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']})
const p=await (await br.newContext({viewport:{width:1400,height:1000},locale:'ar-EG'})).newPage()
p.setDefaultTimeout(25000)
const errs=[]; p.on('pageerror',e=>errs.push(String(e).slice(0,180)))
await p.goto(B+'/',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1200)
await p.fill('input[autocomplete="username"]','minafoodics@gmail.com'); await p.fill('input[autocomplete="current-password"]','King@2026')
await p.click('button[type="submit"]'); await p.waitForTimeout(2500)
await p.goto(B+'/profile',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1800)
await p.locator('button').filter({hasText:'الإنجليزية'}).first().click(); await p.waitForTimeout(800)
const pages=['/profile','/dashboard','/pos','/products','/inventory','/tables','/appointments','/memberships','/sessions','/orders','/customers','/staff','/marketing','/qr','/reports','/settings','/admin']
for (const path of pages) {
  await p.goto(B+path,{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1500)
  const t = await p.locator('body').innerText()
  const crash = t.includes('Unexpected error')||t.includes('خطأ غير متوقع')||t.trim().length<40
  const ar = [...new Set((t.match(/[ء-ي]{3,}/g)||[]))]
  const of = await p.evaluate(()=>document.documentElement.scrollWidth > document.documentElement.clientWidth + 2)
  console.log(path, crash?'CRASH':'ok', of?'OVERFLOW':'', '| ar:', ar.slice(0,8).join(','))
}
console.log('errors:', errs.slice(0,4))
await br.close(); srv.close()
