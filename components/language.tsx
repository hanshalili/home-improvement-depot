'use client';
import { useRouter } from 'next/navigation';
import { createContext, useContext, useMemo } from 'react';
import { LANGUAGE_COOKIE, translator } from '@/lib/i18n';
import type { Locale, Translate, Words } from '@/lib/i18n';

const Language = createContext<{ locale: Locale; words: Words; offered: boolean }>({ locale: 'en', words: null, offered: false });
export function LanguageProvider({ locale, words, offered, children }: { locale: Locale; words: Words; offered: boolean; children: React.ReactNode }) {
  const value = useMemo(() => ({ locale, words, offered }), [locale, words, offered]);
  return <Language.Provider value={value}>{children}</Language.Provider>;
}
export const useLocale = () => useContext(Language).locale;
export function useT(): Translate {
  const { words } = useContext(Language);
  return useMemo(() => translator(words), [words]);
}

/** Each language is offered in its own words, so it can be found by someone who does not read the other. */
export function LanguageSwitch({ className }: { className?: string }) {
  const { locale, offered } = useContext(Language), router = useRouter();
  if (!offered) return null;
  const next = locale === 'es' ? 'en' : 'es';
  return <button type="button" className={className} lang={next} onClick={() => { document.cookie = `${LANGUAGE_COOKIE}=${next}; path=/; max-age=31536000; samesite=lax`; router.refresh(); }}>{next === 'es' ? 'Español' : 'English'}</button>;
}
