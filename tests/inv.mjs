import http from 'http'; import fs from 'fs'; import path from 'path'
import { chromium } from 'playwright-core'
const ROOT='/workspace/mina-king-pos/out'
const srv=http.createServer((req,res)=>{
  let p=decodeURIComponent(req.url.split('?')[0]); if(p==='/')p='/index.html'
  let f=path.join(ROOT,p)
  if(!fs.existsSync(f)||fs.statSync(f).isDirectory()){ if(fs.existsSync(f+'.html')) f=f+'.html'; else {res.writeHead(404);return res.end('nf')} }
  const ext=path.extname(f); const t={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.png':'image/png','.svg':'image/svg+xml','.json':'application/json'}[ext]||'application/octet-stream'
  res.writeHead(200,{'content-type':t}); fs.createReadStream(f).pipe(res)
})
await new Promise(r=>srv.listen(5321,r))
const B='http://127.0.0.1:5321'
const br=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']})
const p=await (await br.newContext({viewport:{width:1400,height:1000},locale:'ar-EG'})).newPage()
p.setDefaultTimeout(20000)
const errs=[]; p.on('pageerror',e=>errs.push(String(e).slice(0,200)))
await p.goto(B+'/',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1000)
await p.fill('input[autocomplete="username"]','minafoodics@gmail.com'); await p.fill('input[autocomplete="current-password"]','King@2026')
await p.click('button[type="submit"]'); await p.waitForTimeout(2200)
await p.goto(B+'/inventory',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1600)
await p.locator('button.seg-btn').filter({hasText:'مواد المخزون'}).first().click(); await p.waitForTimeout(800)
const t = await p.locator('body').innerText()
console.log('items tab:', t.includes('مواد المخزون'), '| rows with INV:', (t.match(/INV-/g)||[]).length)
await p.screenshot({path:'/tmp/inv-items.png',fullPage:true})
// add a material
await p.locator('button').filter({hasText:'مادة'}).first().click(); await p.waitForTimeout(700)
const modal = await p.locator('body').innerText()
console.log('item modal:', modal.includes('وحدة التخزين'), '| unit options ok:', modal.includes('كرتونة'))
await p.screenshot({path:'/tmp/inv-modal.png'})
await p.locator('button').filter({hasText:'إلغاء'}).first().click(); await p.waitForTimeout(400)
// movement
await p.locator('button').filter({hasText:'حركة'}).first().click(); await p.waitForTimeout(600)
console.log('movement modal:', (await p.locator('body').innerText()).includes('تسجيل الحركة'))
await p.screenshot({path:'/tmp/inv-move.png'})
await p.locator('button').filter({hasText:'إلغاء'}).first().click(); await p.waitForTimeout(300)
// categories tab
await p.locator('button.seg-btn').filter({hasText:'تصنيفات المواد'}).first().click(); await p.waitForTimeout(700)
console.log('stock cats:', (await p.locator('body').innerText()).includes('لحوم ودواجن'))
await p.screenshot({path:'/tmp/inv-cats.png',fullPage:true})
console.log('errors:', errs.slice(0,3))
await br.close(); srv.close()
