import type { Metadata, Viewport } from 'next'
import { Geist } from 'next/font/google'
import { Analytics } from '@vercel/analytics/next'
import './globals.css'

const geist = Geist({ subsets: ['latin'] })

export const metadata: Metadata = {
  title: 'AccessPath · Campus navigation, on your terms',
  description:
    'Personalized, accessibility-aware walking routes for UBC Vancouver that weigh known slopes, stairs and surfaces against how far you are willing to go. Hackathon prototype.',
}

export const viewport: Viewport = { themeColor: '#020617' }

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="en" className="dark">
      <body className={`${geist.className} bg-slate-950 antialiased`}>
        {children}
        <Analytics />
      </body>
    </html>
  )
}
