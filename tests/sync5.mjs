import http from 'http'; import fs from 'fs'; import path from 'path'
import { chromium } from 'playwright-core'
const ROOT='/workspace/mina-king-pos/out'
const srv=http.createServer((req,res)=>{let p=decodeURIComponent(req.url.split('?')[0]); if(p==='/')p='/index.html'; let f=path.join(ROOT,p)
 if(!fs.existsSync(f)||fs.statSync(f).isDirectory()){ if(fs.existsSync(f+'.html')) f=f+'.html'; else if(fs.existsSync(path.join(f,'index.html'))) f=path.join(f,'index.html'); else {res.writeHead(404);return res.end('nf')} }
 const ext=path.extname(f); const t={'.html':'text/html','.js':'text/javascript','.css':'text/css'}[ext]||'application/octet-stream'
 res.writeHead(200,{'content-type':t}); fs.createReadStream(f).pipe(res)})
await new Promise(r=>srv.listen(6151,r))
const B='http://127.0.0.1:6151'
const br=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']})
const PW='KingSync@2026x'
const txt=p=>p.locator('body').innerText().then(t=>t.replace(/\s+/g,' '))
async function login(p){ await p.goto(B+'/',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1200)
  await p.fill('input[autocomplete="username"]','minafoodics@gmail.com'); await p.fill('input[autocomplete="current-password"]','King@2026')
  await p.click('button[type="submit"]'); await p.waitForTimeout(2400) }
async function card(p){ await p.goto(B+'/settings',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(2000)
  await p.locator('button').filter({hasText:'البيانات'}).first().click({force:true}); await p.waitForTimeout(1400)
  return p.locator('div.card-pad').filter({hasText:'المزامنة السحابية'}).first() }
async function cloudSignIn(p,email){ const c=await card(p)
  await c.locator('input').nth(0).fill(email); await c.locator('input[type="password"]').fill(PW)
  await c.locator('button').filter({hasText:'دخول ومزامنة'}).first().click({force:true}); await p.waitForTimeout(8000)
  const c2=await card(p); return (await c2.innerText()).replace(/\s+/g,' ') }
async function syncNow(p){ const c=await card(p)
  await c.locator('button').filter({hasText:'زامن الآن'}).first().click({force:true}); await p.waitForTimeout(8000)
  const c2=await card(p); return (await c2.innerText()).replace(/\s+/g,' ') }
async function saleCount(p){ await p.goto(B+'/orders',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(2500)
  const t=await txt(p); const m=t.match(/\((\d+)\)/g); return {n:m?m.slice(0,4):[], text:t.slice(0,0)} }

// ---- A: make a sale ----
const ctxA=await br.newContext({viewport:{width:1440,height:1000},locale:'ar-EG'}); const A=await ctxA.newPage(); A.setDefaultTimeout(20000)
await login(A)
console.log('A cloud:', (await cloudSignIn(A,'synctest.a@minakingpos.app')).slice(0,120))
const before=await saleCount(A); console.log('A orders chips before:', JSON.stringify(before.n))
await A.goto(B+'/pos',{waitUntil:'domcontentloaded'}); await A.waitForTimeout(2500)
await A.locator('button').filter({hasText:'حمص بالطحينة'}).last().click({force:true}); await A.waitForTimeout(1000)
await A.locator('button').filter({hasText:'الدفع'}).last().click({force:true}); await A.waitForTimeout(1400)
await A.locator('button').filter({hasText:'تأكيد الدفع'}).last().click({force:true}); await A.waitForTimeout(3000)
console.log('A sale done, toast:', (await txt(A)).match(/تم[^·]{0,40}الدفع|تم الحفظ|الفاتورة/)?.[0])
const after=await saleCount(A); console.log('A orders chips after:', JSON.stringify(after.n))
await A.waitForTimeout(4000)
console.log('A sync:', (await syncNow(A)).slice(0,120))
await A.screenshot({path:'/downloads/kp-sync-A.png'})

// ---- B ----
const ctxB=await br.newContext({viewport:{width:1440,height:1000},locale:'ar-EG'}); const P=await ctxB.newPage(); P.setDefaultTimeout(20000)
await login(P)
const bBefore=await saleCount(P); console.log('B orders chips before:', JSON.stringify(bBefore.n))
console.log('B cloud:', (await cloudSignIn(P,'synctest.b@minakingpos.app')).slice(0,120))
console.log('B sync:', (await syncNow(P)).slice(0,140))
const bAfter=await saleCount(P); console.log('B orders chips after:', JSON.stringify(bAfter.n))
await P.screenshot({path:'/downloads/kp-sync-B.png'})
await br.close(); srv.close()
