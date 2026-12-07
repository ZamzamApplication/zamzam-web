/** @type {import('next').NextConfig} */
const { PHASE_DEVELOPMENT_SERVER } = require('next/constants')

const apiOrigin = process.env.API_URL || process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000'
const production = process.env.NODE_ENV === 'production'

const securityHeaders = [
  {
    key: 'Content-Security-Policy',
    value: [
      "default-src 'self'",
      // Next's development compiler evaluates modules, so dev-only unsafe-eval keeps
      // hydration working without widening the production policy.
      `script-src 'self' 'unsafe-inline'${production ? '' : " 'unsafe-eval'"}`,
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob: https://zamzam-api.fly.dev",
      "media-src 'self'",
      `connect-src 'self'${production ? '' : ' ws: wss:'}`,
      "font-src 'self' data:",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "frame-ancestors 'none'",
      ...(production ? ['upgrade-insecure-requests'] : []),
    ].join('; '),
  },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Permissions-Policy', value: 'camera=(), geolocation=(), microphone=()' },
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
]

const nextConfig = {
  output: 'standalone',
  outputFileTracingRoot: __dirname,
  // FastAPI uses trailing slashes for collection routes. Letting Next remove
  // them causes FastAPI to redirect the browser to its public origin, which
  // bypasses the same-origin session proxy and drops the web session cookie.
  skipTrailingSlashRedirect: true,
  async rewrites() {
    return [
      { source: '/api/:path*/', destination: `${apiOrigin}/:path*/` },
      { source: '/api/:path*', destination: `${apiOrigin}/:path*` },
    ]
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          ...securityHeaders,
          ...(production ? [{
            key: 'Strict-Transport-Security',
            value: 'max-age=31536000; includeSubDomains',
          }] : []),
        ],
      },
      {
        source: '/sw.js',
        headers: [
          { key: 'Cache-Control', value: 'no-cache, no-store, must-revalidate' },
          { key: 'Service-Worker-Allowed', value: '/' },
        ],
      },
    ]
  },
}

module.exports = (phase) => ({
  ...nextConfig,
  // Development servers write files that would otherwise overwrite production build artifacts.
  ...(phase === PHASE_DEVELOPMENT_SERVER && {
    distDir: process.env.ZAMZAM_ISOLATED_PREVIEW === '1' ? '.next-preview' : '.next-dev',
  }),
})
