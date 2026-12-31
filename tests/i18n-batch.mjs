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
await new Promise(r=>srv.listen(5331,r))
const B='http://127.0.0.1:5331'
const br=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']})
const p=await (await br.newContext({viewport:{width:1400,height:1000},locale:'ar-EG'})).newPage()
p.setDefaultTimeout(20000)
const errs=[]; p.on('pageerror',e=>errs.push(String(e).slice(0,200)))
await p.goto(B+'/',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1000)
await p.fill('input[autocomplete="username"]','minafoodics@gmail.com'); await p.fill('input[autocomplete="current-password"]','King@2026')
await p.click('button[type="submit"]'); await p.waitForTimeout(2200)
await p.goto(B+'/profile',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(2000)
await p.locator('button').filter({hasText:'الإنجليزية'}).first().click(); await p.waitForTimeout(700)
for (const path of ['/orders','/customers','/staff','/appointments']) {
  await p.goto(B+path,{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1600)
  const t = await p.locator('body').innerText()
  const crash = t.includes('خطأ غير متوقع')
  const ar = (t.match(/[ء-ي]{4,}/g)||[]).filter(x=>!/^(مطعم|البركة|الفرع|الرئيسي|المعادي|مينا|شحاتة|عبد الله|محمود|سارة|أحمد|فتحي|كريم|علي|حسن)$/.test(x))
  console.log(path, crash ? 'CRASH' : 'ok', '| arabic left:', ar.slice(0,6).join(','))
  await p.screenshot({path:`/tmp/i18n${path.replace('/','_')}.png`,fullPage:false})
}
console.log('errors:', errs.slice(0,3))
await br.close(); srv.close()
