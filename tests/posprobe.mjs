import http from 'http'; import fs from 'fs'; import path from 'path'
import { chromium } from 'playwright-core'
const ROOT='/workspace/mina-king-pos/out'
const srv=http.createServer((req,res)=>{let p=decodeURIComponent(req.url.split('?')[0]); if(p==='/')p='/index.html'; let f=path.join(ROOT,p)
 if(!fs.existsSync(f)||fs.statSync(f).isDirectory()){ if(fs.existsSync(f+'.html')) f=f+'.html'; else if(fs.existsSync(path.join(f,'index.html'))) f=path.join(f,'index.html'); else {res.writeHead(404);return res.end('nf')} }
 const ext=path.extname(f); const t={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.png':'image/png','.svg':'image/svg+xml','.ico':'image/x-icon','.json':'application/json','.webmanifest':'application/manifest+json'}[ext]||'application/octet-stream'
 res.writeHead(200,{'content-type':t}); fs.createReadStream(f).pipe(res)})
await new Promise(r=>srv.listen(6130,r))
const B='http://127.0.0.1:6130'
const br=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']})
const p=await (await br.newContext({viewport:{width:1440,height:1000},locale:'ar-EG'})).newPage(); p.setDefaultTimeout(8000)
await p.goto(B+'/',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(900)
await p.fill('input[autocomplete="username"]','minafoodics@gmail.com'); await p.fill('input[autocomplete="current-password"]','King@2026')
await p.click('button[type="submit"]'); await p.waitForTimeout(2400)
await p.goto(B+'/pos',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(2000)
const btns=(await p.locator('button').allInnerTexts()).filter(Boolean)
console.log('buttons count', btns.length)
console.log(JSON.stringify(btns.slice(0,25)))
await p.locator('button').filter({hasText:'حمص بالطحينة'}).last().click()
await p.waitForTimeout(900)
const b2=(await p.locator('button').allInnerTexts()).filter(Boolean)
console.log('after add:', JSON.stringify(b2.filter(x=>/دفع|تحصيل|إتمام|تأكيد|فاتورة/.test(x)).slice(0,12)))
await br.close(); srv.close()
