import http from 'http'; import fs from 'fs'; import path from 'path'
import { chromium } from 'playwright-core'
const ROOT='/workspace/mina-king-pos/out'
const srv=http.createServer((req,res)=>{let p=decodeURIComponent(req.url.split('?')[0]); if(p==='/')p='/index.html'; let f=path.join(ROOT,p)
 if(!fs.existsSync(f)||fs.statSync(f).isDirectory()){ if(fs.existsSync(f+'.html')) f=f+'.html'; else if(fs.existsSync(path.join(f,'index.html'))) f=path.join(f,'index.html'); else {res.writeHead(404);return res.end('nf')} }
 const ext=path.extname(f); const t={'.html':'text/html','.js':'text/javascript','.css':'text/css'}[ext]||'application/octet-stream'
 res.writeHead(200,{'content-type':t}); fs.createReadStream(f).pipe(res)})
await new Promise(r=>srv.listen(6197,r))
const B='http://127.0.0.1:6197'
const br=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']})
const p=await (await br.newContext({viewport:{width:1440,height:1000},locale:'ar-EG'})).newPage(); p.setDefaultTimeout(20000)
const txt=()=>p.locator('body').innerText().then(t=>t.replace(/\s+/g,' '))
await p.goto(B+'/',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1400)
await p.fill('input[autocomplete="username"]','minafoodics@gmail.com'); await p.fill('input[autocomplete="current-password"]','King@2026')
await p.click('button[type="submit"]'); await p.waitForTimeout(2600)
await p.goto(B+'/pos',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(2500)
// open a shift if the bar offers it
const openBtn=p.locator('button').filter({hasText:/فتح وردية|فتح الشيفت/}).first()
if(await openBtn.count()){
  await openBtn.click({force:true}); await p.waitForTimeout(1200)
  const m=p.locator('div.fixed.inset-0.z-50').last()
  await m.locator('input.input').first().fill('500')
  await m.locator('button').filter({hasText:'فتح'}).last().click({force:true}); await p.waitForTimeout(1500)
}
const t=await txt()
console.log('shift open:', /المتوقع في الدرج/.test(t), '| text:', t.match(/المتوقع في الدرج:? [^·]{0,20}/)?.[0])
await p.screenshot({path:'/downloads/kp-shift-open.png'})
// close shift modal summary
const closeBtn=p.locator('button').filter({hasText:/تقفيل الوردية|تقفيل الشيفت/}).first()
if(await closeBtn.count()){
  await closeBtn.click({force:true}); await p.waitForTimeout(1400)
  const m=p.locator('div.fixed.inset-0.z-50').last()
  console.log('close modal has breakdown:', /نقدية بداية الوردية/.test(await m.innerText()))
  await m.locator('input.input').first().fill('500')
  await p.screenshot({path:'/downloads/kp-shift-close.png'})
  await m.locator('button').filter({hasText:'تأكيد التقفيل'}).first().click({force:true}); await p.waitForTimeout(1600)
  console.log('closed toast:', (await txt()).match(/تم تقفيل الوردية[^·]{0,40}|تم التقفيل[^·]{0,40}/)?.[0])
}
await p.goto(B+'/audit',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1800)
const at=await txt()
console.log('audit has shift entries:', /فتح وردية/.test(at), /تقفيل وردية/.test(at))
await br.close(); srv.close()
