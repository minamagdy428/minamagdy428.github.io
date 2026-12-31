import http from 'http'; import fs from 'fs'; import path from 'path'
import { chromium } from 'playwright-core'
const ROOT='/workspace/mina-king-pos/out'
const srv=http.createServer((req,res)=>{let p=decodeURIComponent(req.url.split('?')[0]); if(p==='/')p='/index.html'; let f=path.join(ROOT,p)
 if(!fs.existsSync(f)||fs.statSync(f).isDirectory()){ if(fs.existsSync(f+'.html')) f=f+'.html'; else if(fs.existsSync(path.join(f,'index.html'))) f=path.join(f,'index.html'); else {res.writeHead(404);return res.end('nf')} }
 const ext=path.extname(f); const t={'.html':'text/html','.js':'text/javascript','.css':'text/css'}[ext]||'application/octet-stream'
 res.writeHead(200,{'content-type':t}); fs.createReadStream(f).pipe(res)})
await new Promise(r=>srv.listen(6195,r))
const B='http://127.0.0.1:6195'
const br=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']})
const p=await (await br.newContext({viewport:{width:1440,height:1000},locale:'ar-EG'})).newPage(); p.setDefaultTimeout(20000)
await p.goto(B+'/',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1400)
await p.fill('input[autocomplete="username"]','minafoodics@gmail.com'); await p.fill('input[autocomplete="current-password"]','King@2026')
await p.click('button[type="submit"]'); await p.waitForTimeout(2600)
// set a PIN first
await p.goto(B+'/staff',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(2200)
const pin=p.locator('input[inputmode="numeric"]').first()
if(await pin.count()){ await pin.fill('1234'); await p.locator('button').filter({hasText:'حفظ PIN'}).first().click({force:true}); await p.waitForTimeout(1200) }
console.log('pin set:', await p.evaluate(()=>Object.keys(localStorage).some(k=>k.startsWith('mkp-pin-'))))
await p.screenshot({path:'/downloads/kp-pin-card.png'})
// go to orders and try voiding with wrong pin then right pin
await p.goto(B+'/orders',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(2500)
const voidBtn=p.locator('button[aria-label="إلغاء"]').first()
console.log('void buttons:', await p.locator('button[aria-label="إلغاء"]').count())
if(await voidBtn.count()){
  await voidBtn.click({force:true}); await p.waitForTimeout(1200)
  const m=p.locator('div.fixed.inset-0.z-50').last()
  await m.locator('input.input').first().fill('غلط في الطلب')
  await m.locator('input.input').last().fill('9999')
  await m.locator('button').filter({hasText:/تأكيد الإلغاء/}).first().click({force:true}); await p.waitForTimeout(1500)
  const t1=(await p.locator('body').innerText()).replace(/\s+/g,' ')
  console.log('wrong pin rejected:', /PIN أو باسورد غلط/.test(t1))
  await m.locator('input.input').last().fill('1234')
  await m.locator('button').filter({hasText:/تأكيد الإلغاء/}).first().click({force:true}); await p.waitForTimeout(1600)
  const t2=(await p.locator('body').innerText()).replace(/\s+/g,' ')
  console.log('void accepted:', /تم إلغاء فاتورة/.test(t2))
  await p.screenshot({path:'/downloads/kp-void-done.png'})
}
await p.goto(B+'/audit',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(2000)
const at=(await p.locator('body').innerText()).replace(/\s+/g,' ')
console.log('audit has void entry:', /إلغاء فاتورة/.test(at))
await p.screenshot({path:'/downloads/kp-audit-log.png'})
await br.close(); srv.close()
