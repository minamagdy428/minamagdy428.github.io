import http from 'http'; import fs from 'fs'; import path from 'path'
import { chromium } from 'playwright-core'
const ROOT='/workspace/mina-king-pos/out'
const srv=http.createServer((req,res)=>{let p=decodeURIComponent(req.url.split('?')[0]); if(p==='/')p='/index.html'; let f=path.join(ROOT,p)
 if(!fs.existsSync(f)||fs.statSync(f).isDirectory()){ if(fs.existsSync(f+'.html')) f=f+'.html'; else if(fs.existsSync(path.join(f,'index.html'))) f=path.join(f,'index.html'); else {res.writeHead(404);return res.end('nf')} }
 const ext=path.extname(f); const t={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.png':'image/png','.svg':'image/svg+xml','.ico':'image/x-icon','.json':'application/json','.webmanifest':'application/manifest+json'}[ext]||'application/octet-stream'
 res.writeHead(200,{'content-type':t}); fs.createReadStream(f).pipe(res)})
await new Promise(r=>srv.listen(6128,r))
const B='http://127.0.0.1:6128'
const br=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']})
const ctx=await br.newContext({viewport:{width:390,height:844},locale:'ar-EG'})  // mobile check
const p=await ctx.newPage(); p.setDefaultTimeout(9000)
const errs=[]; p.on('pageerror',e=>errs.push(String(e).slice(0,140)))
await p.goto(B+'/demo',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(3000)
let t=(await p.locator('body').innerText()).replace(/\s+/g,' ')
console.log('url after demo:', p.url())
console.log('banner:', /وضع عرض/.test(t), '| exit btn:', /خروج من الديمو/.test(t))
console.log('dashboard loaded:', /لوحة التحكم/.test(t))
await p.screenshot({path:'/downloads/kp-demo-mobile.png'})
// cloud settings hidden
await p.goto(B+'/settings',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1500)
await p.getByRole('button',{name:'البيانات'}).first().click().catch(()=>{}); await p.waitForTimeout(800)
t=(await p.locator('body').innerText()).replace(/\s+/g,' ')
console.log('cloud card hidden in demo:', !/اربط مشروع سوبابيز/.test(t))
// make a change then verify demo data isolation
await p.goto(B+'/customers',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1500)
const before=await p.locator('table tbody tr').count()
console.log('customer rows:', before)
// exit demo -> should land on login and demo flag cleared
await p.goto(B+'/dashboard',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1200)
await p.getByRole('button',{name:/خروج من الديمو/}).click(); await p.waitForTimeout(1800)
console.log('after exit url:', p.url(), '| demo flag:', await p.evaluate(()=>localStorage.getItem('mkp-demo')))
console.log('errors:', errs)
await br.close(); srv.close()
