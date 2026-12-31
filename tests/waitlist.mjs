import http from 'http'; import fs from 'fs'; import path from 'path'
import { chromium } from 'playwright-core'
const ROOT='/workspace/mina-king-pos/out'
const srv=http.createServer((req,res)=>{let p=decodeURIComponent(req.url.split('?')[0]);if(p==='/')p='/index.html';let f=path.join(ROOT,p);if(!fs.existsSync(f)||fs.statSync(f).isDirectory()){if(fs.existsSync(f+'.html'))f=f+'.html';else{res.writeHead(404);return res.end('nf')}}const ext=path.extname(f);const t={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.png':'image/png','.svg':'image/svg+xml','.json':'application/json'}[ext]||'application/octet-stream';res.writeHead(200,{'content-type':t});fs.createReadStream(f).pipe(res)})
await new Promise(r=>srv.listen(5348,r)); const B='http://127.0.0.1:5348'
const br=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']})
const p=await (await br.newContext({viewport:{width:1400,height:1000},locale:'ar-EG'})).newPage()
const errs=[]; p.on('pageerror',e=>errs.push(String(e).slice(0,150)))
await p.goto(B+'/',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1100)
await p.fill('input[autocomplete="username"]','minafoodics@gmail.com'); await p.fill('input[autocomplete="current-password"]','King@2026')
await p.click('button[type="submit"]'); await p.waitForTimeout(2400)
await p.goto(B+'/tables',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1500)
await p.locator('button').filter({hasText:'الانتظار'}).first().click(); await p.waitForTimeout(700)
const before = await p.locator('text=ضيف للانتظار').count()
await p.locator('button').filter({hasText:'ضيف للانتظار'}).first().click(); await p.waitForTimeout(500)
await p.locator('input').nth(0).fill('عميل تست الانتظار')
await p.locator('button').filter({hasText:'حفظ'}).first().click(); await p.waitForTimeout(800)
const t = await p.locator('body').innerText()
console.log('waitlist add button:', before>0?'present':'MISSING')
console.log('added row visible:', t.includes('عميل تست الانتظار') ? 'yes':'no')
console.log('errors:', errs.slice(0,2))
await br.close(); srv.close()
