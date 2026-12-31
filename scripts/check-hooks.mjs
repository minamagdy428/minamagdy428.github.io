// فحص سريع: أي hook مستخدم في ملف لازم يكون مستورد من react في نفس الملف.
// الحالة دي كسرت الكاشير مرة (useRef من غير import) وnext build مامسكهاش.
import { readFileSync } from 'node:fs'
import { execSync } from 'node:child_process'

const HOOKS = ['useRef', 'useState', 'useEffect', 'useMemo', 'useCallback', 'useReducer', 'useLayoutEffect', 'useContext']
const files = execSync("grep -rl 'use' src --include=*.tsx --include=*.ts", { encoding: 'utf8' }).trim().split('\n').filter(Boolean)
let bad = 0
for (const f of files) {
  const src = readFileSync(f, 'utf8')
  for (const h of HOOKS) {
    if (!new RegExp(`\\b${h}\\s*\\(`).test(src)) continue
    // import { useX } from 'react'  ·  import React, { useX } from 'react'  ·  React.useX
    const imported =
      new RegExp(`import[^;]*\\{[^}]*\\b${h}\\b[^}]*\\}\\s*from\\s*'react'`, 's').test(src) ||
      new RegExp(`React\\.${h}\\s*\\(`).test(src)
    if (!imported) {
      console.error(`missing import: ${h} in ${f}`)
      bad++
    }
  }
}
if (bad) {
  console.error(`\n${bad} hook(s) used without an import — the page would crash at runtime.`)
  process.exit(1)
}
console.log('hooks check: ok')
