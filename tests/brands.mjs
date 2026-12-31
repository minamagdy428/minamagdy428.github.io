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
await new Promise(r=>srv.listen(5323,r))
const B='http://127.0.0.1:5323'
const br=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']})
const p=await (await br.newContext({viewport:{width:1400,height:1000},locale:'ar-EG'})).newPage()
p.setDefaultTimeout(20000)
const errs=[]; p.on('pageerror',e=>errs.push(String(e).slice(0,200)))
await p.goto(B+'/',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1000)
await p.fill('input[autocomplete="username"]','minafoodics@gmail.com'); await p.fill('input[autocomplete="current-password"]','King@2026')
await p.click('button[type="submit"]'); await p.waitForTimeout(2200)
await p.goto(B+'/settings',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1500)
await p.locator('button.seg-btn').filter({hasText:'البراندات'}).first().click(); await p.waitForTimeout(800)
const t = await p.locator('body').innerText()
console.log('brands tab:', t.includes('البركة إكسبرس'), '| branch link card:', t.includes('براند كل فرع'))
await p.screenshot({path:'/tmp/brands.png',fullPage:true})
await p.locator('button.btn-gold:has-text("براند")').first().click(); await p.waitForTimeout(700)
console.log('brand modal:', (await p.locator('body').innerText()).includes('شعار البراند'))
await p.screenshot({path:'/tmp/brand-modal.png'})
console.log('errors:', errs.slice(0,3))
await br.close(); srv.close()
