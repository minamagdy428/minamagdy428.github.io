import http from 'http'; import fs from 'fs'; import path from 'path'
import { chromium } from 'playwright-core'
const ROOT='/workspace/mina-king-pos/out'
const srv=http.createServer((req,res)=>{
  let p=decodeURIComponent(req.url.split('?')[0]); if(p==='/')p='/index.html'
  let f=path.join(ROOT,p)
  if(!fs.existsSync(f)||fs.statSync(f).isDirectory()){ if(fs.existsSync(f+'.html')) f=f+'.html'; else {res.writeHead(404);return res.end('nf')} }
  const ext=path.extname(f); const t={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.png':'image/png','.svg':'image/svg+xml','.json':'application/json'}[ext]||'application/octet-stream'
  res.writeHead(200,{'content-type':t}); fs.createReadStream(f).pipe(res)
})
await new Promise(r=>srv.listen(5327,r))
const B='http://127.0.0.1:5327'
const br=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']})
const p=await (await br.newContext({viewport:{width:1400,height:1000},locale:'ar-EG'})).newPage()
p.setDefaultTimeout(20000)
const errs=[]; p.on('pageerror',e=>errs.push(String(e).slice(0,200)))
await p.goto(B+'/',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1000)
await p.fill('input[autocomplete="username"]','minafoodics@gmail.com'); await p.fill('input[autocomplete="current-password"]','King@2026')
await p.click('button[type="submit"]'); await p.waitForTimeout(2200)
// switch to English via profile
await p.goto(B+'/profile',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(2500)
const ptxt = await p.locator('body').innerText()
console.log('profile has English:', ptxt.includes('English'), '| crash:', ptxt.includes('خطأ غير متوقع'))
await p.locator('button').filter({hasText:'الإنجليزية'}).first().click({ timeout: 5000 }).catch(()=>console.log('click failed'))
await p.goto(B+'/dashboard',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(2200)
const t = await p.locator('body').innerText()
console.log('EN dashboard:', t.includes("Today's sales"), '| still Arabic words:', (t.match(/[ء-ي]{4,}/g)||[]).slice(0,6).join(','))
await p.screenshot({path:'/tmp/i18n-dash-en.png',fullPage:true})
// German
await p.goto(B+'/profile',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(2200)
await p.locator('button').filter({hasText:'الألمانية'}).first().click(); await p.waitForTimeout(800)
await p.goto(B+'/dashboard',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(2200)
console.log('DE dashboard:', (await p.locator('body').innerText()).includes('Umsatz heute'))
await p.screenshot({path:'/tmp/i18n-dash-de.png',fullPage:true})
// back to Arabic
await p.goto(B+'/profile',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(2200)
await p.locator('button').filter({hasText:'العربية'}).first().click(); await p.waitForTimeout(700)
console.log('errors:', errs.slice(0,3))
await br.close(); srv.close()
