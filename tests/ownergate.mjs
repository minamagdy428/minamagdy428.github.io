import http from 'http'; import fs from 'fs'; import path from 'path'
import { chromium } from 'playwright-core'
const ROOT='/workspace/mina-king-pos/out'
const srv=http.createServer((req,res)=>{let p=decodeURIComponent(req.url.split('?')[0]); if(p==='/')p='/index.html'; let f=path.join(ROOT,p)
 if(!fs.existsSync(f)||fs.statSync(f).isDirectory()){ if(fs.existsSync(f+'.html')) f=f+'.html'; else if(fs.existsSync(path.join(f,'index.html'))) f=path.join(f,'index.html'); else {res.writeHead(404);return res.end('nf')} }
 const ext=path.extname(f); const t={'.html':'text/html','.js':'text/javascript','.css':'text/css'}[ext]||'application/octet-stream'
 res.writeHead(200,{'content-type':t}); fs.createReadStream(f).pipe(res)})
await new Promise(r=>srv.listen(6196,r))
const B='http://127.0.0.1:6196'
const br=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']})
const txt=p=>p.locator('body').innerText().then(t=>t.replace(/\s+/g,' '))
// owner
const o=await (await br.newContext({viewport:{width:1440,height:1000},locale:'ar-EG'})).newPage(); o.setDefaultTimeout(20000)
await o.goto(B+'/',{waitUntil:'domcontentloaded'}); await o.waitForTimeout(1400)
await o.fill('input[autocomplete="username"]','minafoodics@gmail.com'); await o.fill('input[autocomplete="current-password"]','King@2026')
await o.click('button[type="submit"]'); await o.waitForTimeout(2600)
await o.goto(B+'/admin/identity',{waitUntil:'domcontentloaded'}); await o.waitForTimeout(2200)
console.log('owner sees identity page:', /اسم المنصة/.test(await txt(o)))
await o.screenshot({path:'/downloads/kp-identity-owner.png'})
// a cashier account (seeded staff)
const staff=await o.evaluate(()=>new Promise(r=>{
  const q=indexedDB.open('kingpos')
  q.onsuccess=()=>{
    const g=q.result.transaction('kv','readonly').objectStore('kv').get('mkp.data.v1')
    g.onsuccess=()=>{
      const u=g.result.users.find(x=>!x.isPlatformOwner&&x.role==='cashier')
      r(u?{email:u.email,password:u.password}:null)
    }
  }
}))

console.log('cashier account:', staff && staff.email)
if(staff){
  const c=await (await br.newContext({viewport:{width:1440,height:1000},locale:'ar-EG'})).newPage(); c.setDefaultTimeout(20000)
  await c.goto(B+'/',{waitUntil:'domcontentloaded'}); await c.waitForTimeout(1400)
  await c.fill('input[autocomplete="username"]',staff.email); await c.fill('input[autocomplete="current-password"]',staff.password)
  await c.click('button[type="submit"]'); await c.waitForTimeout(2600)
  console.log('cashier url after login:', c.url())
  await c.goto(B+'/admin/identity',{waitUntil:'domcontentloaded'}); await c.waitForTimeout(2200)
  const t=await txt(c)
  console.log('cashier blocked on /admin/identity:', /مش مسموح بالدخول/.test(t), '| url:', c.url())
  await c.screenshot({path:'/downloads/kp-identity-denied.png'})
}
await br.close(); srv.close()
