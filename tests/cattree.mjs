import http from 'http'; import fs from 'fs'; import path from 'path'
import { chromium } from 'playwright-core'
const ROOT='/workspace/mina-king-pos/out'
const srv=http.createServer((req,res)=>{
  let p=decodeURIComponent(req.url.split('?')[0]); if(p==='/')p='/index.html'
  let f=path.join(ROOT,p)
  if(!fs.existsSync(f)||fs.statSync(f).isDirectory()){ if(fs.existsSync(f+'.html')) f=f+'.html'; else if(fs.existsSync(path.join(f,'index.html'))) f=path.join(f,'index.html'); else {res.writeHead(404);return res.end('nf')} }
  const ext=path.extname(f); const t={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.png':'image/png','.svg':'image/svg+xml','.json':'application/json','.txt':'text/plain'}[ext]||'application/octet-stream'
  res.writeHead(200,{'content-type':t}); fs.createReadStream(f).pipe(res)
})
await new Promise(r=>srv.listen(5308,r))
const B='http://127.0.0.1:5308'
const br=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']})
const c=await br.newContext({viewport:{width:1500,height:1000},locale:'ar-EG'})
const p=await c.newPage(); p.setDefaultTimeout(20000)
const errs=[]; p.on('pageerror',e=>errs.push(String(e).slice(0,200)))
await p.goto(B+'/',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1100)
await p.fill('input[autocomplete="username"]','minafoodics@gmail.com'); await p.fill('input[autocomplete="current-password"]','King@2026')
await p.click('button[type="submit"]'); await p.waitForTimeout(2500)
// products -> categories tab
await p.goto(B+'/products',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1400)
await p.locator('button.seg-btn').filter({hasText:'التصنيفات'}).first().click(); await p.waitForTimeout(700)
const txt = await p.locator('body').innerText()
console.log('tree rows:', (txt.match(/رئيسي ›|›/g)||[]).length, 'has sub label:', txt.includes('فرعي'))
await p.screenshot({path:'/tmp/cat-tree.png',fullPage:true})
// expand all
await p.locator('button').filter({hasText:'فتح الكل'}).first().click(); await p.waitForTimeout(600)
await p.screenshot({path:'/tmp/cat-tree-open.png',fullPage:true})
// open sub-category create
await p.locator('button[title="إضافة تصنيف فرعي"]').first().click(); await p.waitForTimeout(600)
const parentVal = await p.locator('select').first().inputValue()
console.log('parent prefilled:', !!parentVal)
await p.screenshot({path:'/tmp/cat-sub.png'})
await p.locator('button').filter({hasText:'إلغاء'}).first().click(); await p.waitForTimeout(400)
// POS: category bar rows
await p.goto(B+'/pos',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1600)
const chips = await p.locator('button.chip').allInnerTexts()
console.log('pos chips:', chips.slice(0,8))
await p.locator('button.chip').filter({hasText:'أكل'}).first().click(); await p.waitForTimeout(700)
const after = await p.locator('button.chip').allInnerTexts()
console.log('after main click:', after.slice(0,10))
await p.screenshot({path:'/tmp/cat-pos.png'})
// click مشويات then لحوم مشوية
await p.locator('button.chip').filter({hasText:'مشويات'}).first().click(); await p.waitForTimeout(600)
const lvl3 = await p.locator('button.chip').allInnerTexts()
console.log('level3:', lvl3.slice(0,12))
await p.screenshot({path:'/tmp/cat-pos3.png'})
// public menu
const slug = await p.evaluate(()=>{ const raw=localStorage.getItem('kingpos:mkp.data.v1'); return null })
await p.goto(B+'/menu/elbaraka',{waitUntil:'domcontentloaded'}).catch(()=>{})
await p.waitForTimeout(1500)
const menuTxt = await p.locator('body').innerText()
console.log('menu loads:', menuTxt.length>100, 'menu has tree:', menuTxt.includes('أكل'))
await p.screenshot({path:'/tmp/cat-menu.png'})
console.log('errors:', errs.slice(0,3))
await br.close(); srv.close()
