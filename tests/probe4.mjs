import { chromium } from 'playwright-core'
const B='http://127.0.0.1:5301'
const br=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']})
const c=await br.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,locale:'ar-EG'})
const p=await c.newPage(); p.setDefaultTimeout(12000)
await p.goto(B+'/',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(900)
await p.fill('input[autocomplete="username"]','minafoodics@gmail.com'); await p.fill('input[autocomplete="current-password"]','123456')
await p.click('button[type="submit"]'); await p.waitForTimeout(2600)
await p.goto(B+'/dashboard',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(1500)
const info=await p.evaluate(()=>{
  const vw=document.documentElement.clientWidth
  const out=[]
  document.querySelectorAll('*').forEach(el=>{const r=el.getBoundingClientRect(); if(r.right>vw+1||r.left<-1){out.push({tag:el.tagName,cls:(el.className||'').toString().slice(0,70),left:Math.round(r.left),right:Math.round(r.right),w:Math.round(r.width)})}})
  return {vw, scrollW: document.documentElement.scrollWidth, offenders: out.filter(o=>o.tag!=='path'&&o.tag!=='svg'&&o.tag!=='g'&&o.tag!=='rect'&&o.tag!=='circle'&&o.tag!=='line').slice(0,10)}
})
console.log(JSON.stringify(info,null,1))
await br.close()
