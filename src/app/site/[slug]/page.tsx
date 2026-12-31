import { buildSeed } from '@/lib/seed'
import SiteRedirect from './SiteRedirect'

/** Slugs known at build time; a real account's slug still works through /site?b= */
export function generateStaticParams() {
  return buildSeed().businesses.map((b) => ({ slug: b.slug }))
}

export default async function SiteSlugPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  return <SiteRedirect slug={slug} />
}
