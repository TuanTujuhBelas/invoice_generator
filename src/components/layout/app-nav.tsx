'use client'

import {
  FileText,
  LayoutDashboard,
  ScrollText,
  Settings,
  Stamp,
  Users,
  type LucideIcon,
} from 'lucide-react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Suspense } from 'react'

type NavItem = {
  href: string
  label: string
  icon: LucideIcon
  mobile: boolean
}

const NAV_ITEMS: NavItem[] = [
  { href: '/', label: 'Dashboard', icon: LayoutDashboard, mobile: true },
  { href: '/invoices', label: 'Invoice', icon: FileText, mobile: true },
  { href: '/contacts', label: 'Kontak', icon: Users, mobile: true },
  { href: '/templates', label: 'Template', icon: Stamp, mobile: false },
  { href: '/logs', label: 'Log', icon: ScrollText, mobile: false },
  { href: '/settings', label: 'Lainnya', icon: Settings, mobile: true },
]

function isActive(pathname: string | null, href: string): boolean {
  if (pathname === null) return false
  return href === '/' ? pathname === '/' : pathname === href || pathname.startsWith(`${href}/`)
}

/** `pathname` is null in the prerendered fallback, before the URL is known (Cache Components). */
function SidebarLinks({ pathname }: { pathname: string | null }) {
  return (
    <nav aria-label="Navigasi utama" className="flex flex-col gap-1">
      {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
        const active = isActive(pathname, href)
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? 'page' : undefined}
            className={`flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors ${
              active
                ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                : 'text-zinc-700 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800'
            }`}
          >
            <Icon className="size-4" aria-hidden />
            {label}
          </Link>
        )
      })}
    </nav>
  )
}

function BottomLinks({ pathname }: { pathname: string | null }) {
  return (
    <nav
      aria-label="Navigasi utama"
      className="fixed inset-x-0 bottom-0 z-10 grid grid-cols-4 border-t border-zinc-200 bg-white pb-[env(safe-area-inset-bottom)] md:hidden dark:border-zinc-800 dark:bg-zinc-950"
    >
      {NAV_ITEMS.filter((item) => item.mobile).map(({ href, label, icon: Icon }) => {
        const active = isActive(pathname, href)
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? 'page' : undefined}
            className={`flex min-h-14 flex-col items-center justify-center gap-1 text-xs font-medium ${
              active ? 'text-zinc-900 dark:text-zinc-50' : 'text-zinc-500'
            }`}
          >
            <Icon className="size-5" aria-hidden />
            {label}
          </Link>
        )
      })}
    </nav>
  )
}

function ActiveSidebarLinks() {
  return <SidebarLinks pathname={usePathname()} />
}

function ActiveBottomLinks() {
  return <BottomLinks pathname={usePathname()} />
}

// usePathname suspends on routes with unknown dynamic params (e.g. /contacts/[id]/edit),
// so each nav needs its own Suspense boundary or the build fails to prerender.
export function SidebarNav() {
  return (
    <Suspense fallback={<SidebarLinks pathname={null} />}>
      <ActiveSidebarLinks />
    </Suspense>
  )
}

export function BottomNav() {
  return (
    <Suspense fallback={<BottomLinks pathname={null} />}>
      <ActiveBottomLinks />
    </Suspense>
  )
}
