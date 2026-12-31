'use client'
import { useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { useApp } from '@/state/store'
import { useT } from '@/i18n/useT'
import { Badge, Card, SectionTitle, useToast } from '@/components/ui'
import { Icon } from '@/components/icons'
import { LearnArt } from '@/components/learn-art'
import { GEMINI_MODEL, GEMINI_SYSTEM, LEARN_TOPICS, learnCorpus, localAnswer, topicById } from '@/lib/learn'

type Turn = { q: string; a: string; source: 'local' | 'gemini'; topicId?: string; suggestions?: string[] }

export default function LearnPage() {
  const { tx } = useT()
  const { business, update } = useApp()
  const toast = useToast()
  const key = (business?.aiKey || '').trim()
  const [q, setQ] = useState('')
  const [filter, setFilter] = useState('')
  const [turns, setTurns] = useState<Turn[]>([])
  const [build, setBuild] = useState<{ build: string; at: string } | null>(null)
  useEffect(() => {
    fetch('/version.json')
      .then((r) => (r.ok ? r.json() : null))
      .then((v) => v && setBuild(v))
      .catch(() => undefined)
  }, [])
  const [busy, setBusy] = useState(false)
  const [open, setOpen] = useState<string | null>(null)
  const boxRef = useRef<HTMLDivElement>(null)

  const topics = useMemo(() => {
    const f = filter.trim()
    if (!f) return LEARN_TOPICS
    return LEARN_TOPICS.filter((t) => (t.title + ' ' + t.summary + ' ' + t.steps.join(' ')).includes(f))
  }, [filter])

  const askGemini = async (question: string): Promise<string | null> => {
    try {
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${encodeURIComponent(key)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: GEMINI_SYSTEM }] },
          contents: [{ role: 'user', parts: [{ text: `محتوى كينج بيو إديوكيشن:\n${learnCorpus()}\n\nالسؤال: ${question}` }] }],
          generationConfig: { temperature: 0.2, maxOutputTokens: 600 }
        })
      })
      if (!res.ok) {
        if (res.status === 400 || res.status === 403) toast.push(tx('مفتاح Gemini مش مقبول — راجع المفتاح في الإعدادات'), 'err')
        else toast.push(`${tx('المساعد مش متاح دلوقتي')} (${res.status})`, 'err')
        return null
      }
      const json = await res.json()
      const text = json?.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text || '').join('') || ''
      return text.trim() || null
    } catch {
      toast.push(tx('مفيش نت للمساعد — بجاوب من محتوى الإديوكيشن'), 'err')
      return null
    }
  }

  const ask = async () => {
    const question = q.trim()
    if (!question || busy) return
    setBusy(true)
    let answer: Turn | null = null
    if (key) {
      const text = await askGemini(question)
      if (text) answer = { q: question, a: text, source: 'gemini' }
    }
    if (!answer) {
      const local = localAnswer(question)
      if (local.topicId) {
        const t = topicById(local.topicId)!
        answer = { q: question, a: '', source: 'local', topicId: t.id }
      } else {
        answer = { q: question, a: '', source: 'local', suggestions: local.suggestions }
      }
    }
    setTurns((t) => [...t, answer as Turn])
    setQ('')
    setBusy(false)
    setTimeout(() => boxRef.current?.scrollTo({ top: boxRef.current.scrollHeight, behavior: 'smooth' }), 60)
  }

  const topic = open ? topicById(open) : null
  useEffect(() => {
    if (open && typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' })
  }, [open])

  return (
    <div className="space-y-4">
      <SectionTitle
        title={tx('كينج إديوكيشن')}
        hint={tx('شرح مكتوب بالصور لكل حاجة في النظام — منفصل تمامًا عن فيديوهات الشرح')}
      />

      {/* ---------- المساعد ---------- */}
      <Card className="p-3 space-y-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2">
            <div className="w-9 h-9 rounded-xl bg-gold-400/15 border border-gold-400/30 grid place-items-center">
              <Icon name="spark" size={17} className="text-gold-300" />
            </div>
            <div>
              <div className="font-extrabold text-[13.5px]">{tx('اسأل مساعد كينج بيو')}</div>
              <div className="text-[11.5px] text-slate-500">
                {key ? tx('بيجاوب بمفتاح Gemini بتاعك') : tx('بيجاوب من محتوى الإديوكيشن — بدون مفتاح')}
              </div>
            </div>
          </div>
          <Badge tone={key ? 'mint' : 'slate'}>{key ? 'Gemini' : tx('بحث محلي')}</Badge>
        </div>

        <div ref={boxRef} className="space-y-2 max-h-[320px] overflow-y-auto">
          {turns.length === 0 && (
            <div className="text-[12.5px] text-slate-400 leading-6">
              {tx('اسأل أي حاجة عن النظام: «إزاي أعمل مرتجع؟» أو «إزاي أضيف باركود؟» أو «فين تقرير الضريبة؟»')}
            </div>
          )}
          {turns.map((t, i) => (
            <div key={i} className="space-y-1.5">
              <div className="text-[12.5px] font-bold text-gold-200">{t.q}</div>
              <div className="text-[12.5px] leading-6 whitespace-pre-wrap bg-ink-800/60 rounded-xl p-2.5">
                {t.topicId ? (
                  <>
                    <div className="font-extrabold">{tx(topicById(t.topicId)!.title)}</div>
                    <div>{tx(topicById(t.topicId)!.summary)}</div>
                    <div className="mt-1">
                      {topicById(t.topicId)!.steps.slice(0, 4).map((s, i) => (
                        <div key={i}>{`${i + 1}. ${tx(s)}`}</div>
                      ))}
                    </div>
                    {topicById(t.topicId)!.tips?.length ? <div className="mt-1">{`${tx('نصيحة')}: ${tx(topicById(t.topicId)!.tips![0])}`}</div> : null}
                    <div className="mt-1 text-slate-400">{`${tx('افتح الشاشة')}: ${topicById(t.topicId)!.link || '/dashboard'}`}</div>
                  </>
                ) : (
                  <>
                    <div>{tx('مش لاقي الموضوع ده في محتوى الإديوكيشن. المواضيع المتاحة:')}</div>
                    {(t.suggestions || []).map((id) => (
                      <div key={id}>{`• ${tx(topicById(id)!.title)}`}</div>
                    ))}
                  </>
                )}
                {t.a}
                <div className="mt-1.5 flex items-center gap-2">
                  <Badge tone={t.source === 'gemini' ? 'mint' : 'slate'}>{t.source === 'gemini' ? 'Gemini' : tx('بحث محلي')}</Badge>
                  {t.topicId && (
                    <button className="text-[11.5px] text-sky-300 underline" onClick={() => setOpen(t.topicId!)}>
                      {tx('افتح الموضوع')}
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>

        <div className="flex gap-2">
          <input
            className="input flex-1"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && ask()}
            placeholder={tx('اكتب سؤالك هنا')}
          />
          <button className="btn btn-gold" onClick={ask} disabled={busy}>
            {busy ? tx('بيسأل...') : tx('اسأل')}
          </button>
        </div>
        {!key && (
          <div className="text-[11.5px] text-slate-500">
            {tx('عايز ردود أذكى؟ ضيف مفتاح Gemini المجاني من')}{' '}
            <Link href="/settings" className="text-gold-300 underline">
              {tx('الإعدادات')}
            </Link>
          </div>
        )}
      </Card>

      {/* ---------- المواضيع ---------- */}
      {!topic && (
      <>
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[200px]">
          <input className="input w-full ps-9" value={filter} onChange={(e) => setFilter(e.target.value)} placeholder={tx('دوّر على موضوع')} />
          <Icon name="search" size={16} className="absolute start-3 top-1/2 -translate-y-1/2 text-slate-500" />
        </div>
        <Badge tone="slate">{`${topics.length} ${tx('موضوع')}`}</Badge>
      </div>

      <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-3">
        {topics.map((t) => (
          <button key={t.id} onClick={() => setOpen(t.id)} className="text-start card-pad hover:border-gold-400/40 transition-colors">
            <div className="text-gold-300/80">
              <LearnArt kind={t.art} className="w-full h-32" />
            </div>
            <div className="font-extrabold text-[14px] mt-2">{tx(t.title)}</div>
            <div className="text-[12px] text-slate-400 leading-6 mt-1">{tx(t.summary)}</div>
            <div className="mt-2 flex items-center gap-1 text-[11.5px] text-gold-300">
              <Icon name="eye" size={14} /> {tx('افتح الشرح')}
            </div>
          </button>
        ))}
      </div>

      {topics.length === 0 && <Card className="p-6 text-center text-[13px] text-slate-400">{tx('مفيش موضوع بالاسم ده')}</Card>}
      {build && (
        <div className="text-[11px] text-slate-500 text-center pt-2" dir="ltr">
          build {build.build} · {build.at.slice(0, 16).replace('T', ' ')}
        </div>
      )}
      </>
      )}

      {/* ---------- تفاصيل موضوع ---------- */}
      {topic && (
        <Card className="p-0 overflow-hidden">
          <div className="w-full">
            <div className="flex items-center justify-between px-4 py-3 border-b border-white/10 bg-ink-800/60">
              <h3 className="font-extrabold text-[15px]">{tx(topic.title)}</h3>
              <button className="btn-dark py-1 px-2.5 text-[11.5px]" onClick={() => setOpen(null)}>
                {tx('رجوع للمواضيع')}
              </button>
            </div>
            <div className="p-4 space-y-3">
              <div className="text-gold-300/80">
                <LearnArt kind={topic.art} className="w-full h-44" />
              </div>
              <p className="text-[13px] text-slate-300 leading-7">{tx(topic.summary)}</p>
              <div className="space-y-2">
                {topic.steps.map((s, i) => (
                  <div key={i} className="flex gap-2.5 items-start">
                    <span className="shrink-0 w-6 h-6 rounded-full bg-gold-400/20 border border-gold-400/40 text-gold-200 text-[11.5px] font-extrabold grid place-items-center">
                      {i + 1}
                    </span>
                    <span className="text-[12.5px] leading-7">{tx(s)}</span>
                  </div>
                ))}
              </div>
              {topic.tips?.length ? (
                <div className="rounded-xl border border-sky-400/25 bg-sky-400/5 p-2.5">
                  <div className="text-[11.5px] font-bold text-sky-300 mb-1">{tx('نصيحة')}</div>
                  {topic.tips.map((t, i) => (
                    <div key={i} className="text-[12px] leading-6 text-slate-300">{tx(t)}</div>
                  ))}
                </div>
              ) : null}
              {topic.link && (
                <Link href={topic.link} className="btn btn-gold inline-flex" onClick={() => setOpen(null)}>
                  <Icon name="chevron" size={15} /> {tx('افتح الشاشة')}
                </Link>
              )}
            </div>
          </div>
        </Card>
      )}
    </div>
  )
}
