import http from 'http'; import fs from 'fs'; import path from 'path'
import { chromium } from 'playwright-core'
const ROOT='/workspace/mina-king-pos/out'
const srv=http.createServer((req,res)=>{let p=decodeURIComponent(req.url.split('?')[0]); if(p==='/')p='/index.html'; let f=path.join(ROOT,p)
 if(!fs.existsSync(f)||fs.statSync(f).isDirectory()){ if(fs.existsSync(f+'.html')) f=f+'.html'; else if(fs.existsSync(path.join(f,'index.html'))) f=path.join(f,'index.html'); else {res.writeHead(404);return res.end('nf')} }
 const ext=path.extname(f); const t={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.png':'image/png','.svg':'image/svg+xml','.ico':'image/x-icon','.json':'application/json','.webmanifest':'application/manifest+json'}[ext]||'application/octet-stream'
 res.writeHead(200,{'content-type':t}); fs.createReadStream(f).pipe(res)})
await new Promise(r=>srv.listen(6142,r))
const B='http://127.0.0.1:6142'
const br=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']})
const EMAIL_A='synctest.a@minakingpos.app', EMAIL_B='synctest.b@minakingpos.app', PW='KingSync@2026x'
const NEWNAME='مطعم المزامنة — جهاز ألفا'

const txt=p=>p.locator('body').innerText().then(t=>t.replace(/\s+/g,' '))
async function login(p){ await p.goto(B+'/',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1200)
  await p.fill('input[autocomplete="username"]','minafoodics@gmail.com'); await p.fill('input[autocomplete="current-password"]','King@2026')
  await p.click('button[type="submit"]'); await p.waitForTimeout(2400) }
async function dataCard(p){ await p.goto(B+'/settings',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(2200)
  await p.locator('button').filter({hasText:'البيانات'}).first().click({force:true}); await p.waitForTimeout(1400)
  return p.locator('div.card-pad').filter({hasText:'المزامنة السحابية'}).first() }
async function cloudLogin(p,email){
  const c=await dataCard(p)
  await c.locator('input').nth(0).fill(email); await c.locator('input[type="password"]').fill(PW)
  await c.locator('button').filter({hasText:'دخول ومزامنة'}).first().click({force:true}); await p.waitForTimeout(6000)
  const t=await txt(p); console.log(email,'signin:', t.match(/(تم تسجيل الدخول[^·]{0,50}|الدخول فشل[^·]{0,110})/)?.[0])
}
async function join(p,code){ const c=await dataCard(p)
  const ci=c.locator('input[placeholder="XXXX-XXXX"]')
  if(await ci.count()){ await ci.fill(code); await c.locator('button').filter({hasText:'انضم'}).first().click({force:true}); await p.waitForTimeout(5000)
    console.log('join:', (await txt(p)).match(/انضممت[^·]{0,30}|الكود مش صح/)?.[0]) }
  else console.log('join: no code field (already member?)') }
async function syncNow(p){ const c=await dataCard(p)
  await c.locator('button').filter({hasText:'زامن الآن'}).first().click({force:true}); await p.waitForTimeout(8000)
  const t=await txt(p); console.log('sync:', t.match(/تمت المزامنة[^·]{0,30}|المزامنة فشلت[^·]{0,120}/)?.[0]) }

// ---- device A ----
const ctxA=await br.newContext({viewport:{width:1440,height:1000},locale:'ar-EG'}); const A=await ctxA.newPage(); A.setDefaultTimeout(20000)
await login(A); await cloudLogin(A,EMAIL_A)
const codeMap=await A.evaluate(()=>{try{return JSON.parse(localStorage.getItem('mkp-claim-code')||'{}')}catch{return {}}})
const CODE=Object.values(codeMap)[0]||''
console.log('A claim code:', CODE)
await join(A,CODE)
// change the business name on A only
await A.goto(B+'/settings',{waitUntil:'domcontentloaded'}); await A.waitForTimeout(2200)
const nameInput=A.locator('input.input').first()
await nameInput.fill(NEWNAME)
await A.locator('button').filter({hasText:/حفظ/}).first().click({force:true}); await A.waitForTimeout(1800)
console.log('A name saved:', new RegExp(NEWNAME.slice(0,12)).test(await txt(A)))
await syncNow(A)
await A.screenshot({path:'/downloads/kp-sync-A.png'})

// ---- device B (fresh storage) ----
const ctxB=await br.newContext({viewport:{width:1440,height:1000},locale:'ar-EG'}); const P=await ctxB.newPage(); P.setDefaultTimeout(20000)
await login(P)
console.log('B name before sync:', (await txt(P)).includes(NEWNAME))
await cloudLogin(P,EMAIL_B); await join(P,CODE); await syncNow(P)
await P.goto(B+'/settings',{waitUntil:'domcontentloaded'}); await P.waitForTimeout(2500)
const bTxt=await txt(P)
console.log('B sees A business name after sync:', bTxt.includes(NEWNAME))
await P.screenshot({path:'/downloads/kp-sync-B.png'})
await br.close(); srv.close()
