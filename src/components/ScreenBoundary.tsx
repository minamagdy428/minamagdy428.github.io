'use client'
import { Component, type ReactNode } from 'react'

/**
 * 332: شاشة واحدة وقعت مكانت توقّع التطبيق كله (Application error).
 * الحد ده بيمسك الخطأ جوه الشاشة، بيسيب القايمة شغالة، وبيقول للمستخدم يعمل إيه.
 */
export default class ScreenBoundary extends Component<{ children: ReactNode; label: string }, { failed: boolean }> {
  constructor(props: { children: ReactNode; label: string }) {
    super(props)
    this.state = { failed: false }
  }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  componentDidCatch(error: Error, info: unknown) {
    // نسيب الأثر كامل على الصفحة كمان، مش الكونسول بس: أي وقعة في الإنتاج
    // لازم تتشال من غير ما نحتاج نعيد إنتاجها
    try {
      console.error('Mina King POS screen failed:', error, info)
      const key = 'mkp-last-crash'
      localStorage.setItem(
        key,
        JSON.stringify({ at: new Date().toISOString(), url: location.pathname, message: error?.message, stack: (error?.stack || '').slice(0, 2000) })
      )
    } catch {
      /* ignore */
    }
  }
  render() {
    if (!this.state.failed) return this.props.children
    return (
      <div className="max-w-md mx-auto mt-16 card card-pad text-center space-y-3">
        <div className="text-[16px] font-black text-coral">{this.props.label}</div>
        <p className="text-[12.5px] text-slate-400">
          الشاشة دي وقعت — بياناتك سليمة. جرّب تحديث الشاشة، ولو حصل تاني ابعت لنا اسم الشاشة.
        </p>
        <button className="btn-gold" onClick={() => this.setState({ failed: false })}>
          تحديث الشاشة
        </button>
      </div>
    )
  }
}
