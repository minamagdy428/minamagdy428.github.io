import http from 'http'; import fs from 'fs'; import path from 'path'
import { chromium } from 'playwright-core'
const ROOT='/workspace/mina-king-pos/out'
const srv=http.createServer((req,res)=>{let p=decodeURIComponent(req.url.split('?')[0]); if(p==='/')p='/index.html'; let f=path.join(ROOT,p)
 if(!fs.existsSync(f)||fs.statSync(f).isDirectory()){ if(fs.existsSync(f+'.html')) f=f+'.html'; else if(fs.existsSync(path.join(f,'index.html'))) f=path.join(f,'index.html'); else {res.writeHead(404);return res.end('nf')} }
 const ext=path.extname(f); const t={'.html':'text/html','.js':'text/javascript','.css':'text/css'}[ext]||'application/octet-stream'
 res.writeHead(200,{'content-type':t}); fs.createReadStream(f).pipe(res)})
await new Promise(r=>srv.listen(6150,r))
const B=process.argv[3] || 'http://127.0.0.1:6150'
const br=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']})
const PW='KingSync@2026x'
const NEWNAME='مطعم المزامنة الفا ' + process.argv[2]
async function login(p){ await p.goto(B+'/',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1200)
  await p.fill('input[autocomplete="username"]','minafoodics@gmail.com'); await p.fill('input[autocomplete="current-password"]','King@2026')
  await p.click('button[type="submit"]'); await p.waitForTimeout(2400) }
const txt=p=>p.locator('body').innerText().then(t=>t.replace(/\s+/g,' '))
async function card(p){ await p.goto(B+'/settings',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(2000)
  await p.locator('button').filter({hasText:'البيانات'}).first().click({force:true}); await p.waitForTimeout(1400)
  return p.locator('div.card-pad').filter({hasText:'المزامنة السحابية'}).first() }

// ---- A ----
const ctxA=await br.newContext({viewport:{width:1440,height:1000},locale:'ar-EG'}); const A=await ctxA.newPage(); A.setDefaultTimeout(20000)
await login(A)
let c=await card(A)
await c.locator('input').nth(0).fill('synctest.a@minakingpos.app'); await c.locator('input[type="password"]').fill(PW)
await c.locator('button').filter({hasText:'دخول ومزامنة'}).first().click({force:true}); await A.waitForTimeout(7000)
c=await card(A); console.log('A CLOUD:', (await c.innerText()).replace(/\s+/g,' ').slice(0,150))
// rename business with the exact save button
await A.goto(B+'/settings',{waitUntil:'domcontentloaded'}); await A.waitForTimeout(2000)
await A.locator('main input.input').first().fill(NEWNAME)
await A.locator('button').filter({hasText:'حفظ بيانات البيزنس'}).first().click({force:true}); await A.waitForTimeout(1200)
console.log('A banner shows new name:', (await txt(A)).includes('MK-1001 — '+NEWNAME))
await A.waitForTimeout(5000)   // debounce push
c=await card(A)
await c.locator('button').filter({hasText:'زامن الآن'}).first().click({force:true}); await A.waitForTimeout(7000)
c=await card(A); console.log('A AFTER SYNC:', (await c.innerText()).replace(/\s+/g,' ').slice(0,150))
await A.screenshot({path:'/downloads/kp-sync-A.png'})

// ---- B ----
const ctxB=await br.newContext({viewport:{width:1440,height:1000},locale:'ar-EG'}); const P=await ctxB.newPage(); P.setDefaultTimeout(20000)
await login(P)
console.log('B name before sync:', (await txt(P)).includes(NEWNAME))
c=await card(P)
await c.locator('input').nth(0).fill('synctest.b@minakingpos.app'); await c.locator('input[type="password"]').fill(PW)
await c.locator('button').filter({hasText:'دخول ومزامنة'}).first().click({force:true}); await P.waitForTimeout(8000)
c=await card(P)
await c.locator('button').filter({hasText:'زامن الآن'}).first().click({force:true}); await P.waitForTimeout(8000)
c=await card(P); console.log('B CLOUD:', (await c.innerText()).replace(/\s+/g,' ').slice(0,150))
await P.goto(B+'/dashboard',{waitUntil:'domcontentloaded'}); await P.waitForTimeout(2500)
const t=await txt(P)
console.log('B sees A name after sync:', t.includes(NEWNAME))
await P.screenshot({path:'/downloads/kp-sync-B.png'})
await br.close(); srv.close()
