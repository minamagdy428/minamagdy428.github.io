import http from 'http'; import fs from 'fs'; import path from 'path'
import { chromium } from 'playwright-core'
const ROOT='/workspace/mina-king-pos/out'
const srv=http.createServer((req,res)=>{let p=decodeURIComponent(req.url.split('?')[0]); if(p==='/')p='/index.html'; let f=path.join(ROOT,p)
 if(!fs.existsSync(f)||fs.statSync(f).isDirectory()){ if(fs.existsSync(f+'.html')) f=f+'.html'; else if(fs.existsSync(path.join(f,'index.html'))) f=path.join(f,'index.html'); else {res.writeHead(404);return res.end('nf')} }
 const ext=path.extname(f); const t={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.png':'image/png','.svg':'image/svg+xml','.ico':'image/x-icon','.json':'application/json','.webmanifest':'application/manifest+json'}[ext]||'application/octet-stream'
 res.writeHead(200,{'content-type':t}); fs.createReadStream(f).pipe(res)})
await new Promise(r=>srv.listen(6127,r))
const B='http://127.0.0.1:6127'
const br=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']})
const ctx=await br.newContext({viewport:{width:1440,height:1000},locale:'ar-EG'})
const p=await ctx.newPage(); p.setDefaultTimeout(8000)
const errs=[]; p.on('pageerror',e=>errs.push(String(e).slice(0,140)))
await p.goto(B+'/',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1000)
await p.fill('input[autocomplete="username"]','minafoodics@gmail.com'); await p.fill('input[autocomplete="current-password"]','King@2026')
await p.click('button[type="submit"]'); await p.waitForTimeout(2500)
let t=(await p.locator('body').innerText()).replace(/\s+/g,' ')
console.log('dashboard section cards:', t.includes('المحاسبي') && t.includes('الأونلاين'))
console.log('linktree button:', await p.locator('a[title*="شرح King POS"]').count())
await p.screenshot({path:'/downloads/kp-dashboard-sections.png'})
// go to accounting via card
await p.locator('a[href="/accounting"]').first().click(); await p.waitForTimeout(1800)
t=(await p.locator('body').innerText()).replace(/\s+/g,' ')
console.log('accounting page:', /وحدات المحاسبي/.test(t), '| hr link:', /الموارد البشرية/.test(t))
await p.screenshot({path:'/downloads/kp-accounting.png'})
// hr
await p.goto(B+'/hr',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1400)
t=(await p.locator('body').innerText()).replace(/\s+/g,' ')
console.log('hr page:', /المرتبات والحضور والتأمينات/.test(t))
// online
await p.goto(B+'/online',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1400)
t=(await p.locator('body').innerText()).replace(/\s+/g,' ')
console.log('online page:', /موقع أونلاين كامل/.test(t))
await p.screenshot({path:'/downloads/kp-online-section.png'})
// sidebar section switch visible?
console.log('section switcher buttons:', await p.getByRole('button',{name:/King POS/}).count())
console.log('errors:', errs)
await br.close(); srv.close()
