import http from 'http'; import fs from 'fs'; import path from 'path'
import { chromium } from 'playwright-core'
const ROOT='/workspace/mina-king-pos/out'
const srv=http.createServer((req,res)=>{let p=decodeURIComponent(req.url.split('?')[0]); if(p==='/')p='/index.html'; let f=path.join(ROOT,p)
 if(!fs.existsSync(f)||fs.statSync(f).isDirectory()){ if(fs.existsSync(f+'.html')) f=f+'.html'; else if(fs.existsSync(path.join(f,'index.html'))) f=path.join(f,'index.html'); else {res.writeHead(404);return res.end('nf')} }
 const ext=path.extname(f); const t={'.html':'text/html','.js':'text/javascript','.css':'text/css'}[ext]||'application/octet-stream'
 res.writeHead(200,{'content-type':t}); fs.createReadStream(f).pipe(res)})
await new Promise(r=>srv.listen(6152,r))
const B='http://127.0.0.1:6152'
const br=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']})
const p=await (await br.newContext({viewport:{width:1440,height:1000},locale:'ar-EG'})).newPage(); p.setDefaultTimeout(15000)
await p.goto(B+'/',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1200)
await p.fill('input[autocomplete="username"]','minafoodics@gmail.com'); await p.fill('input[autocomplete="current-password"]','King@2026')
await p.click('button[type="submit"]'); await p.waitForTimeout(2400)
const readBiz=()=>p.evaluate(()=>new Promise(r=>{const q=indexedDB.open('kingpos');q.onsuccess=()=>{const g=q.result.transaction('kv','readonly').objectStore('kv').get('mkp.data.v1');g.onsuccess=()=>r({name:g.result.businesses[0].name, id:g.result.businesses[0].id})}}))
console.log('before:', JSON.stringify(await readBiz()))
await p.goto(B+'/settings',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(2000)
await p.locator('main input.input').first().fill('اسم تجربة الرفع')
await p.locator('button').filter({hasText:'حفظ بيانات البيزنس'}).first().click({force:true}); await p.waitForTimeout(2500)
console.log('after save:', JSON.stringify(await readBiz()))
const t=(await p.locator('body').innerText()).replace(/\s+/g,' ')
console.log('banner:', t.match(/MK-1001 — [^·]{0,30}/)?.[0])
await br.close(); srv.close()
