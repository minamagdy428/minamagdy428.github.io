import http from 'http'; import fs from 'fs'; import path from 'path'
import { chromium } from 'playwright-core'
const ROOT='/workspace/mina-king-pos/out'
const srv=http.createServer((req,res)=>{let p=decodeURIComponent(req.url.split('?')[0]); if(p==='/')p='/index.html'; let f=path.join(ROOT,p)
 if(!fs.existsSync(f)||fs.statSync(f).isDirectory()){ if(fs.existsSync(f+'.html')) f=f+'.html'; else if(fs.existsSync(path.join(f,'index.html'))) f=path.join(f,'index.html'); else {res.writeHead(404);return res.end('nf')} }
 const ext=path.extname(f); const t={'.html':'text/html','.js':'text/javascript','.css':'text/css'}[ext]||'application/octet-stream'
 res.writeHead(200,{'content-type':t}); fs.createReadStream(f).pipe(res)})
await new Promise(r=>srv.listen(6143,r))
const B='http://127.0.0.1:6143'
const br=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']})
const PW='KingSync@2026x'
const ctx=await br.newContext({viewport:{width:1440,height:1000},locale:'ar-EG'}); const p=await ctx.newPage(); p.setDefaultTimeout(20000)
p.on('console',m=>{ if(m.type()==='error') console.log('CONSOLE ERR:', m.text().slice(0,200)) })
await p.goto(B+'/',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1200)
await p.fill('input[autocomplete="username"]','minafoodics@gmail.com'); await p.fill('input[autocomplete="current-password"]','King@2026')
await p.click('button[type="submit"]'); await p.waitForTimeout(2400)
await p.goto(B+'/settings',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(2200)
await p.locator('button').filter({hasText:'البيانات'}).first().click({force:true}); await p.waitForTimeout(1500)
let c=p.locator('div.card-pad').filter({hasText:'المزامنة السحابية'}).first()
console.log('CARD1:', (await c.innerText()).replace(/\s+/g,' ').slice(0,300))
await c.locator('input').nth(0).fill('synctest.a@minakingpos.app')
await c.locator('input[type="password"]').fill(PW)
await c.locator('button').filter({hasText:'دخول ومزامنة'}).first().click({force:true}); await p.waitForTimeout(7000)
c=p.locator('div.card-pad').filter({hasText:'المزامنة السحابية'}).first()
console.log('CARD2:', (await c.innerText()).replace(/\s+/g,' ').slice(0,400))
await p.screenshot({path:'/downloads/kp-syncdiag.png'})
await br.close(); srv.close()
