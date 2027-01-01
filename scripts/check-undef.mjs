// فحص الأسماء الغير معرّفة: أي متغير/مكوّن مستخدم من غير import أو تعريف
// بيكسر الصفحة وقت التشغيل وnext build مامسكوش (ignoreBuildErrors).
// الحالة دي وقعت ديالوج الاسترجاع مرتين (Field من غير import).
// بنشغّل tsc بإعدادات المشروع وبنسقط الرفعة على أخطاء «Cannot find name»
// و«استخدام قبل التعريف» (TS2448/TS2454) — النوع التاني ده اللي وقّع الموقع
// مرتين في يوم واحد: حارس الوردية اللي قرا `sale` قبل تعريفه بـ42 سطر
// (`ReferenceError: Cannot access 'v' before initialization`) والـeffect اللي
// قرا `business` قبل تعريفه. الاتنين `next build` عدّاهم.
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
  .filter((l) => /error TS(2304|2552|2448|2454)\b/.test(l))

if (lines.length) {
  console.error('undefined names / use-before-declaration (would crash at runtime):')
  for (const l of lines) console.error('  ' + l)
  console.error(`\n${lines.length} undefined name(s) — missing import or definition. Build stopped.`)
  process.exit(1)
}
console.log('undef check: ok')
