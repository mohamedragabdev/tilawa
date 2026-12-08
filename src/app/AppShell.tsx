import { useState, type ReactNode } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { Info, Menu, Mic, MoreHorizontal } from 'lucide-react';
import { cn } from '@/lib/cn';
import { Logo } from '@/components/brand/Logo';
import { Sheet } from '@/components/ui/overlay';
import { NAV_ITEMS, PRIMARY_NAV, BOTTOM_NAV, SECONDARY_NAV, type NavItem } from '@/app/navigation';
import { useEngineStore } from '@/application/stores/engine-store';

function EnginePill() {
  const status = useEngineStore((state) => state.status);
  const model = useEngineStore((state) => state.model);
  const labels: Record<typeof status, string> = {
    idle: 'المحرّك غير مُجهّز',
    loading: 'جارٍ تجهيز المحرّك…',
    ready: model?.tier ? `المحرّك جاهز · ${model.tier}` : 'المحرّك جاهز',
    error: 'تعذّر تجهيز المحرّك',
  };
  const tones: Record<typeof status, string> = {
    idle: 'bg-line/70 text-muted',
    loading: 'bg-gold-soft text-gold',
    ready: 'bg-success-soft text-success',
    error: 'bg-danger-soft text-danger',
  };
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[0.7rem] font-medium',
        tones[status],
      )}
      title={labels[status]}
    >
      <span
        className={cn(
          'size-1.5 rounded-full',
          status === 'ready' ? 'bg-success' : status === 'error' ? 'bg-danger' : 'bg-current',
        )}
      />
      <span className="truncate">{labels[status]}</span>
    </span>
  );
}

function SidebarLink({ item }: { item: NavItem }) {
  const Icon = item.icon;
  return (
    <NavLink
      to={item.to}
      end={item.to === '/'}
      className={({ isActive }) =>
        cn(
          'group flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors',
          isActive
            ? 'bg-brand-soft text-brand-ink'
            : 'text-ink-soft hover:bg-canvas hover:text-ink',
        )
      }
    >
      <Icon className="size-[1.15rem] shrink-0" aria-hidden />
      <span className="min-w-0 flex-1 truncate">{item.label}</span>
    </NavLink>
  );
}

function MoreSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} title="المزيد">
      <div className="grid grid-cols-2 gap-2">
        {[...SECONDARY_NAV, ...PRIMARY_NAV].map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              onClick={onClose}
              className={({ isActive }) =>
                cn(
                  'flex items-center gap-2.5 rounded-xl border border-line px-3 py-3 text-sm font-medium',
                  isActive ? 'bg-brand-soft text-brand-ink' : 'bg-surface text-ink-soft',
                )
              }
            >
              <Icon className="size-4" aria-hidden />
              {item.label}
            </NavLink>
          );
        })}
        <NavLink
          to="/about"
          onClick={onClose}
          className="flex items-center gap-2.5 rounded-xl border border-line bg-surface px-3 py-3 text-sm font-medium text-ink-soft"
        >
          <Info className="size-4" aria-hidden />
          حول التطبيق
        </NavLink>
      </div>
    </Sheet>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const [moreOpen, setMoreOpen] = useState(false);
  const location = useLocation();
  const activeItem = NAV_ITEMS.find((item) =>
    item.to === '/' ? location.pathname === '/' : location.pathname.startsWith(item.to),
  );

  return (
    <div className="min-h-dvh bg-canvas">
      {/* Desktop sidebar (RTL: on the right) */}
      <aside className="fixed inset-y-0 right-0 z-30 hidden w-64 flex-col border-l border-line bg-surface lg:flex">
        <div className="flex h-16 items-center border-b border-line px-5">
          <NavLink to="/" aria-label="تلاوة — الرئيسية">
            <Logo />
          </NavLink>
        </div>
        <nav className="flex-1 space-y-1 overflow-y-auto p-3" aria-label="التنقل الرئيسي">
          {PRIMARY_NAV.map((item) => (
            <SidebarLink key={item.to} item={item} />
          ))}
          <div className="my-3 h-px bg-line" role="presentation" />
          {SECONDARY_NAV.map((item) => (
            <SidebarLink key={item.to} item={item} />
          ))}
        </nav>
        <div className="space-y-3 border-t border-line p-4">
          <EnginePill />
          <NavLink
            to="/about"
            className="flex items-center gap-2 text-xs text-muted hover:text-ink"
          >
            <Info className="size-3.5" aria-hidden />
            حول التطبيق والتراخيص
          </NavLink>
        </div>
      </aside>

      {/* Mobile top bar */}
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-2 border-b border-line bg-surface/95 px-4 backdrop-blur lg:hidden">
        <NavLink to="/" aria-label="تلاوة — الرئيسية">
          <Logo withText={false} />
        </NavLink>
        <div className="min-w-0 flex-1 text-center">
          <p className="truncate text-sm font-semibold text-ink">{activeItem?.label ?? 'تلاوة'}</p>
        </div>
        <button
          type="button"
          onClick={() => setMoreOpen(true)}
          aria-label="القائمة"
          className="grid size-9 place-items-center rounded-lg text-ink-soft hover:bg-canvas"
        >
          <Menu className="size-5" />
        </button>
      </header>

      <main className="pb-24 lg:pb-10 lg:pr-64">
        <div className="mx-auto w-full max-w-6xl px-4 py-5 sm:px-6 lg:py-8">{children}</div>
      </main>

      {/* Mobile bottom nav */}
      <nav
        className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/95 backdrop-blur safe-bottom lg:hidden"
        aria-label="التنقل السفلي"
      >
        <ul className="mx-auto grid max-w-lg grid-cols-5">
          {BOTTOM_NAV.map((item) => {
            const Icon = item.icon;
            return (
              <li key={item.to}>
                <NavLink
                  to={item.to}
                  end={item.to === '/'}
                  className={({ isActive }) =>
                    cn(
                      'flex flex-col items-center gap-1 px-1 py-2 text-[0.68rem] font-medium',
                      isActive ? 'text-brand' : 'text-muted',
                    )
                  }
                >
                  <Icon className="size-5" aria-hidden />
                  <span>{item.short}</span>
                </NavLink>
              </li>
            );
          })}
          <li>
            <button
              type="button"
              onClick={() => setMoreOpen(true)}
              className="flex w-full flex-col items-center gap-1 px-1 py-2 text-[0.68rem] font-medium text-muted"
              aria-label="المزيد من الأقسام"
            >
              <MoreHorizontal className="size-5" aria-hidden />
              <span>المزيد</span>
            </button>
          </li>
        </ul>
      </nav>

      <MoreSheet open={moreOpen} onClose={() => setMoreOpen(false)} />

      {/* Hide the mic quick action when already on live page */}
      {location.pathname !== '/live' ? (
        <NavLink
          to="/live"
          className="fixed bottom-24 left-4 z-20 grid size-12 place-items-center rounded-full bg-brand text-white shadow-lift transition-transform hover:scale-105 lg:hidden"
          aria-label="بدء تلاوة مباشرة"
        >
          <Mic className="size-5" />
        </NavLink>
      ) : null}
    </div>
  );
}
