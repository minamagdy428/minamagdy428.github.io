import http from 'http'; import fs from 'fs'; import path from 'path'
import { chromium } from 'playwright-core'
const ROOT='/workspace/mina-king-pos/out'
const srv=http.createServer((req,res)=>{let p=decodeURIComponent(req.url.split('?')[0]); if(p==='/')p='/index.html'; let f=path.join(ROOT,p)
 if(!fs.existsSync(f)||fs.statSync(f).isDirectory()){ if(fs.existsSync(f+'.html')) f=f+'.html'; else if(fs.existsSync(path.join(f,'index.html'))) f=path.join(f,'index.html'); else {res.writeHead(404);return res.end('nf')} }
 const ext=path.extname(f); const t={'.html':'text/html','.js':'text/javascript','.css':'text/css'}[ext]||'application/octet-stream'
 res.writeHead(200,{'content-type':t}); fs.createReadStream(f).pipe(res)})
await new Promise(r=>srv.listen(6153,r))
const B='http://127.0.0.1:6153'
const br=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']})
const PW='KingSync@2026x'
const p=await (await br.newContext({viewport:{width:1440,height:1000},locale:'ar-EG'})).newPage(); p.setDefaultTimeout(20000)
const txt=()=>p.locator('body').innerText().then(t=>t.replace(/\s+/g,' '))
await p.goto(B+'/',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1200)
await p.fill('input[autocomplete="username"]','minafoodics@gmail.com'); await p.fill('input[autocomplete="current-password"]','King@2026')
await p.click('button[type="submit"]'); await p.waitForTimeout(2400)
const card=async()=>{ await p.goto(B+'/settings',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(2000)
  await p.locator('button').filter({hasText:'البيانات'}).first().click({force:true}); await p.waitForTimeout(1400)
  return p.locator('div.card-pad').filter({hasText:'المزامنة السحابية'}).first() }
let c=await card()
await c.locator('input').nth(0).fill('synctest.b@minakingpos.app'); await c.locator('input[type="password"]').fill(PW)
await c.locator('button').filter({hasText:'دخول ومزامنة'}).first().click({force:true}); await p.waitForTimeout(8000)
c=await card(); await c.locator('button').filter({hasText:'زامن الآن'}).first().click({force:true}); await p.waitForTimeout(6000)
// cashier tries to change business settings
await p.goto(B+'/settings',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(2000)
await p.locator('main input.input').first().fill('محاولة كاشير تغيير الاسم')
await p.locator('button').filter({hasText:'حفظ بيانات البيزنس'}).first().click({force:true}); await p.waitForTimeout(2500)
c=await card(); await c.locator('button').filter({hasText:'زامن الآن'}).first().click({force:true}); await p.waitForTimeout(7000)
c=await card()
const t=await c.innerText()
console.log('CARD:', t.replace(/\s+/g,' ').slice(0,200))
console.log('DENIED:', /row-level security|permission denied|policy/i.test(t))
await p.screenshot({path:'/downloads/kp-perm-denied.png'})
await br.close(); srv.close()
