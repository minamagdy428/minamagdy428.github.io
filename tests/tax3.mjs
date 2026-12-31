import http from 'http'; import fs from 'fs'; import path from 'path'
import { chromium } from 'playwright-core'
const ROOT='/workspace/mina-king-pos/out'
const srv=http.createServer((req,res)=>{let p=decodeURIComponent(req.url.split('?')[0]); if(p==='/')p='/index.html'; let f=path.join(ROOT,p)
 if(!fs.existsSync(f)||fs.statSync(f).isDirectory()){ if(fs.existsSync(f+'.html')) f=f+'.html'; else if(fs.existsSync(path.join(f,'index.html'))) f=path.join(f,'index.html'); else {res.writeHead(404);return res.end('nf')} }
 const ext=path.extname(f); const t={'.html':'text/html','.js':'text/javascript','.css':'text/css'}[ext]||'application/octet-stream'
 res.writeHead(200,{'content-type':t}); fs.createReadStream(f).pipe(res)})
await new Promise(r=>srv.listen(6160,r))
const B='http://127.0.0.1:6160'
const br=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']})
const ctx=await br.newContext({viewport:{width:1440,height:1000},locale:'ar-EG'}); const p=await ctx.newPage(); p.setDefaultTimeout(18000)
await p.goto(B+'/',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1200)
await p.fill('input[autocomplete="username"]','minafoodics@gmail.com'); await p.fill('input[autocomplete="current-password"]','King@2026')
await p.click('button[type="submit"]'); await p.waitForTimeout(2400)

async function setMode(mode){
  await p.goto(B+'/settings',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(2200)
  const sel=p.locator('select').filter({has:p.locator('option[value="none"]')}).first()
  await sel.selectOption(mode); await p.waitForTimeout(400)
  const rate=p.locator('input[type="number"]').first()
  if(await rate.isEnabled()){ await rate.fill('15'); }
  await p.locator('button').filter({hasText:'حفظ بيانات البيزنس'}).first().click({force:true}); await p.waitForTimeout(1800)
  return (await p.locator('body').innerText()).replace(/\s+/g,' ')
}
async function posShot(name){
  await p.goto(B+'/pos',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(2500)
  await p.locator('button').filter({hasText:'حمص بالطحينة'}).last().click({force:true}); await p.waitForTimeout(900)
  await p.locator('button').filter({hasText:'الدفع'}).last().click({force:true}); await p.waitForTimeout(1300)
  const t=(await p.locator('body').innerText()).replace(/\s+/g,' ')
  const grab=re=>t.match(re)?.[0]||'-'
  console.log(name, '| before:', grab(/قبل الضريبة[^0-9]*[0-9.,]+/), '| tax:', grab(/الضريبة 15%[^0-9]*[0-9.,]+/), '| total:', grab(/الإجمالي[^0-9]*[0-9.,]+/))
  await p.screenshot({path:`/downloads/${name}.png`})
  const c=p.locator('button').filter({hasText:'رجوع'}).first(); if(await c.count()) await c.click({force:true}).catch(()=>{})
}

let t=await setMode('none'); console.log('settings none hint:', /مفيش ضريبة: السعر/.test(t))
await posShot('kp-tax-none')
t=await setMode('inclusive'); console.log('settings inclusive hint:', /السعر شامل/.test(t))
await posShot('kp-tax-inclusive15')
t=await setMode('exclusive'); console.log('settings exclusive hint:', /السعر غير شامل/.test(t))
await posShot('kp-tax-exclusive15')
await p.goto(B+'/settings',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(2000)
await p.screenshot({path:'/downloads/kp-tax-settings.png'})
await br.close(); srv.close()
