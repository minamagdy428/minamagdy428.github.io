import http from 'http'; import fs from 'fs'; import path from 'path'
import { chromium } from 'playwright-core'
const ROOT='/workspace/mina-king-pos/out'
const srv=http.createServer((req,res)=>{let p=decodeURIComponent(req.url.split('?')[0]);if(p==='/')p='/index.html';let f=path.join(ROOT,p);if(!fs.existsSync(f)||fs.statSync(f).isDirectory()){if(fs.existsSync(f+'.html'))f=f+'.html';else{res.writeHead(404);return res.end('nf')}}const ext=path.extname(f);const t={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.png':'image/png','.svg':'image/svg+xml','.json':'application/json'}[ext]||'application/octet-stream';res.writeHead(200,{'content-type':t});fs.createReadStream(f).pipe(res)})
await new Promise(r=>srv.listen(5354,r)); const B='http://127.0.0.1:5354'
const br=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']})
const p=await (await br.newContext({viewport:{width:1400,height:1000},locale:'ar-EG'})).newPage()
const errs=[]; p.on('pageerror',e=>errs.push('P:'+String(e).slice(0,180)))
await p.goto(B+'/',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1100)
await p.fill('input[autocomplete="username"]','minafoodics@gmail.com'); await p.fill('input[autocomplete="current-password"]','King@2026')
await p.click('button[type="submit"]'); await p.waitForTimeout(2400)
await p.goto(B+'/pos',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1800)
await p.locator('button').filter({hasText:'صنف'}).first().click(); await p.waitForTimeout(700)
const inputs = p.locator('input')
const n = await inputs.count()
let nameIdx = -1, priceIdx = -1
for (let i = 0; i < n; i++) {
  const ph = await inputs.nth(i).getAttribute('placeholder')
  const type = await inputs.nth(i).getAttribute('type')
  const vis = await inputs.nth(i).isVisible()
  console.log(i, 'type=' + type, 'ph=' + (ph || ''), 'visible=' + vis)
}
// fill by label proximity: the last two visible inputs belong to the modal
for (let i = n - 1; i >= 0; i--) {
  const type = await inputs.nth(i).getAttribute('type')
  if (await inputs.nth(i).isVisible()) {
    if (type === 'number' && priceIdx < 0) priceIdx = i
    else if (type !== 'number' && nameIdx < 0) nameIdx = i
  }
  if (nameIdx >= 0 && priceIdx >= 0) break
}
console.log('nameIdx', nameIdx, 'priceIdx', priceIdx)
await inputs.nth(nameIdx).fill('صنف تجربة سريع')
await inputs.nth(priceIdx).fill('77')
await p.waitForTimeout(300)
const saveBtn = p.locator('button').filter({hasText:'حفظ'}).last()
await saveBtn.click(); await p.waitForTimeout(1200)
const t = await p.locator('body').innerText()
console.log('saved toast:', t.includes('تم إضافة الصنف') ? 'yes' : 'no')
console.log('modal closed:', t.includes('إضافة صنف سريع') ? 'no' : 'yes')
console.log('visible in catalog:', t.includes('صنف تجربة سريع') ? 'yes' : 'no')
console.log('errors:', errs.slice(0,2))
await br.close(); srv.close()
