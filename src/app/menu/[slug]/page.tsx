import { buildSeed } from '@/lib/seed'
import PublicMenuPage from './MenuClient'

export function generateStaticParams() {
  return buildSeed().businesses.map((b) => ({ slug: b.slug }))
}


export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  return <PublicMenuPage slug={slug} />
}
