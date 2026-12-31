import http from 'http'; import fs from 'fs'; import path from 'path'
import { chromium } from 'playwright-core'
const ROOT='/workspace/mina-king-pos/out'
const srv=http.createServer((req,res)=>{let p=decodeURIComponent(req.url.split('?')[0]); if(p==='/')p='/index.html'; let f=path.join(ROOT,p)
 if(!fs.existsSync(f)||fs.statSync(f).isDirectory()){ if(fs.existsSync(f+'.html')) f=f+'.html'; else if(fs.existsSync(path.join(f,'index.html'))) f=path.join(f,'index.html'); else {res.writeHead(404);return res.end('nf')} }
 const ext=path.extname(f); const t={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.png':'image/png','.svg':'image/svg+xml','.ico':'image/x-icon','.json':'application/json','.webmanifest':'application/manifest+json'}[ext]||'application/octet-stream'
 res.writeHead(200,{'content-type':t}); fs.createReadStream(f).pipe(res)})
await new Promise(r=>srv.listen(6123,r))
const B='http://127.0.0.1:6123'
const br=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']})
const ctx=await br.newContext({viewport:{width:1400,height:1000},locale:'ar-EG'})
const p=await ctx.newPage()
const errs=[]; p.on('pageerror',e=>errs.push(String(e).slice(0,140)))
await p.goto(B+'/',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1200)
const loginLogo = await p.locator('img[alt="Mina King POS"]').first().evaluate((el)=>({src:el.getAttribute('src'), w:el.naturalWidth}))
console.log('login logo:', JSON.stringify(loginLogo))
await p.screenshot({path:'/downloads/kp-login-logo.png'})
await p.fill('input[autocomplete="username"]','minafoodics@gmail.com'); await p.fill('input[autocomplete="current-password"]','King@2026')
await p.click('button[type="submit"]'); await p.waitForTimeout(2400)
const headerLogo = await p.locator('img[alt="Mina King POS"]').first().evaluate((el)=>({src:el.getAttribute('src'), w:el.naturalWidth}))
console.log('header logo:', JSON.stringify(headerLogo))
// settings identity tab
await p.goto(B+'/settings',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1500)
await p.getByRole('button',{name:'الهوية واللوجو'}).click(); await p.waitForTimeout(800)
const body=(await p.locator('body').innerText()).replace(/\s+/g,' ')
console.log('identity tab:', /لوجو النشاط/.test(body), '| default note:', /لوجو Mina King POS/.test(body))
await p.screenshot({path:'/downloads/kp-settings-identity.png'})
// upload a custom logo
await p.setInputFiles('input[type="file"]', '/downloads/kp-logo-M-crown-83931cb9.png')
await p.waitForTimeout(1500)
const afterUpload = await p.locator('img[alt="logo"]').first().evaluate((el)=>el.getAttribute('src').slice(0,22))
console.log('after upload preview starts with data:', afterUpload)
await p.goto(B+'/dashboard',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1600)
const headerAfter = await p.locator('img[alt="Mina King POS"]').first().evaluate((el)=>el.getAttribute('src').slice(0,22))
console.log('header uses uploaded logo:', headerAfter)
await p.screenshot({path:'/downloads/kp-header-logo.png'})
// reset to default
await p.goto(B+'/settings',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1400)
await p.getByRole('button',{name:'الهوية واللوجو'}).click(); await p.waitForTimeout(600)
await p.getByRole('button',{name:/اللوجو الافتراضي/}).click().catch(()=>{})
await p.waitForTimeout(900)
const afterReset = await p.locator('img[alt="logo"]').first().evaluate((el)=>el.getAttribute('src'))
console.log('after reset src:', afterReset)
console.log('errors:', errs)
await br.close(); srv.close()
