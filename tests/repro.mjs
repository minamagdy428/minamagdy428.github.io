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
await new Promise(r=>srv.listen(5305,r))
const B='http://127.0.0.1:5305'
const br=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']})
const c=await br.newContext({viewport:{width:390,height:844},locale:'ar-EG',isMobile:true,hasTouch:true})
const p=await c.newPage(); p.setDefaultTimeout(20000)
const errs=[]; p.on('pageerror',e=>errs.push(String(e).slice(0,400)))
p.on('console',m=>{ if(m.type()==='error') errs.push('CONSOLE: '+m.text().slice(0,300)) })
await p.goto(B+'/',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1200)
await p.fill('input[autocomplete="username"]','minafoodics@gmail.com'); await p.fill('input[autocomplete="current-password"]','King@2026')
await p.click('button[type="submit"]'); await p.waitForTimeout(2500)
// simulate OLD stored data: strip newer collections like a browser that visited an earlier build
await p.evaluate(async () => {
  const db = await new Promise((res,rej)=>{ const r=indexedDB.open('kingpos',1); r.onsuccess=()=>res(r.result); r.onerror=()=>rej(r.error) })
  const data = await new Promise((res,rej)=>{ const t=db.transaction('kv','readonly'); const q=t.objectStore('kv').get('mkp.data.v1'); q.onsuccess=()=>res(q.result); q.onerror=()=>rej(q.error) })
  delete data.rolePresets
  delete data.platform.availableLocales
  data.users.forEach(u=>{ delete u.locale; delete u.avatar })
  await new Promise((res,rej)=>{ const t=db.transaction('kv','readwrite'); t.objectStore('kv').put(data,'mkp.data.v1'); t.oncomplete=res; t.onerror=()=>rej(t.error) })
})
await p.goto(B+'/profile',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(2200)
const body = await p.locator('body').innerText()
console.log('has app error:', body.includes('Application error')||body.includes('client-side exception'))
console.log('errors:', errs.slice(0,5))
await p.screenshot({path:'/tmp/repro-profile.png',fullPage:false})
await br.close(); srv.close()
