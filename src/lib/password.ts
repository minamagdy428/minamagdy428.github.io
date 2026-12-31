/**
 * 360: قواعد الباسورد بقت أخف على أول خطوة: 8 حروف على الأقل مع حرف ورقم،
 * ومنع الباسوردات الشائعة. (قبل كده كانت 11 + كابيتال + سمول + رمز، وده كان
 * بيطرد الناس من أول شاشة.)
 */
export const PASSWORD_MIN = 8

/** باسوردات شائعة ممنوعة */
const COMMON = new Set([
  'password', 'password1', '12345678', '123456789', '1234567890', 'qwerty123', 'iloveyou',
  'admin123', 'welcome1', 'restaurant', 'mina1234', 'foodics1', 'abc12345', '00000000'
])

export type PasswordCheck = { ok: boolean; problems: string[] }

export function checkPassword(pw: string): PasswordCheck {
  const problems: string[] = []
  if (!pw || pw.length < PASSWORD_MIN) problems.push('min')
  // 360: حرف واحد ورقم واحد كفاية — الباقي مؤشر قوة في الواجهة مش شرط
  if (!/[A-Za-z]/.test(pw)) problems.push('letter')
  if (!/[0-9]/.test(pw)) problems.push('digit')
  if (COMMON.has(String(pw || '').toLowerCase())) problems.push('common')
  return { ok: problems.length === 0, problems }
}

/** A strong temporary password a manager can hand to a new staff member. */
export function randomPassword(len = 14): string {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ'
  const lower = 'abcdefghijkmnopqrstuvwxyz'
  const digits = '23456789'
  const symbols = '@#$%&*!?+-='
  const all = upper + lower + digits + symbols
  const pick = (set: string) => set[Math.floor(Math.random() * set.length)]
  const chars = [pick(upper), pick(lower), pick(digits), pick(symbols)]
  while (chars.length < len) chars.push(pick(all))
  for (let i = chars.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[chars[i], chars[j]] = [chars[j], chars[i]]
  }
  return chars.join('')
}
