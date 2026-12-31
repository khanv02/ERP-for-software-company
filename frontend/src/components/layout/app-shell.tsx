import type { Profile } from '@erp/shared';
import { PageTransition } from './page-transition';
import { RouteGuard } from './route-guard';
import { RouteLoadingOverlay, RouteLoadingProvider } from './route-loading';
import { SessionHydrator } from './session-hydrator';
import { Sidebar } from './sidebar';
import { SyncErrorBanner } from './sync-error-banner';
import { Topbar } from './topbar';
import styles from './app-shell.module.css';

export function AppShell({
  children,
  initialMe,
}: {
  children: React.ReactNode;
  initialMe?: Profile | null;
}) {
  return (
    <RouteLoadingProvider>
      <SessionHydrator initialMe={initialMe} />
      <div className={styles.shell}>
        <Sidebar />
        <div className={styles.main}>
          <svg
            className={styles.wave}
            viewBox="0 0 1200 400"
            preserveAspectRatio="none"
            aria-hidden
          >
            <path
              d="M0 90 C180 260 330 300 520 190 C700 80 820 120 960 60 C1060 20 1140 90 1200 150 L1200 400 L0 400 Z"
              fill="var(--wave)"
            />
          </svg>
          <Topbar />
          <main className={styles.content}>
            <RouteLoadingOverlay />
            <SyncErrorBanner />
            <RouteGuard initialMe={initialMe}>
              <PageTransition>{children}</PageTransition>
            </RouteGuard>
          </main>
        </div>
      </div>
    </RouteLoadingProvider>
  );
}
