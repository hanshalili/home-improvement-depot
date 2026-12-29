'use client';
import { useRouter } from 'next/navigation';
import { createContext, useContext, useMemo } from 'react';
import { LANGUAGE_COOKIE, translator } from '@/lib/i18n';
import type { Locale, Translate } from '@/lib/i18n';

const Language = createContext<Locale>('en');
export function LanguageProvider({ locale, children }: { locale: Locale; children: React.ReactNode }) { return <Language.Provider value={locale}>{children}</Language.Provider>; }
export const useLocale = () => useContext(Language);
export function useT(): Translate {
  const locale = useLocale();
  return useMemo(() => translator(locale), [locale]);
}

/** Each language is offered in its own words, so it can be found by someone who does not read the other. */
export function LanguageSwitch({ className }: { className?: string }) {
  const locale = useLocale(), router = useRouter();
  const next = locale === 'es' ? 'en' : 'es';
  return <button type="button" className={className} lang={next} onClick={() => { document.cookie = `${LANGUAGE_COOKIE}=${next}; path=/; max-age=31536000; samesite=lax`; router.refresh(); }}>{next === 'es' ? 'Español' : 'English'}</button>;
}
