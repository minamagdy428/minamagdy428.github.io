import http from 'http'; import fs from 'fs'; import path from 'path'
import { chromium } from 'playwright-core'
const ROOT='/workspace/mina-king-pos/out'
const srv=http.createServer((req,res)=>{let p=decodeURIComponent(req.url.split('?')[0]);if(p==='/')p='/index.html';let f=path.join(ROOT,p);if(!fs.existsSync(f)||fs.statSync(f).isDirectory()){if(fs.existsSync(f+'.html'))f=f+'.html';else{res.writeHead(404);return res.end('nf')}}const ext=path.extname(f);const t={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.png':'image/png','.svg':'image/svg+xml','.json':'application/json'}[ext]||'application/octet-stream';res.writeHead(200,{'content-type':t});fs.createReadStream(f).pipe(res)})
await new Promise(r=>srv.listen(5347,r)); const B='http://127.0.0.1:5347'
const br=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']})
const login = async (email, pass) => {
  const ctx = await br.newContext({viewport:{width:1300,height:900},locale:'ar-EG'})
  const p = await ctx.newPage()
  await p.goto(B+'/',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1100)
  await p.fill('input[autocomplete="username"]', email); await p.fill('input[autocomplete="current-password"]', pass)
  await p.click('button[type="submit"]'); await p.waitForTimeout(2400)
  return { p, ctx }
}
// platform owner
let { p, ctx } = await login('minafoodics@gmail.com','King@2026')
await p.goto(B+'/profile',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1400)
let t = await p.locator('body').innerText()
console.log('owner profile shows أدمن:', t.includes('أدمن') ? 'yes':'no')
await p.goto(B+'/admin',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1500)
t = await p.locator('body').innerText()
console.log('owner sees accounts table:', t.includes('MK-1001') ? 'yes':'no')
await ctx.close()
// cashier
;({ p, ctx } = await login('cashier@minakingpos.app','Cashier@2026'))
await p.goto(B+'/admin',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1400)
t = await p.locator('body').innerText()
console.log('cashier blocked from admin:', /مش مسموح|غير مسموح/.test(t) ? 'yes':'NO')
await p.goto(B+'/staff',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1200)
t = await p.locator('body').innerText()
console.log('cashier staff page blocked or limited:', /مش مسموح|غير مسموح/.test(t) ? 'blocked':'visible')
await ctx.close()
await br.close(); srv.close()
