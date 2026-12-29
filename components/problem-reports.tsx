'use client';
import { useEffect } from 'react';
import { ownSpot, reportProblem } from '@/lib/problem-report';

/** Tells the store when a page breaks in someone's browser: the page, the kind of error and the line of code, nothing else. */
export function ProblemReports() {
  useEffect(() => {
    const report = (error: unknown) => {
      const spot = error instanceof Error ? ownSpot(error.stack, location.origin) : '';
      if (spot) reportProblem({ kind: 'crash', place: location.pathname, error: (error as Error).name, spot });
    };
    const crashed = (event: ErrorEvent) => report(event.error);
    const refused = (event: PromiseRejectionEvent) => report(event.reason);
    window.addEventListener('error', crashed);
    window.addEventListener('unhandledrejection', refused);
    return () => { window.removeEventListener('error', crashed); window.removeEventListener('unhandledrejection', refused); };
  }, []);
  return null;
}
