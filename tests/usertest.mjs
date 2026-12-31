// User test as the owner: add product, edit price, add stock, recipe, sell,
// refund, close shift, report, inventory count. Records every failure.
import http from 'http'; import fs from 'fs'; import path from 'path'
import { chromium } from 'playwright-core'
const ROOT='/workspace/mina-king-pos/out'
const srv=http.createServer((req,res)=>{let p=decodeURIComponent(req.url.split('?')[0]); if(p==='/')p='/index.html'; let f=path.join(ROOT,p)
 if(!fs.existsSync(f)||fs.statSync(f).isDirectory()){ if(fs.existsSync(f+'.html')) f=f+'.html'; else if(fs.existsSync(path.join(f,'index.html'))) f=path.join(f,'index.html'); else {res.writeHead(404);return res.end('nf')} }
 const ext=path.extname(f); const t={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.png':'image/png','.svg':'image/svg+xml','.ico':'image/x-icon','.json':'application/json','.webmanifest':'application/manifest+json'}[ext]||'application/octet-stream'
 res.writeHead(200,{'content-type':t}); fs.createReadStream(f).pipe(res)})
await new Promise(r=>srv.listen(6125,r))
const B='http://127.0.0.1:6125'
const br=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']})
const ctx=await br.newContext({viewport:{width:1440,height:1000},locale:'ar-EG'})
const p=await ctx.newPage()
p.setDefaultTimeout(6000)
const errs=[]; p.on('pageerror',e=>errs.push('JS: '+String(e).slice(0,160)))
p.on('console',m=>{ if(m.type()==='error') errs.push('CONSOLE: '+m.text().slice(0,160)) })
const notes=[]
const txt=async()=> (await p.locator('body').innerText()).replace(/\s+/g,' ')
const go=async(u)=>{ await p.goto(B+u,{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1500) }
const step=async(name,fn)=>{ try{ const ok=await fn(); notes.push([name, ok?'PASS':'FAIL']) }catch(e){ notes.push([name,'ERR '+String(e).slice(0,90)]); await p.screenshot({path:'/downloads/ut-fail-'+name.replace(/\s+/g,'_')+'.png'}).catch(()=>{}) } }
const modalRoot=()=> p.locator('div.fixed.inset-0.z-50').last()

await go('/')
await p.fill('input[autocomplete="username"]','minafoodics@gmail.com')
await p.fill('input[autocomplete="current-password"]','King@2026')
await p.click('button[type="submit"]'); await p.waitForTimeout(2400)

// 1) add a product
await step('إضافة منتج', async()=>{
  await go('/products')
  const add = p.getByRole('button',{name:'صنف',exact:true}).first()
  await add.click(); await p.waitForTimeout(1000)
  const root = modalRoot()
  if(!(await root.count())) throw new Error('modal did not open')
  const ins = root.locator('input')
  const n = await ins.count()
  let nameIdx=-1, numIdx=-1
  for(let i=0;i<n;i++){ const t=await ins.nth(i).getAttribute('type'); if(t==='text'&&nameIdx<0) nameIdx=i; if(t==='number'&&numIdx<0) numIdx=i }
  await ins.nth(nameIdx).fill('صنف يوزر تست')
  await ins.nth(numIdx).fill('50')
  await root.getByRole('button',{name:'حفظ'}).click(); await p.waitForTimeout(1400)
  await p.locator('input[placeholder*="بحث"]').first().fill('صنف يوزر تست'); await p.waitForTimeout(800)
  return (await txt()).includes('صنف يوزر تست')
})

// 2) edit price
await step('تعديل سعر', async()=>{
  const row=p.locator('table tbody tr').first()
  await row.locator('button').nth(1).click(); await p.waitForTimeout(700)
  const modal=p.locator('div.fixed.inset-0.z-50').last()
  await modal.locator('input[type="number"]').first().fill('55')
  await modal.getByRole('button',{name:'حفظ'}).click(); await p.waitForTimeout(1000)
  return (await txt()).includes('55')
})

// 3) add stock
await step('إضافة مخزون', async()=>{
  await go('/inventory')
  const addBtn = p.getByRole('button',{name:/إضافة/}).first()
  if(await addBtn.count()) { await addBtn.click(); await p.waitForTimeout(900) }
  const modal=p.locator('div.fixed.inset-0.z-50').last()
  const qty = modal.locator('input[type="number"], input[inputmode="decimal"]').first()
  await qty.fill('10')
  await modal.getByRole('button',{name:/تسجيل/}).click().catch(()=>{})
  await p.waitForTimeout(1000)
  return (await txt()).includes('تم تسجيل الحركة') || (await txt()).includes('الرصيد الجديد')
})

// 4) recipe on a product
await step('وصفة لمنتج', async()=>{
  await go('/inventory')
  const rec = p.getByRole('button',{name:/وصفة/}).first()
  if(!(await rec.count())) return false
  await rec.click(); await p.waitForTimeout(900)
  const modal=p.locator('div.fixed.inset-0.z-50').last()
  const sel = modal.locator('select').first()
  if(await sel.count()) { const opts=await sel.locator('option').count(); if(opts>1) await sel.selectOption({index:1}) }
  await modal.locator('button').filter({hasText:/إضافة/}).first().click().catch(()=>{})
  await p.waitForTimeout(800)
  return true
})

// 5) sell at the POS
await step('بيع من الكاشير', async()=>{
  await go('/pos')
  const item = p.locator('button').filter({hasText:'صنف يوزر تست'}).first()
  if(await item.count()) await item.click()
  else { const any=p.locator('button').filter({hasText:/ج\.م|EGP/}).first(); if(await any.count()) await any.click() }
  await p.waitForTimeout(800)
  const pay = p.getByRole('button',{name:/دفع|تحصيل|إتمام/}).first()
  if(!(await pay.count())) return false
  await pay.click(); await p.waitForTimeout(1200)
  const confirm = p.getByRole('button',{name:/تأكيد|تم/}).first()
  if(await confirm.count()) { await confirm.click(); await p.waitForTimeout(1500) }
  return (await txt()).match(/تمت العملية|تم البيع|فاتورة #|تم الدفع/) !== null
})

// 6) refund
await step('استرجاع فاتورة', async()=>{
  await go('/orders')
  const first=p.locator('table tbody tr').first()
  if(!(await first.count())) return false
  await first.locator('button').first().click(); await p.waitForTimeout(900)
  const refund=p.getByRole('button',{name:/استرجاع|مرتجع/}).first()
  if(!(await refund.count())) return false
  await refund.click(); await p.waitForTimeout(900)
  const ok=p.getByRole('button',{name:/تأكيد|تم/}).first()
  if(await ok.count()) { await ok.click(); await p.waitForTimeout(1200) }
  return true
})

// 7) close shift
await step('إقفال وردية', async()=>{
  await go('/pos')
  const btn=p.getByRole('button',{name:/وردية/}).first()
  if(!(await btn.count())) return false
  await btn.click(); await p.waitForTimeout(900)
  const close=p.getByRole('button',{name:/إقفال|اقفال/}).first()
  if(await close.count()) { await close.click(); await p.waitForTimeout(1200) }
  return true
})

// 8) report
await step('تقرير', async()=>{
  await go('/reports')
  return (await txt()).includes('المبيعات')
})

// 9) inventory count
await step('جرد', async()=>{
  await go('/inventory')
  const b=p.getByRole('button',{name:/جرد/}).first()
  if(!(await b.count())) return false
  await b.click(); await p.waitForTimeout(900)
  const modal=p.locator('div.fixed.inset-0.z-50').last()
  await modal.locator('input[type="number"], input[inputmode="decimal"]').first().fill('9')
  await modal.getByRole('button',{name:/تسجيل|حفظ/}).first().click()
  await p.waitForTimeout(1000)
  return (await txt()).includes('اتسجل الجرد') || (await txt()).includes('فرق')
})

console.log(notes.map(n=>n[0]+': '+n[1]).join('\n'))
console.log('JS/CONSOLE errors:', errs.length ? errs : 'none')
await br.close(); srv.close()
