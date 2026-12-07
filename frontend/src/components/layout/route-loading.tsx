'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { usePathname } from 'next/navigation';
import { LoadingSpinner } from '@/components/ui/loading-spinner';

interface RouteLoadingContextValue {
  isNavigating: boolean;
  startNavigation: (targetHref: string) => void;
}

const RouteLoadingContext = createContext<RouteLoadingContextValue>({
  isNavigating: false,
  startNavigation: () => {},
});

const SAFETY_TIMEOUT_MS = 12_000;

export function RouteLoadingProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname();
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
      if (targetHref === pathname) return;
      setIsNavigating(true);
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
      timerRef.current = window.setTimeout(stopNavigation, SAFETY_TIMEOUT_MS);
    },
    [pathname, stopNavigation],
  );

  return (
    <RouteLoadingContext.Provider value={{ isNavigating, startNavigation }}>
      {children}
    </RouteLoadingContext.Provider>
  );
}

export function useRouteLoading() {
  return useContext(RouteLoadingContext);
}

export function RouteLoadingOverlay() {
  const { isNavigating } = useRouteLoading();
  if (!isNavigating) return null;
  return <LoadingSpinner overlay />;
}
