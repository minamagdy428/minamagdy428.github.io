import http from 'http'; import fs from 'fs'; import path from 'path'
import { chromium } from 'playwright-core'
const ROOT='/workspace/mina-king-pos/out'
const srv=http.createServer((req,res)=>{let p=decodeURIComponent(req.url.split('?')[0]); if(p==='/')p='/index.html'; let f=path.join(ROOT,p)
 if(!fs.existsSync(f)||fs.statSync(f).isDirectory()){ if(fs.existsSync(f+'.html')) f=f+'.html'; else if(fs.existsSync(path.join(f,'index.html'))) f=path.join(f,'index.html'); else {res.writeHead(404);return res.end('nf')} }
 const ext=path.extname(f); const t={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.png':'image/png','.svg':'image/svg+xml','.ico':'image/x-icon','.json':'application/json','.webmanifest':'application/manifest+json'}[ext]||'application/octet-stream'
 res.writeHead(200,{'content-type':t}); fs.createReadStream(f).pipe(res)})
await new Promise(r=>srv.listen(6141,r))
const B='http://127.0.0.1:6141'
const br=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']})
const EMAIL_A='synctest.a@minakingpos.app', EMAIL_B='synctest.b@minakingpos.app', PW='KingSync@2026x'
const TAG='منتج مزامنة ألفا ٩٩'

async function login(p){
  await p.goto(B+'/',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1200)
  await p.fill('input[autocomplete="username"]','minafoodics@gmail.com'); await p.fill('input[autocomplete="current-password"]','King@2026')
  await p.click('button[type="submit"]'); await p.waitForTimeout(2400)
}
async function addProduct(p,name){
  return p.evaluate((nm)=>new Promise((r,j)=>{
    const q=indexedDB.open('kingpos')
    q.onsuccess=()=>{const db=q.result; const g=db.transaction('kv','readonly').objectStore('kv').get('mkp.data.v1')
      g.onsuccess=()=>{const d=g.result; const bid=d.businesses[0].id
        d.products=d.products||[]
        d.products.push({id:'p_sync_'+Date.now(),businessId:bid,kind:'product',name:nm,price:12,cost:5,stock:10,trackStock:false,lowStock:2,sku:'SYNC99',active:true,modifierGroupIds:[]})
        const tx=db.transaction('kv','readwrite'); tx.objectStore('kv').put(d,'mkp.data.v1'); tx.oncomplete=()=>r(true); tx.onerror=()=>j('tx err')}
      g.onerror=()=>j('get err')}
    q.onerror=()=>j('open err')} ), name)
}
async function syncCard(p){
  await p.goto(B+'/settings',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(2200)
  await p.locator('button').filter({hasText:'البيانات'}).first().click({force:true}); await p.waitForTimeout(1500)
  const card=p.locator('div.card-pad').filter({hasText:'المزامنة السحابية'}).first()
  return card
}
function toasts(p){ return p.locator('body').innerText().then(t=>t.replace(/\s+/g,' ')) }

// ---------- device A ----------
const ctxA=await br.newContext({viewport:{width:1440,height:1000},locale:'ar-EG'})
const A=await ctxA.newPage(); A.setDefaultTimeout(20000); await login(A)
await addProduct(A,TAG)
let card=await syncCard(A)
await card.locator('input').nth(0).fill(EMAIL_A)
await card.locator('input[type="password"]').fill(PW)
await card.locator('button').filter({hasText:'حساب جديد'}).first().click({force:true}); await A.waitForTimeout(6000)
let t=await toasts(A)
console.log('A signup toast:', t.match(/(اتعمل الحساب[^·]{0,70}|إنشاء الحساب فشل[^·]{0,110})/)?.[0])
const codeMap=await A.evaluate(()=>{try{return JSON.parse(localStorage.getItem('mkp-claim-code')||'{}')}catch{return {}}})
const joinCode=Object.values(codeMap)[0]||''
console.log('A join code:', joinCode)
await A.screenshot({path:'/downloads/kp-sync-A.png',fullPage:false})

// ---------- device B (fresh storage = second device) ----------
const ctxB=await br.newContext({viewport:{width:1440,height:1000},locale:'ar-EG'})
const P=await ctxB.newPage(); P.setDefaultTimeout(20000); await login(P)
card=await syncCard(P)
await card.locator('input').nth(0).fill(EMAIL_B)
await card.locator('input[type="password"]').fill(PW)
await card.locator('button').filter({hasText:'حساب جديد'}).first().click({force:true}); await P.waitForTimeout(6000)
t=await toasts(P)
console.log('B signup toast:', t.match(/(اتعمل الحساب[^·]{0,70}|إنشاء الحساب فشل[^·]{0,110})/)?.[0])
console.log('B asks for join code:', /كود الربط/.test(t))
card=await syncCard(P)
const codeInput=card.locator('input[placeholder="XXXX-XXXX"]')
if(await codeInput.count()){
  await codeInput.fill(joinCode)
  await card.locator('button').filter({hasText:'انضم'}).first().click({force:true}); await P.waitForTimeout(5000)
  console.log('B join toast:', (await toasts(P)).match(/انضممت[^·]{0,40}|الكود مش صح/)?.[0])
}
card=await syncCard(P)
await card.locator('button').filter({hasText:'زامن الآن'}).first().click({force:true}); await P.waitForTimeout(7000)
console.log('B sync toast:', (await toasts(P)).match(/تمت المزامنة[^·]{0,40}|المزامنة فشلت[^·]{0,110}/)?.[0])
await P.goto(B+'/products',{waitUntil:'domcontentloaded'}); await P.waitForTimeout(2500)
const hasTag=/منتج مزامنة ألفا/.test(await toasts(P))
console.log('B sees A product:', hasTag)
await P.screenshot({path:'/downloads/kp-sync-B.png'})
await br.close(); srv.close()
