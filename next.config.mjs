/** @type {import('next').NextConfig} */
const nextConfig = {
  output: 'export',
  images: { unoptimized: true },
  reactStrictMode: false,
  eslint: { ignoreDuringBuilds: true },
  typescript: { ignoreBuildErrors: true },
  // keep build artefacts on a fast local disk when one is provided
  distDir: process.env.NEXT_DIST_DIR || '.next'
}
export default nextConfig
