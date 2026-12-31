'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { usePathname } from 'next/navigation';
import { LoadingSpinner } from '@/components/ui/loading-spinner';

interface RouteLoadingStateValue {
  isNavigating: boolean;
}

interface RouteLoadingActionsValue {
  startNavigation: (targetHref: string) => void;
}

const RouteLoadingStateContext = createContext<RouteLoadingStateValue>({
  isNavigating: false,
});

const RouteLoadingActionsContext = createContext<RouteLoadingActionsValue>({
  startNavigation: () => {},
});

const SAFETY_TIMEOUT_MS = 12_000;

export function RouteLoadingProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const pathnameRef = useRef(pathname);
  pathnameRef.current = pathname;

  const [isNavigating, setIsNavigating] = useState(false);
  const timerRef = useRef<number | null>(null);

  const stopNavigation = useCallback(() => {
    setIsNavigating(false);
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  useEffect(() => {
    stopNavigation();
  }, [pathname, stopNavigation]);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  const startNavigation = useCallback(
    (targetHref: string) => {
      if (targetHref === pathnameRef.current) return;
      setIsNavigating(true);
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
      timerRef.current = window.setTimeout(stopNavigation, SAFETY_TIMEOUT_MS);
    },
    [stopNavigation],
  );

  const stateValue = useMemo(() => ({ isNavigating }), [isNavigating]);
  const actionsValue = useMemo(() => ({ startNavigation }), [startNavigation]);

  return (
    <RouteLoadingActionsContext.Provider value={actionsValue}>
      <RouteLoadingStateContext.Provider value={stateValue}>
        {children}
      </RouteLoadingStateContext.Provider>
    </RouteLoadingActionsContext.Provider>
  );
}

export function useStartNavigation() {
  return useContext(RouteLoadingActionsContext).startNavigation;
}

export function useRouteLoading() {
  const { isNavigating } = useContext(RouteLoadingStateContext);
  const { startNavigation } = useContext(RouteLoadingActionsContext);
  return useMemo(() => ({ isNavigating, startNavigation }), [isNavigating, startNavigation]);
}

export function RouteLoadingOverlay() {
  const { isNavigating } = useContext(RouteLoadingStateContext);
  if (!isNavigating) return null;
  return <LoadingSpinner overlay />;
}
