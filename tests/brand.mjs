import http from 'http'; import fs from 'fs'; import path from 'path'
import { chromium } from 'playwright-core'
const ROOT='/workspace/mina-king-pos/out'
const srv=http.createServer((req,res)=>{let p=decodeURIComponent(req.url.split('?')[0]); if(p==='/')p='/index.html'; let f=path.join(ROOT,p)
 if(!fs.existsSync(f)||fs.statSync(f).isDirectory()){ if(fs.existsSync(f+'.html')) f=f+'.html'; else if(fs.existsSync(path.join(f,'index.html'))) f=path.join(f,'index.html'); else {res.writeHead(404);return res.end('nf')} }
 const ext=path.extname(f); const t={'.html':'text/html','.js':'text/javascript','.css':'text/css'}[ext]||'application/octet-stream'
 res.writeHead(200,{'content-type':t}); fs.createReadStream(f).pipe(res)})
await new Promise(r=>srv.listen(6190,r))
const B='http://127.0.0.1:6190'
const br=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']})
const p=await (await br.newContext({viewport:{width:1440,height:1000},locale:'ar-EG'})).newPage(); p.setDefaultTimeout(20000)
await p.goto(B+'/',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1400)
await p.fill('input[autocomplete="username"]','minafoodics@gmail.com'); await p.fill('input[autocomplete="current-password"]','King@2026')
await p.click('button[type="submit"]'); await p.waitForTimeout(2600)
await p.goto(B+'/admin',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(2500)
console.log('url', p.url())
console.log('buttons:', JSON.stringify((await p.locator('button').allInnerTexts()).slice(0,25)))
await p.locator('button').filter({hasText:'هوية المنصة'}).first().click({force:true}); await p.waitForTimeout(1200)
// set platform name
const nameInput=p.locator('main input.input').first()
await nameInput.fill('King POS'); await p.waitForTimeout(800)
const val=await p.evaluate(()=>new Promise(r=>{const q=indexedDB.open('kingpos');q.onsuccess=()=>{const g=q.result.transaction('kv','readonly').objectStore('kv').get('mkp.data.v1');g.onsuccess=()=>r(g.result.platform.brandName)}}))
console.log('platform brandName saved:', val)
await p.screenshot({path:'/downloads/kp-platform-brand.png'})
await p.goto(B+'/settings',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1800)
await p.locator('button').filter({hasText:'الهوية والولوجو'}).first().click({force:true}); await p.waitForTimeout(1200)
await p.screenshot({path:'/downloads/kp-biz-identity.png'})
await br.close(); srv.close()
