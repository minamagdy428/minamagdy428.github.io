import http from 'http'; import fs from 'fs'; import path from 'path'
import { chromium } from 'playwright-core'
const ROOT='/workspace/mina-king-pos/out'
const srv=http.createServer((req,res)=>{let p=decodeURIComponent(req.url.split('?')[0]);if(p==='/')p='/index.html';let f=path.join(ROOT,p);if(!fs.existsSync(f)||fs.statSync(f).isDirectory()){if(fs.existsSync(f+'.html'))f=f+'.html';else{res.writeHead(404);return res.end('nf')}}const ext=path.extname(f);const t={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.png':'image/png','.svg':'image/svg+xml','.json':'application/json'}[ext]||'application/octet-stream';res.writeHead(200,{'content-type':t});fs.createReadStream(f).pipe(res)})
await new Promise(r=>srv.listen(5344,r)); const B='http://127.0.0.1:5344'
const br=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']})
const p=await (await br.newContext({viewport:{width:1400,height:1000},locale:'ar-EG'})).newPage()
const errs=[]; p.on('pageerror',e=>errs.push(String(e).slice(0,150)))
await p.goto(B+'/',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1200)
await p.fill('input[autocomplete="username"]','minafoodics@gmail.com'); await p.fill('input[autocomplete="current-password"]','King@2026')
await p.click('button[type="submit"]'); await p.waitForTimeout(2600)
await p.goto(B+'/pos',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(2000)
// add first product
const card = p.locator('button').filter({hasText:/ج\.م/}).first()
await card.click(); await p.waitForTimeout(600)
await p.keyboard.press('F2'); await p.waitForTimeout(900)
const payVisible = await p.locator('text=الدفع').count()
const dialogText = await p.locator('body').innerText()
console.log('F2 opens pay:', /طريقة الدفع|الدفع/.test(dialogText) ? 'yes' : 'no', '| errors so far:', errs.length)
await p.keyboard.press('Escape'); await p.waitForTimeout(500)
console.log('esc closed:', (await p.locator('body').innerText()).includes('طريقة الدفع') ? 'no' : 'yes')
await p.keyboard.press('/'); await p.waitForTimeout(400)
const focused = await p.evaluate(() => document.activeElement?.id || document.activeElement?.tagName)
console.log('slash focuses search:', focused)
console.log('errors:', errs.slice(0,2))
await br.close(); srv.close()
