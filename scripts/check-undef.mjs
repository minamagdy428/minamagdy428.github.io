// فحص الأسماء الغير معرّفة: أي متغير/مكوّن مستخدم من غير import أو تعريف
// بيكسر الصفحة وقت التشغيل وnext build مامسكوش (ignoreBuildErrors).
// الحالة دي وقعت ديالوج الاسترجاع مرتين (Field من غير import).
// بنشغّل tsc بإعدادات المشروع وبنسقط الرفعة على أخطاء «Cannot find name» بس،
// لأن باقي أخطاء الأنواع القديمة لسه بتتصلح تدريجيًا.
import { execSync } from 'node:child_process'

let out = ''
try {
  out = execSync('npx tsc --noEmit', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
} catch (e) {
  out = String(e.stdout || '') + String(e.stderr || '')
}

const lines = out
  .split('\n')
  .map((l) => l.trim())
  .filter((l) => /error TS(2304|2552)\b/.test(l))

if (lines.length) {
  console.error('undefined names (would crash at runtime):')
  for (const l of lines) console.error('  ' + l)
  console.error(`\n${lines.length} undefined name(s) — missing import or definition. Build stopped.`)
  process.exit(1)
}
console.log('undef check: ok')
