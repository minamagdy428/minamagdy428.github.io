import http from 'http'; import fs from 'fs'; import path from 'path'
import { chromium } from 'playwright-core'
const ROOT='/workspace/mina-king-pos/out'
const srv=http.createServer((req,res)=>{let p=decodeURIComponent(req.url.split('?')[0]); if(p==='/')p='/index.html'; let f=path.join(ROOT,p)
 if(!fs.existsSync(f)||fs.statSync(f).isDirectory()){ if(fs.existsSync(f+'.html')) f=f+'.html'; else if(fs.existsSync(path.join(f,'index.html'))) f=path.join(f,'index.html'); else {res.writeHead(404);return res.end('nf')} }
 const ext=path.extname(f); const t={'.html':'text/html','.js':'text/javascript','.css':'text/css'}[ext]||'application/octet-stream'
 res.writeHead(200,{'content-type':t}); fs.createReadStream(f).pipe(res)})
await new Promise(r=>srv.listen(6180,r))
const B='http://127.0.0.1:6180'
const br=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']})
const ctx=await br.newContext({viewport:{width:390,height:844},deviceScaleFactor:2,isMobile:true,hasTouch:true,locale:'ar-EG'})
const p=await ctx.newPage(); p.setDefaultTimeout(20000)
await p.goto(B+'/',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1400)
await p.fill('input[autocomplete="username"]','minafoodics@gmail.com'); await p.fill('input[autocomplete="current-password"]','King@2026')
await p.click('button[type="submit"]'); await p.waitForTimeout(2600)
await p.evaluate(()=>document.documentElement.style.setProperty('--safe-top','47px'))
// light theme
await p.goto(B+'/settings',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(2000)
await p.locator('button').filter({hasText:'المظهر'}).first().click({force:true}); await p.waitForTimeout(1200)
const lightBtn=p.locator('button').filter({hasText:'فاتح'}).first()
if(await lightBtn.count()){ await lightBtn.click({force:true}); await p.waitForTimeout(1500) }
console.log('theme now:', await p.evaluate(()=>document.documentElement.getAttribute('data-theme')||document.documentElement.className))
await p.goto(B+'/settings',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1800)
await p.evaluate(()=>document.documentElement.style.setProperty('--safe-top','47px')); await p.waitForTimeout(800)
await p.screenshot({path:'/downloads/kp-mob-light-settings.png'})
await p.goto(B+'/dashboard',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(2000)
await p.evaluate(()=>document.documentElement.style.setProperty('--safe-top','47px')); await p.waitForTimeout(600)
await p.screenshot({path:'/downloads/kp-mob-light-dashboard.png'})
// certificate gate: clear both tax fields and try to save
await p.goto(B+'/settings',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(2000)
const inputs=p.locator('main input.input')
await inputs.nth(2).fill(''); await inputs.nth(3).fill('')   // tax number, commercial register
await p.locator('button').filter({hasText:'حفظ بيانات البيزنس'}).first().click({force:true}); await p.waitForTimeout(1200)
let t=(await p.locator('body').innerText()).replace(/\s+/g,' ')
console.log('blocked without certificate:', /لازم ترفع شهادة إعفاء/.test(t))
await p.screenshot({path:'/downloads/kp-cert-block.png'})
// print prefs: copies 0 and font 24
await p.goto(B+'/settings',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(2000)
const copies=p.locator('input[type="number"][min="0"]').first()
if(await copies.count()){ await copies.fill('0'); await p.waitForTimeout(400) }
const fontSel=p.locator('select').filter({has:p.locator('option[value="24"]')}).first()
if(await fontSel.count()){ await fontSel.selectOption('24'); await p.waitForTimeout(400) }
const prefs=await p.evaluate(()=>JSON.parse(localStorage.getItem('mkp-print-prefs')||'{}'))
console.log('print prefs:', JSON.stringify(prefs))
await br.close(); srv.close()
