// P0 checks: recipe ingredients deducted on sale + tax-inclusive math.
import http from 'http'; import fs from 'fs'; import path from 'path'
import { chromium } from 'playwright-core'
const ROOT='/workspace/mina-king-pos/out'
const srv=http.createServer((req,res)=>{let p=decodeURIComponent(req.url.split('?')[0]); if(p==='/')p='/index.html'; let f=path.join(ROOT,p)
 if(!fs.existsSync(f)||fs.statSync(f).isDirectory()){ if(fs.existsSync(f+'.html')) f=f+'.html'; else if(fs.existsSync(path.join(f,'index.html'))) f=path.join(f,'index.html'); else {res.writeHead(404);return res.end('nf')} }
 const ext=path.extname(f); const t={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.png':'image/png','.svg':'image/svg+xml','.ico':'image/x-icon','.json':'application/json','.webmanifest':'application/manifest+json'}[ext]||'application/octet-stream'
 res.writeHead(200,{'content-type':t}); fs.createReadStream(f).pipe(res)})
await new Promise(r=>srv.listen(6129,r))
const B='http://127.0.0.1:6129'
const br=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']})
const ctx=await br.newContext({viewport:{width:1440,height:1000},locale:'ar-EG'})
const p=await ctx.newPage(); p.setDefaultTimeout(9000)
const errs=[]; p.on('pageerror',e=>errs.push(String(e).slice(0,140)))
await p.goto(B+'/',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1000)
await p.fill('input[autocomplete="username"]','minafoodics@gmail.com'); await p.fill('input[autocomplete="current-password"]','King@2026')
await p.click('button[type="submit"]'); await p.waitForTimeout(2500)

const data = async () => p.evaluate(() => new Promise((resolve) => {
  const req = indexedDB.open('kingpos')
  req.onsuccess = () => {
    const db = req.result
    const tx = db.transaction('kv', 'readonly')
    const g = tx.objectStore('kv').get('mkp.data.v1')
    g.onsuccess = () => resolve(g.result)
  }
}))
const before = await data()
const beefBefore = before.stockItems.find((s) => s.id === 'si_beef').qty
const chickBefore = before.stockItems.find((s) => s.id === 'si_chickpeas')?.qty
const kofta = before.products.find((x) => x.id === 'p_kofta')
console.log('beef before:', beefBefore, '| kofta price:', kofta.price, '| taxInclusive:', before.businesses[0].taxInclusive, '| taxRate:', before.businesses[0].taxRate)

// sell one kofta through the POS
await p.goto(B+'/pos',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1800)
const item = p.locator('button').filter({hasText:'كفتة مشوية'}).last()
await item.waitFor({state:'attached'})
await item.scrollIntoViewIfNeeded().catch(()=>{})
await item.click({force:true}).catch(async()=>{ await item.evaluate(el=>el.click()) })
await p.waitForTimeout(1200)
const payBtn = p.locator('button').filter({hasText:'الدفع'}).last()
if (!(await payBtn.count())) { await p.screenshot({path:'/downloads/p0-pos-state.png'}); throw new Error('no pay button after adding item') }
await payBtn.click(); await p.waitForTimeout(1400)
const confirm = p.locator('button').filter({hasText:/تأكيد|تم الدفع|إتمام|تحصيل|كاش/}).last()
if (await confirm.count()) { await confirm.click().catch(()=>{}); await p.waitForTimeout(1800) }

const after = await data()
const beefAfter = after.stockItems.find((s) => s.id === 'si_beef').qty
const lastSale = after.sales[0]
console.log('beef after:', beefAfter, '| deducted:', Math.round((beefBefore - beefAfter) * 1000) / 1000)
console.log('last sale total:', lastSale?.total, 'subtotal:', lastSale?.subtotal, 'tax:', lastSale?.tax)
console.log('kofta recipe lines:', JSON.stringify(before.recipes.filter(r=>r.ownerId==='p_kofta')))
console.log('DEDUCTION OK:', Math.abs((beefBefore - beefAfter) - 0.18) < 0.001)
const hum = before.recipes.filter(r=>r.ownerId==='p_hummus')
console.log('hummus recipe:', JSON.stringify(hum))
console.log('errors:', errs)
await br.close(); srv.close()
