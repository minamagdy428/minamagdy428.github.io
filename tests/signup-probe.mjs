const SB='https://zvtpnnigyqcruayeujuz.supabase.co'
const KEY='sb_publishable_piKvLLlPb4munKKtGj5NXw_4x_1LEyz'
const r = await fetch(SB+'/auth/v1/signup',{method:'POST',headers:{'Content-Type':'application/json',apikey:KEY},body:JSON.stringify({email:`probe.${Date.now().toString(36)}@example.com`,password:'TestPass!2026'})})
console.log(r.status, (await r.text()).slice(0,300))
