import http from 'http'; import fs from 'fs'; import path from 'path'
import { chromium } from 'playwright-core'
const ROOT='/workspace/mina-king-pos/out'
const srv=http.createServer((req,res)=>{
  let p=decodeURIComponent(req.url.split('?')[0]); if(p==='/')p='/index.html'
  let f=path.join(ROOT,p)
  if(!fs.existsSync(f)||fs.statSync(f).isDirectory()){ if(fs.existsSync(f+'.html')) f=f+'.html'; else if(fs.existsSync(path.join(f,'index.html'))) f=path.join(f,'index.html'); else {res.writeHead(404);return res.end('nf')} }
  const ext=path.extname(f); const t={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.png':'image/png','.svg':'image/svg+xml','.json':'application/json','.txt':'text/plain'}[ext]||'application/octet-stream'
  res.writeHead(200,{'content-type':t}); fs.createReadStream(f).pipe(res)
})
await new Promise(r=>srv.listen(5304,r))
const B='http://127.0.0.1:5304'
const br=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']})
const c=await br.newContext({viewport:{width:1500,height:1000},locale:'ar-EG'})
const p=await c.newPage(); p.setDefaultTimeout(20000)
const errs=[]; p.on('pageerror',e=>errs.push(String(e).slice(0,200)))
await p.goto(B+'/',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1200)
console.log('login lang select:', await p.locator('select').count())
await p.locator('select').first().selectOption('en'); await p.waitForTimeout(600)
console.log('dir after en:', await p.evaluate(()=>document.documentElement.dir), 'title:', await p.locator('h2').first().textContent())
await p.screenshot({path:'/tmp/i18n-login-en.png'})
await p.fill('input[autocomplete="username"]','minafoodics@gmail.com'); await p.fill('input[autocomplete="current-password"]','King@2026')
await p.click('button[type="submit"]'); await p.waitForTimeout(2800)
console.log('dir app:', await p.evaluate(()=>document.documentElement.dir), 'nav first:', await p.locator('nav a span').nth(1).textContent())
await p.goto(B+'/profile',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1500)
await p.screenshot({path:'/tmp/i18n-profile-en.png',fullPage:true})
// switch to German
await p.locator('button').filter({hasText:'Deutsch'}).first().click(); await p.waitForTimeout(900)
console.log('after de nav:', await p.locator('nav a span').nth(1).textContent())
await p.screenshot({path:'/tmp/i18n-profile-de.png',fullPage:true})
await p.reload({waitUntil:'domcontentloaded'}); await p.waitForTimeout(1500)
console.log('persist lang:', await p.evaluate(()=>document.documentElement.lang))
// back to Arabic
await p.locator('button').filter({hasText:'العربية'}).first().click(); await p.waitForTimeout(800)
console.log('back ar dir:', await p.evaluate(()=>document.documentElement.dir))
console.log('errors:', errs.slice(0,3))
await br.close(); srv.close()
