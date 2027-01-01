/**
 * QR بيتحمّل عند الحاجة بس (أول إيصال/QR على الشاشة). كانت `qrcode` مستوردة
 * استاتيك في `Receipt`، فكل صفحة فيها إيصال كانت بتنزّل ٢٣ كيلو مكتبة كاملة
 * قبل ما حد يطلب QR أصلًا.
 */
export async function qrDataURL(text: string, opts?: { width?: number; margin?: number }): Promise<string> {
  const mod = (await import('qrcode')) as unknown as { default?: { toDataURL: (t: string, o?: unknown) => Promise<string> }; toDataURL?: (t: string, o?: unknown) => Promise<string> }
  const lib = mod.default || mod
  return lib.toDataURL(text, opts || { width: 180, margin: 0 })
}
