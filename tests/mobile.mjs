import http from 'http'; import fs from 'fs'; import path from 'path'
import { chromium } from 'playwright-core'
const TAG=process.argv[2]||'after'
const LIVE=process.argv[3]==='live'
const ROOT='/workspace/mina-king-pos/out'
let srv=null, B
if(!LIVE){
  srv=http.createServer((req,res)=>{let p=decodeURIComponent(req.url.split('?')[0]); if(p==='/')p='/index.html'; let f=path.join(ROOT,p)
   if(!fs.existsSync(f)||fs.statSync(f).isDirectory()){ if(fs.existsSync(f+'.html')) f=f+'.html'; else if(fs.existsSync(path.join(f,'index.html'))) f=path.join(f,'index.html'); else {res.writeHead(404);return res.end('nf')} }
   const ext=path.extname(f); const t={'.html':'text/html','.js':'text/javascript','.css':'text/css'}[ext]||'application/octet-stream'
   res.writeHead(200,{'content-type':t}); fs.createReadStream(f).pipe(res)})
  await new Promise(r=>srv.listen(6170,r)); B='http://127.0.0.1:6170'
} else B='https://minamagdy428.github.io'
const br=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']})
const ctx=await br.newContext({viewport:{width:390,height:844},deviceScaleFactor:2,isMobile:true,hasTouch:true,locale:'ar-EG'}); const p=await ctx.newPage(); p.setDefaultTimeout(20000)
await p.goto(B+'/',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1500)
await p.fill('input[autocomplete="username"]','minafoodics@gmail.com'); await p.fill('input[autocomplete="current-password"]','King@2026')
await p.click('button[type="submit"]'); await p.waitForTimeout(2600)
// simulate an iPhone status bar so the safe-area padding is visible in the shot
await p.evaluate(()=>document.documentElement.style.setProperty('--safe-top','47px'))
for(const [name,url] of [['settings','/settings'],['dashboard','/dashboard'],['pos','/pos'],['orders','/orders'],['products','/products']]){
  await p.goto(B+url,{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1200)
  await p.evaluate(()=>document.documentElement.style.setProperty('--safe-top','47px')); await p.waitForTimeout(1200)
  const overflow=await p.evaluate(()=>({docW:document.documentElement.scrollWidth, winW:window.innerWidth}))
  console.log(name,'scrollWidth',overflow.docW,'window',overflow.winW, overflow.docW>overflow.winW+2?'OVERFLOW':'ok')
  await p.screenshot({path:`/downloads/kp-mob-${TAG}-${name}.png`})
}
await br.close(); if(srv) srv.close()
