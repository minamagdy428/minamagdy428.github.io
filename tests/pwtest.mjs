import http from 'http'; import fs from 'fs'; import path from 'path'
import { chromium } from 'playwright-core'
const ROOT='/workspace/mina-king-pos/out'
const srv=http.createServer((req,res)=>{let p=decodeURIComponent(req.url.split('?')[0]); if(p==='/')p='/index.html'; let f=path.join(ROOT,p)
 if(!fs.existsSync(f)||fs.statSync(f).isDirectory()){ if(fs.existsSync(f+'.html')) f=f+'.html'; else if(fs.existsSync(path.join(f,'index.html'))) f=path.join(f,'index.html'); else {res.writeHead(404);return res.end('nf')} }
 const ext=path.extname(f); const t={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.png':'image/png','.svg':'image/svg+xml','.ico':'image/x-icon','.json':'application/json','.webmanifest':'application/manifest+json'}[ext]||'application/octet-stream'
 res.writeHead(200,{'content-type':t}); fs.createReadStream(f).pipe(res)})
await new Promise(r=>srv.listen(6135,r))
const B='http://127.0.0.1:6135'
const br=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']})
const p=await (await br.newContext({viewport:{width:1440,height:1000},locale:'ar-EG'})).newPage(); p.setDefaultTimeout(12000)
await p.goto(B+'/',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1200)
await p.fill('input[autocomplete="username"]','minafoodics@gmail.com'); await p.fill('input[autocomplete="current-password"]','King@2026')
await p.click('button[type="submit"]'); await p.waitForTimeout(2600)
await p.goto(B+'/staff',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(2500)
await p.locator('button').filter({hasText:'موظف'}).first().click({force:true}); await p.waitForTimeout(1400)
const M=p.locator('div.fixed.inset-0.z-50').last()
await M.locator('input.input').nth(0).fill('تست موظف'); await M.locator('input.input').nth(1).fill('test.staff@minakingpos.app')
// try weak password
const pw=M.locator('input[autocomplete="new-password"]'); await pw.fill('123456')
await M.locator('button').filter({hasText:/حفظ/}).last().click({force:true}); await p.waitForTimeout(1000)
let t=(await p.locator('body').innerText()).replace(/\s+/g,' ')
console.log('WEAK blocked:', /أقل من 11/.test(t), '| still open modal:', await p.locator('div.fixed.inset-0.z-50').count())
await p.screenshot({path:'/downloads/kp-password-rules.png'})
// generate + save
await M.locator('button').filter({hasText:'توليد'}).first().click({force:true}); await p.waitForTimeout(600)
const gen=await pw.inputValue(); console.log('generated len:', gen.length, 'strong:', /[A-Z]/.test(gen)&&/[a-z]/.test(gen)&&/[0-9]/.test(gen)&&/[^A-Za-z0-9]/.test(gen))
await M.locator('button').filter({hasText:/حفظ/}).last().click({force:true}); await p.waitForTimeout(1400)
t=(await p.locator('body').innerText()).replace(/\s+/g,' ')
console.log('modal still open:', await p.locator('div.fixed.inset-0.z-50').count())
console.log('SAVED:', /تست موظف/.test(t), '| modal closed:', (await p.locator('div.fixed.inset-0.z-50').count())===0)
await p.screenshot({path:'/downloads/kp-staff-saved.png'})
await br.close(); srv.close()
