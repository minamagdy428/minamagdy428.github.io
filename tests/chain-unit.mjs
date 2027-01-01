// اختبار وحدة لمنع الدوائر في التسلسل الإداري — بيشتغل بـnode عادي:
//   node tests/chain-unit.mjs
// بيعمل transpile لـ`src/lib/chain.ts` بـtypescript (devDependency) وبعدين
// بيستوردها كـdata URL، فبيختبر الكود الحقيقي مش نسخة مكررة منه.
import fs from 'node:fs'
import path from 'node:path'
import ts from 'typescript'

const file = path.join(process.cwd(), 'src/lib/chain.ts')
const source = fs.readFileSync(file, 'utf8')
const js = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 }
}).outputText
const mod = await import('data:text/javascript;base64,' + Buffer.from(js).toString('base64'))
const { wouldCycle, descendants, chainOf, chainIssues, approvalSteps } = mod

const B = 'biz-1'
const u = (id, extra = {}) => ({
  id,
  name: id,
  email: id + '@x.test',
  role: 'staff',
  businessIds: [B],
  branchIds: ['br-1'],
  permissions: [],
  active: true,
  isPlatformOwner: false,
  createdAt: '2026-01-01T00:00:00Z',
  ...extra
})

let pass = 0
let fail = 0
const check = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want)
  if (ok) pass += 1
  else {
    fail += 1
    console.error(`✗ ${name}: got ${JSON.stringify(got)} want ${JSON.stringify(want)}`)
  }
}

// أ → ب (ب مدير أ)
const a = u('a', { reportsTo: 'b' })
const b = u('b')
// دائرة مباشرة: أ → ب → أ
check('direct cycle blocked', wouldCycle([a, { ...b, reportsTo: 'a' }], 'b', 'a'), true)

// سلسلة طويلة: أ → ب → ج → أ
const c = u('c', { reportsTo: 'a' })
const chain3 = [a, { ...b, reportsTo: 'c' }, c]
check('long chain cycle blocked (c->a)', wouldCycle(chain3, 'c', 'a'), true)
// أ في السلسلة دي تحته ج اللي بيرفع لـأ: فإسناد أ لـب هو نفس الدائرة
check('long chain cycle blocked (a->b)', wouldCycle(chain3, 'a', 'b'), true)

// سلسلة سليمة: د → أ → ب
const d = u('d', { reportsTo: 'a' })
const healthy = [a, b, d]
check('healthy chain allowed', wouldCycle(healthy, 'd', 'a'), false)
check('chain of d reaches b', chainOf(healthy, 'd').map((x) => x.id), ['d', 'a', 'b'])
check('no issues on a healthy chain', chainIssues(healthy).length, 0)

// القايمة بتشيل كل التابعين (مش المباشرين بس)
check('descendants is transitive', descendants(healthy, 'b').map((x) => x.id).sort(), ['a', 'd'])

// مدير من بيزنس تاني = السلسلة بتقف (مش دائرة على بيزنس غريب)
const other = u('o', { businessIds: ['biz-2'] })
check('cross-business manager stops the chain', chainOf([u('x', { reportsTo: 'o' }), other], 'x').map((x) => x.id), ['x'])

// خطوات الاعتماد بتتقرأ من السلسلة
const mgr = u('m', { role: 'manager', reportsTo: 'acc' })
const acc = u('acc', { role: 'accountant', permissions: ['reports'], reportsTo: 'own' })
const own = u('own', { role: 'owner' })
const steps = approvalSteps([u('e', { reportsTo: 'm' }), mgr, acc, own], 'e')
check('approval steps: manager found', steps[0].ok, true)
check('approval steps: accountant found', steps[2].ok, true)
check('approval steps: owner found', steps[3].ok, true)
check('approval steps: no second manager', steps[1].ok, false)

console.log(`${pass} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)
