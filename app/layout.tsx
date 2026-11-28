import type { Metadata, Viewport } from 'next'
import type { ReactNode } from 'react'
import { SyncProvider } from '@/components/neon/SyncProvider'
import './globals.css'

export const metadata: Metadata = {
  title: 'DMMJ',
  description: 'Personal hub — nested outline notes.',
  applicationName: 'DMMJ',
  appleWebApp: {
    capable: true,
    title: 'DMMJ',
    statusBarStyle: 'default',
  },
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
}

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-dvh bg-white text-neutral-900 antialiased">
        <SyncProvider>{children}</SyncProvider>
      </body>
    </html>
  )
}
