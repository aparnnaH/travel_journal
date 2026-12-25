'use client';

import { useState, useSyncExternalStore } from 'react';
import { RotateCcw, ShieldCheck, X } from 'lucide-react';
import { usePathname, useRouter } from 'next/navigation';
import { demoMapState, isDemoMode, resetDemoBrowserState } from '@/lib/demoMode';
import { useMapStore } from '@/store/mapStore';

const subscribeToDemoMode = () => () => {};
const getDemoModeSnapshot = () => isDemoMode();
const getServerDemoModeSnapshot = () => false;

export default function DemoModeBanner() {
  const router = useRouter();
  const pathname = usePathname();
  const replaceMapState = useMapStore((state) => state.replaceMapState);
  const showBanner = useSyncExternalStore(subscribeToDemoMode, getDemoModeSnapshot, getServerDemoModeSnapshot);

  // Only phones show the close button; wider screens always keep the notice.
  const [isClosedOnPhone, setIsClosedOnPhone] = useState(false);

  if (!showBanner) {
    return null;
  }

  const resetDemo = async () => {
    const shouldReset = window.confirm('Reset the demo back to its original seed data? Temporary edits on this browser will be cleared.');

    if (!shouldReset) {
      return;
    }

    await resetDemoBrowserState();
    replaceMapState(demoMapState);
    router.replace(pathname);
    window.location.assign(pathname);
  };

  return (
    <div
      className={`fixed bottom-3 left-3 right-3 z-50 rounded-lg border border-[#c9a85f]/35 bg-[#fff7df] px-4 py-3 text-sm text-ink shadow-xl phone:py-1 phone:pr-1 sm:bottom-5 sm:left-1/2 sm:right-auto sm:w-[min(920px,calc(100vw-2rem))] sm:-translate-x-1/2 ${
        isClosedOnPhone ? 'phone:hidden' : ''
      }`}
    >
      <div className="flex flex-row items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          <ShieldCheck className="h-4 w-4 shrink-0 text-gold-deep" aria-hidden="true" />
          <p className="min-w-0 hidden font-semibold phone:block">Demo mode</p>
          <p className="min-w-0 leading-5 phone:hidden">
            <span className="font-semibold">You&apos;re exploring the portfolio version of Travel Journal.</span>{' '}
            <span className="text-ink/72">No sign-up required. Everything is stored locally, including Canva for this browser only.</span>
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={resetDemo}
            className="inline-flex h-8 phone:h-10 items-center gap-1.5 rounded-md border border-gold/30 bg-white px-3 text-xs font-semibold text-ink transition hover:border-gold/60"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            Reset demo
          </button>
          <button
            type="button"
            onClick={() => setIsClosedOnPhone(true)}
            aria-label="Close demo notice"
            className="hidden h-10 w-10 items-center justify-center rounded-md text-ink phone:flex"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
}
