import http from 'http'; import fs from 'fs'; import path from 'path'
import { chromium } from 'playwright-core'
const ROOT='/workspace/mina-king-pos/out'
const srv=http.createServer((req,res)=>{let p=decodeURIComponent(req.url.split('?')[0]); if(p==='/')p='/index.html'; let f=path.join(ROOT,p)
 if(!fs.existsSync(f)||fs.statSync(f).isDirectory()){ if(fs.existsSync(f+'.html')) f=f+'.html'; else if(fs.existsSync(path.join(f,'index.html'))) f=path.join(f,'index.html'); else {res.writeHead(404);return res.end('nf')} }
 const ext=path.extname(f); const t={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.png':'image/png','.svg':'image/svg+xml','.json':'application/json'}[ext]||'application/octet-stream'
 res.writeHead(200,{'content-type':t}); fs.createReadStream(f).pipe(res)})
await new Promise(r=>srv.listen(5399,r))
const B='http://127.0.0.1:5399'
const br=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']})
const ctx=await br.newContext({viewport:{width:390,height:844},locale:'ar-EG'})
const p=await ctx.newPage()
const errs=[]; p.on('pageerror',e=>errs.push(String(e).slice(0,160)))
await p.goto(B+'/',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(900)
await p.fill('input[autocomplete="username"]','minafoodics@gmail.com'); await p.fill('input[autocomplete="current-password"]','King@2026')
await p.click('button[type="submit"]'); await p.waitForTimeout(2000)
const side=(await p.locator('body').innerText()).replace(/\s+/g,' ')
console.log('nav raw keys left:', /nav\./.test(side))
await p.goto(B+'/staff',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1400)
await p.getByText('الحضور').first().click().catch(()=>{}); await p.waitForTimeout(900)
const st=(await p.locator('body').innerText()).replace(/\s+/g,' ')
console.log('attendance tab:', /حضور الشهر/.test(st), st.slice(st.indexOf('حضور الشهر'), st.indexOf('حضور الشهر')+120))
await p.goto(B+'/menu/example',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1800)
const mt=(await p.locator('body').innerText()).replace(/\s+/g,' ')
console.log('best sellers:', /الأكثر طلبًا/.test(mt))
console.log('errors:', errs)
await br.close(); srv.close()
