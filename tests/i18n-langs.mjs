import http from 'http'; import fs from 'fs'; import path from 'path'
import { chromium } from 'playwright-core'
const ROOT='/workspace/mina-king-pos/out'
const srv=http.createServer((req,res)=>{let p=decodeURIComponent(req.url.split('?')[0]);if(p==='/')p='/index.html';let f=path.join(ROOT,p);if(!fs.existsSync(f)||fs.statSync(f).isDirectory()){if(fs.existsSync(f+'.html'))f=f+'.html';else{res.writeHead(404);return res.end('nf')}}const ext=path.extname(f);const t={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.png':'image/png','.svg':'image/svg+xml','.json':'application/json'}[ext]||'application/octet-stream';res.writeHead(200,{'content-type':t});fs.createReadStream(f).pipe(res)})
await new Promise(r=>srv.listen(5335,r)); const B='http://127.0.0.1:5335'
const br=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']})
const ctx=await br.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true})
const p=await ctx.newPage(); p.setDefaultTimeout(20000)
const errs=[]; p.on('pageerror',e=>errs.push(String(e).slice(0,140)))
const clean=['مطعم','البركة','الفرع','الرئيسي','المعادي','مينا','شحاتة','فرع','بابا','غنوج','ريش','ضاني','طرب','أكل','مشروبات','حلويات','منتج','مقبلات']
await p.goto(B+'/',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1000)
await p.fill('input[autocomplete="username"]','minafoodics@gmail.com'); await p.fill('input[autocomplete="current-password"]','King@2026')
await p.click('button[type="submit"]'); await p.waitForTimeout(2400)
for (const [arLabel,label] of [['الألمانية','Deutsch'],['الفرنسية','Français'],['الإنجليزية','English']]) {
  await p.goto(B+'/profile',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1500)
  let btn=p.locator('button').filter({hasText:arLabel}).first()
  if(await btn.count()===0) btn=p.locator('button').filter({hasText:label}).first()
  if(await btn.count()===0){console.log('NO BUTTON',label);continue}
  await btn.click(); await p.waitForTimeout(700)
  for (const path of ['/dashboard','/pos','/settings','/products','/reports','/admin']) {
    await p.goto(B+path,{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1200)
    const t=await p.locator('body').innerText()
    const ar=[...new Set((t.match(/[ء-ي]{3,}/g)||[]))].filter(x=>!clean.includes(x))
    const of=await p.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth+2)
    const dir=await p.evaluate(()=>getComputedStyle(document.documentElement).direction)
    console.log(label, path, 'dir='+dir, of?'OVERFLOW':'', '| ar:', ar.slice(0,5).join(','))
  }
}
await p.goto(B+'/menu/example',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1400)
let t=await p.locator('body').innerText()
console.log('menu:', t.length>80?'ok':'EMPTY', '| ar:', [...new Set((t.match(/[ء-ي]{3,}/g)||[]))].filter(x=>!clean.includes(x)).slice(0,6).join(','))
await p.goto(B+'/book/example',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1400)
t=await p.locator('body').innerText()
console.log('booking:', t.length>60?'ok':'EMPTY', '| ar:', [...new Set((t.match(/[ء-ي]{3,}/g)||[]))].filter(x=>!clean.includes(x)).slice(0,6).join(','))
console.log('errors:',errs.slice(0,3))
await br.close(); srv.close()
