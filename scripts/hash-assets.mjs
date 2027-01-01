/**
 * 473: Next في الـstatic export بيسمّي الشانكات بنفس الاسم كل بناء
 * (`/_next/static/chunks/app/(app)/orders/page-<hash>.js` بنفس الـhash مع محتوى
 * مختلف). النتيجة: CDN والمتصفح يفضلوا يخدموا الشانك القديم لحد 10 دقايق،
 * والإصلاحات تبان «مش موجودة» وهي منشورة.
 *
 * الحل: بعد الـexport بننقل مجلد الأصول لاسم فيه بصمة البناء، وبنعيد كتابة
 * كل الإشارات ليه في HTML/JS/CSS. اسم جديد كل بناء = مفيش كاش قديم يخدم.
 */
import { readdirSync, renameSync, statSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { join, extname } from 'node:path'

const OUT = 'out'
const NEXT = join(OUT, '_next')
if (!existsSync(NEXT)) {
  console.log('[hash-assets] no out/_next — skipped')
  process.exit(0)
}

let stamp = String(Date.now())
try {
  const v = JSON.parse(readFileSync(join('public', 'version.json'), 'utf8'))
  if (v && v.build) stamp = String(v.build)
} catch {
  /* fall back to timestamp */
}
const dir = `_next-${stamp}`
const target = join(OUT, dir)
// a rebuild with the same stamp: drop the old copy first
try {
  if (existsSync(target)) {
    renameSync(target, join(OUT, `_next-old-${Date.now()}`))
  }
} catch {
  /* ignore */
}
renameSync(NEXT, target)

const TEXT = new Set(['.html', '.js', '.css', '.json', '.txt', '.webmanifest'])
let touched = 0
const walk = (d) => {
  for (const name of readdirSync(d)) {
    const p = join(d, name)
    const st = statSync(p)
    if (st.isDirectory()) {
      walk(p)
      continue
    }
    if (!TEXT.has(extname(name))) continue
    const src = readFileSync(p, 'utf8')
    if (!src.includes('/_next/')) continue
    writeFileSync(p, src.split('/_next/').join(`/${dir}/`))
    touched += 1
  }
}
walk(OUT)
console.log(`[hash-assets] assets moved to ${dir} · rewrote ${touched} files`)
