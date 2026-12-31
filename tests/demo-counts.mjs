import http from 'http'; import fs from 'fs'; import path from 'path'
import { chromium } from 'playwright-core'
const ROOT='/workspace/mina-king-pos/out'
const srv=http.createServer((req,res)=>{let p=decodeURIComponent(req.url.split('?')[0]);if(p==='/')p='/index.html';let f=path.join(ROOT,p);if(!fs.existsSync(f)||fs.statSync(f).isDirectory()){if(fs.existsSync(f+'.html'))f=f+'.html';else{res.writeHead(404);return res.end('nf')}}const ext=path.extname(f);const t={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.png':'image/png','.svg':'image/svg+xml','.json':'application/json'}[ext]||'application/octet-stream';res.writeHead(200,{'content-type':t});fs.createReadStream(f).pipe(res)})
await new Promise(r=>srv.listen(5341,r)); const B='http://127.0.0.1:5341'
const br=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']})
const p=await (await br.newContext({viewport:{width:1400,height:1000},locale:'ar-EG'})).newPage()
await p.goto(B+'/',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1200)
await p.fill('input[autocomplete="username"]','minafoodics@gmail.com'); await p.fill('input[autocomplete="current-password"]','King@2026')
await p.click('button[type="submit"]'); await p.waitForTimeout(2800)
const probe = async (path, sel) => {
  await p.goto(B+path,{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1400)
  const txt = (await p.locator(sel||'main, body').first().innerText()).replace(/\s+/g,' ')
  return txt
}
let t = await probe('/dashboard')
console.log('DASH:', t.slice(t.indexOf('مبيعات اليوم'), t.indexOf('مبيعات اليوم')+220))
t = await probe('/products')
console.log('PRODUCTS count text:', (t.match(/\d+\s*(صنف|أصناف)/)||['none'])[0], '| rows:', await p.locator('table tbody tr').count())
await p.goto(B+'/products',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1200)
console.log('products rows:', await p.locator('table tbody tr').count())
await p.goto(B+'/orders',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1400)
console.log('orders rows:', await p.locator('table tbody tr').count())
await p.goto(B+'/customers',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1400)
console.log('customers rows:', await p.locator('table tbody tr').count())
await p.goto(B+'/tables',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1400)
const tt=await p.locator('body').innerText()
console.log('tables text:', tt.replace(/\s+/g,' ').match(/مشغولة[^·]{0,40}/)?.[0] || 'n/a')
await p.goto(B+'/appointments',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1400)
console.log('appointments rows:', await p.locator('table tbody tr').count())
await p.goto(B+'/memberships',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1400)
console.log('members rows:', await p.locator('table tbody tr').count())
await p.goto(B+'/sessions',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1400)
console.log('sessions rows:', await p.locator('table tbody tr').count())
await p.goto(B+'/inventory',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1400)
console.log('inventory rows:', await p.locator('table tbody tr').count())
await p.goto(B+'/staff',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1400)
console.log('staff rows:', await p.locator('table tbody tr').count())
await br.close(); srv.close()
