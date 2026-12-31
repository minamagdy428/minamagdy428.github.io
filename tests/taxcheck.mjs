import http from 'http'; import fs from 'fs'; import path from 'path'
import { chromium } from 'playwright-core'
const ROOT='/workspace/mina-king-pos/out'
const srv=http.createServer((req,res)=>{let p=decodeURIComponent(req.url.split('?')[0]); if(p==='/')p='/index.html'; let f=path.join(ROOT,p)
 if(!fs.existsSync(f)||fs.statSync(f).isDirectory()){ if(fs.existsSync(f+'.html')) f=f+'.html'; else if(fs.existsSync(path.join(f,'index.html'))) f=path.join(f,'index.html'); else {res.writeHead(404);return res.end('nf')} }
 const ext=path.extname(f); const t={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.png':'image/png','.svg':'image/svg+xml','.ico':'image/x-icon','.json':'application/json','.webmanifest':'application/manifest+json'}[ext]||'application/octet-stream'
 res.writeHead(200,{'content-type':t}); fs.createReadStream(f).pipe(res)})
await new Promise(r=>srv.listen(6133,r))
const B='http://127.0.0.1:6133'
const br=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']})
const p=await (await br.newContext({viewport:{width:1440,height:1000},locale:'ar-EG'})).newPage(); p.setDefaultTimeout(15000)
await p.goto(B+'/',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1200)
await p.fill('input[autocomplete="username"]','minafoodics@gmail.com'); await p.fill('input[autocomplete="current-password"]','King@2026')
await p.click('button[type="submit"]'); await p.waitForTimeout(2600)

async function modalTexts(){ const t=(await p.locator('body').innerText()).replace(/\s+/g,' ')
  return {before:t.match(/قبل الضريبة[^0-9]*[0-9.,]+/)?.[0], tax:t.match(/الضريبة[^\n]{0,40}?[0-9.,]+\s*(?:ر\.س|ر\.س\.)?/)?.[0], total:t.match(/الإجمالي[^0-9]*[0-9.,]+/)?.[0]} }

async function shot(name){
  await p.goto(B+'/pos',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(2500)
  const item=p.locator('button').filter({hasText:'حمص بالطحينة'}).last()
  await item.click({force:true}); await p.waitForTimeout(1000)
  await p.locator('button').filter({hasText:'الدفع'}).last().click({force:true}); await p.waitForTimeout(1400)
  console.log(name, JSON.stringify(await modalTexts()))
  await p.screenshot({path:`/downloads/${name}.png`})
  const c=p.locator('button').filter({hasText:'إلغاء'}).first(); if(await c.count()) await c.click({force:true}).catch(()=>{})
  await p.waitForTimeout(500)
}
await shot('kp-tax-inclusive')   // current default: prices include tax
// switch to exclusive
await p.goto(B+'/settings',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(2000)
await p.selectOption('select', 'exclusive').catch(async()=>{ const s=p.locator('select').filter({has: p.locator('option', {hasText:'غير مضمّنة'})}).first(); await s.selectOption({label:/غير/}).catch(()=>{}) })
await p.locator('button').filter({hasText:/حفظ|حفظ الإعدادات/}).last().click({force:true}); await p.waitForTimeout(1800)
await shot('kp-tax-exclusive')
await br.close(); srv.close()
