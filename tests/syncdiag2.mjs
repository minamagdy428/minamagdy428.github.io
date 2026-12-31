import http from 'http'; import fs from 'fs'; import path from 'path'
import { chromium } from 'playwright-core'
const ROOT='/workspace/mina-king-pos/out'
const srv=http.createServer((req,res)=>{let p=decodeURIComponent(req.url.split('?')[0]); if(p==='/')p='/index.html'; let f=path.join(ROOT,p)
 if(!fs.existsSync(f)||fs.statSync(f).isDirectory()){ if(fs.existsSync(f+'.html')) f=f+'.html'; else if(fs.existsSync(path.join(f,'index.html'))) f=path.join(f,'index.html'); else {res.writeHead(404);return res.end('nf')} }
 const ext=path.extname(f); const t={'.html':'text/html','.js':'text/javascript','.css':'text/css'}[ext]||'application/octet-stream'
 res.writeHead(200,{'content-type':t}); fs.createReadStream(f).pipe(res)})
await new Promise(r=>srv.listen(6144,r))
const B='http://127.0.0.1:6144'
const br=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']})
const PW='KingSync@2026x', CODE=process.argv[2]||''
const ctx=await br.newContext({viewport:{width:1440,height:1000},locale:'ar-EG'}); const p=await ctx.newPage(); p.setDefaultTimeout(20000)
await p.goto(B+'/',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1200)
await p.fill('input[autocomplete="username"]','minafoodics@gmail.com'); await p.fill('input[autocomplete="current-password"]','King@2026')
await p.click('button[type="submit"]'); await p.waitForTimeout(2400)
const card=async()=>{ await p.goto(B+'/settings',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(2000)
  await p.locator('button').filter({hasText:'البيانات'}).first().click({force:true}); await p.waitForTimeout(1400)
  return p.locator('div.card-pad').filter({hasText:'المزامنة السحابية'}).first() }
let c=await card()
await c.locator('input').nth(0).fill('synctest.b@minakingpos.app'); await c.locator('input[type="password"]').fill(PW)
await c.locator('button').filter({hasText:'دخول ومزامنة'}).first().click({force:true}); await p.waitForTimeout(7000)
c=await card(); console.log('AFTER SIGNIN:', (await c.innerText()).replace(/\s+/g,' ').slice(0,260))
if(CODE){
  const ci=c.locator('input[placeholder="XXXX-XXXX"]')
  console.log('code field count:', await ci.count())
  if(await ci.count()){ await ci.fill(CODE); await c.locator('button').filter({hasText:'انضم'}).first().click({force:true}); await p.waitForTimeout(6000)
    c=await card(); console.log('AFTER JOIN:', (await c.innerText()).replace(/\s+/g,' ').slice(0,260)) }
}
c=await card()
await c.locator('button').filter({hasText:'زامن الآن'}).first().click({force:true}); await p.waitForTimeout(9000)
c=await card(); console.log('AFTER SYNC:', (await c.innerText()).replace(/\s+/g,' ').slice(0,300))
await p.screenshot({path:'/downloads/kp-sync-B.png'})
await p.goto(B+'/settings',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(2500)
const t=(await p.locator('body').innerText()).replace(/\s+/g,' ')
console.log('B business name has ALPHA:', /مطعم المزامنة/.test(t))
await br.close(); srv.close()
