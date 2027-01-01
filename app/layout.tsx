import type { Metadata, Viewport } from 'next'
import { Geist_Mono, Inter, Noto_Sans_HK } from 'next/font/google'

import { env } from '@/lib/env'
import { DynamicToaster } from '@/components/dynamic-toaster'
import { ThemeProvider } from '@/components/theme-provider'
import { LangSync } from '@/components/eta/lang-sync'
import './globals.css'

// Preconnect/dns-prefetch targets follow the configured map endpoints so an
// env override swaps the warm-up connections along with the URLs.
function originOf(url: string | undefined): string | null {
  if (!url) return null
  try {
    return new URL(url).origin
  } catch {
    return null
  }
}

const tileOrigin = originOf(env.NEXT_PUBLIC_MAP_TILE_ARCHIVE_URL)
const glyphOrigin = originOf(env.NEXT_PUBLIC_MAP_GLYPHS_URL)
const spriteOrigin = originOf(env.NEXT_PUBLIC_MAP_SPRITE_URL)
const waypointOrigin = originOf(env.NEXT_PUBLIC_ROUTE_WAYPOINTS_BASE_URL)
const osrmOrigin = originOf(env.NEXT_PUBLIC_OSRM_BASE_URL)

const preconnectHosts = Array.from(
  new Set(
    [
      'https://data.etabus.gov.hk',
      'https://rt.data.gov.hk',
      'https://data.hkbus.app',
      tileOrigin,
      glyphOrigin,
    ].filter((host): host is string => Boolean(host))
  )
).sort()

const dnsPrefetchHosts = Array.from(
  new Set(
    [
      'https://data.etabus.gov.hk',
      'https://rt.data.gov.hk',
      'https://data.hkbus.app',
      'https://opendata.mtr.com.hk',
      'https://www.lrtetas.hk',
      waypointOrigin,
      spriteOrigin,
      osrmOrigin,
    ].filter((host): host is string => Boolean(host))
  )
).sort()

// Variable font: one preloaded file covers 100-900 instead of three static
// faces. Inter is the UI font, so all three faces were preloading on first
// paint before.
const inter = Inter({
  variable: '--font-inter',
  subsets: ['latin'],
  display: 'swap',
  preload: true,
})

const notoSansHK = Noto_Sans_HK({
  variable: '--font-noto-sans-hk',
  subsets: ['latin'],
  weight: ['400', '500'],
  display: 'swap',
  preload: false,
})

const geistMono = Geist_Mono({
  variable: '--font-geist-mono',
  subsets: ['latin'],
  weight: ['400', '500'],
  display: 'swap',
  preload: false,
})

/* Noto Sans SC removed: Noto Sans HK covers both tc and sc glyphs well
   enough for ETA text, with PingFang/Microsoft YaHei as system fallback. */

const siteUrl = new URL(env.NEXT_PUBLIC_SITE_URL)

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#00478d' },
    { media: '(prefers-color-scheme: dark)', color: '#141218' },
  ],
}

export const metadata: Metadata = {
  metadataBase: siteUrl,
  title: {
    default: 'TimoETA',
    template: '%s | TimoETA',
  },
  description:
    'Fast, clean Hong Kong transit ETAs for buses, MTR trains, and Light Rail. Build live views for your usual stops and auto-refresh arrivals.',
  alternates: {
    canonical: '/',
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-image-preview': 'large',
      'max-snippet': -1,
      'max-video-preview': -1,
    },
  },
  icons: {
    icon: [{ url: '/icon.png', sizes: '192x192', type: 'image/png' }],
    apple: [{ url: '/apple-icon.png', sizes: '180x180' }],
  },
  manifest: '/site.webmanifest',
  openGraph: {
    type: 'website',
    url: '/',
    title: 'TimoETA',
    description: 'Fast, clean Hong Kong transit ETAs for buses, MTR trains, and Light Rail.',
    siteName: 'TimoETA',
    images: [
      {
        url: '/timoeta_new.png',
        width: 512,
        height: 512,
        alt: 'TimoETA',
      },
    ],
  },
  twitter: {
    card: 'summary',
    title: 'TimoETA',
    description: 'Fast, clean Hong Kong transit ETAs for buses, MTR trains, and Light Rail.',
    images: ['/timoeta_new.png'],
  },
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        {preconnectHosts.map((host) => (
          // API/tile fetches are CORS, so the warmed socket must be a CORS
          // socket or the browser opens a second connection on first fetch.
          <link key={host} rel="preconnect" href={host} crossOrigin="anonymous" />
        ))}
        {dnsPrefetchHosts.map((host) => (
          <link key={host} rel="dns-prefetch" href={host} />
        ))}
      </head>
      <body
        className={`${inter.variable} ${notoSansHK.variable} ${geistMono.variable} min-h-dvh antialiased`}
      >
        <ThemeProvider
          attribute="class"
          defaultTheme="system"
          enableSystem
          disableTransitionOnChange
        >
          <LangSync />
          <a
            href="#main-content"
            className="focus:bg-background focus:text-foreground sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:px-3 focus:py-2 focus:text-sm focus:shadow-lg"
          >
            Skip to content
          </a>
          <script
            type="application/ld+json"
            dangerouslySetInnerHTML={{
              __html: JSON.stringify({
                '@context': 'https://schema.org',
                '@type': 'WebSite',
                name: 'TimoETA',
                url: siteUrl.toString(),
                description:
                  'Fast, clean Hong Kong transit ETAs for buses, MTR trains, and Light Rail.',
              }),
            }}
          />
          <main id="main-content" tabIndex={-1}>
            {children}
          </main>
          <DynamicToaster />
        </ThemeProvider>
      </body>
    </html>
  )
}
