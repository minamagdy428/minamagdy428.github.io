import http from 'http'; import fs from 'fs'; import path from 'path'
import { chromium } from 'playwright-core'
const ROOT='/workspace/mina-king-pos/out'
const srv=http.createServer((req,res)=>{let p=decodeURIComponent(req.url.split('?')[0]); if(p==='/')p='/index.html'; let f=path.join(ROOT,p)
 if(!fs.existsSync(f)||fs.statSync(f).isDirectory()){ if(fs.existsSync(f+'.html')) f=f+'.html'; else if(fs.existsSync(path.join(f,'index.html'))) f=path.join(f,'index.html'); else {res.writeHead(404);return res.end('nf')} }
 const ext=path.extname(f); const t={'.html':'text/html','.js':'text/javascript','.css':'text/css'}[ext]||'application/octet-stream'
 res.writeHead(200,{'content-type':t}); fs.createReadStream(f).pipe(res)})
await new Promise(r=>srv.listen(6192,r))
const B='http://127.0.0.1:6192'
const br=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']})
// desktop: platform branding page
const p=await (await br.newContext({viewport:{width:1440,height:1000},locale:'ar-EG'})).newPage(); p.setDefaultTimeout(20000)
await p.goto(B+'/',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1400)
await p.fill('input[autocomplete="username"]','minafoodics@gmail.com'); await p.fill('input[autocomplete="current-password"]','King@2026')
await p.click('button[type="submit"]'); await p.waitForTimeout(2800)
console.log('theme after login:', await p.evaluate(()=>document.documentElement.dataset.theme+'/'+document.documentElement.dataset.accent))
await p.goto(B+'/admin',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(2500)
await p.locator('button').filter({hasText:'هوية المنصة'}).first().click({force:true}); await p.waitForTimeout(1200)
await p.locator('main input.input').first().fill('King POS'); await p.waitForTimeout(900)
console.log('brandName:', await p.evaluate(()=>new Promise(r=>{const q=indexedDB.open('kingpos');q.onsuccess=()=>{const g=q.result.transaction('kv','readonly').objectStore('kv').get('mkp.data.v1');g.onsuccess=()=>r(g.result.platform.brandName)}})))
await p.screenshot({path:'/downloads/kp-platform-brand.png'})
// mobile: audit page filters
const m=await (await br.newContext({viewport:{width:390,height:844},deviceScaleFactor:2,isMobile:true,hasTouch:true,locale:'ar-EG'})).newPage(); m.setDefaultTimeout(20000)
await m.goto(B+'/',{waitUntil:'domcontentloaded'}); await m.waitForTimeout(1400)
await m.fill('input[autocomplete="username"]','minafoodics@gmail.com'); await m.fill('input[autocomplete="current-password"]','King@2026')
await m.click('button[type="submit"]'); await m.waitForTimeout(2800)
await m.evaluate(()=>document.documentElement.style.setProperty('--safe-top','47px'))
await m.goto(B+'/audit',{waitUntil:'domcontentloaded'}); await m.waitForTimeout(2200)
await m.evaluate(()=>document.documentElement.style.setProperty('--safe-top','47px')); await m.waitForTimeout(600)
const ov=await m.evaluate(()=>({doc:document.documentElement.scrollWidth,win:window.innerWidth}))
console.log('audit mobile overflow:', JSON.stringify(ov))
await m.screenshot({path:'/downloads/kp-audit-mobile.png'})
await m.goto(B+'/dashboard',{waitUntil:'domcontentloaded'}); await m.waitForTimeout(1800)
await m.evaluate(()=>document.documentElement.style.setProperty('--safe-top','47px')); await m.waitForTimeout(500)
await m.screenshot({path:'/downloads/kp-light-blue-dashboard.png'})
await br.close(); srv.close()
