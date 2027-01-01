/**
 * bcrypt بتتحمّل عند أول هاش/تحقق بس. كانت مستوردة استاتيك، فكل صفحة في
 * التطبيق (حتى /pos) كانت بتنزّل ٢٠ كيلو منها وهي مش محتاجاها.
 */
type BcryptLib = {
  hash: (v: string, rounds: number) => Promise<string>
  compare: (v: string, h: string) => Promise<boolean>
}
let bcryptLib: BcryptLib | null = null
async function bcrypt(): Promise<BcryptLib> {
  if (!bcryptLib) {
    const mod = (await import('bcryptjs')) as unknown as { default?: BcryptLib } & BcryptLib
    bcryptLib = (mod.default || mod) as BcryptLib
  }
  return bcryptLib
}

/**
 * كلمات المرور: bcrypt (سيرفر-قابل للتحقق) + توافق مع القديم.
 *
 * ليه bcrypt مش pbkdf2: الجهاز النضيف بيعمل دخول من غير أي جلسة سحابية، فلازم
 * السيرفر نفسه يقدر يتحقق من الباسورد (`crypt()` في Postgres بيتكلم bcrypt).
 * الهاش بيتزامن مع صف المستخدم (مش سر بيفتح الباسورد)، والنص الصريح عمره ما
 * بيتخزن ولا بيتزامن.
 */
const ROUNDS = 10

export function isHashed(value?: string | null): boolean {
  return typeof value === 'string' && (value.startsWith('$2a$') || value.startsWith('$2b$') || value.startsWith('$2y$'))
}

/** هاش قديم (pbkdf2) من إصدار سابق — لسه مقبول عند التحقق، وبيتحول لـbcrypt. */
function isLegacyHash(value?: string | null): boolean {
  return typeof value === 'string' && value.startsWith('pbkdf2$')
}

export async function hashPassword(password: string): Promise<string> {
  const lib = await bcrypt()
  return lib.hash(password, ROUNDS)
}

async function verifyLegacy(password: string, stored: string): Promise<boolean> {
  const [, iterRaw, saltB64, hash] = stored.split('$')
  const iterations = Number(iterRaw) || 120_000
  try {
    const raw = atob(saltB64)
    const salt = new Uint8Array(raw.length)
    for (let i = 0; i < raw.length; i++) salt[i] = raw.charCodeAt(i)
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits'])
    const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: salt as never, iterations, hash: 'SHA-256' }, key, 256)
    const bytes = new Uint8Array(bits)
    let got = ''
    for (let i = 0; i < bytes.length; i++) got += String.fromCharCode(bytes[i])
    return btoa(got) === hash
  } catch {
    return false
  }
}

/** True when `password` matches `stored` — bcrypt, a legacy hash, or an old plain-text row. */
export async function verifyPassword(password: string, stored?: string | null): Promise<boolean> {
  if (!stored) return false
  if (isHashed(stored)) {
    try {
      const lib = await bcrypt()
      return await lib.compare(password, stored)
    } catch {
      return false
    }
  }
  if (isLegacyHash(stored)) return verifyLegacy(password, stored)
  return stored === password
}

/** Rows that still hold something other than a bcrypt hash, so they can be converted. */
export function needsHashing(row: { password?: string; passwordHash?: string }): boolean {
  if (row.password) return true
  return !!row.passwordHash && !isHashed(row.passwordHash)
}
