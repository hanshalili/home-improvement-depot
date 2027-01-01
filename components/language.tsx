'use client';
import { useRouter } from 'next/navigation';
import { createContext, useContext, useEffect, useMemo } from 'react';
import { LANGUAGE_COOKIE, translator } from '@/lib/i18n';
import type { Locale, Translate, Words } from '@/lib/i18n';
import { boxNote } from '@/lib/show-missing';

const Language = createContext<{ locale: Locale; words: Words; offered: boolean }>({ locale: 'en', words: null, offered: false });
export function LanguageProvider({ locale, words, offered, children }: { locale: Locale; words: Words; offered: boolean; children: React.ReactNode }) {
  const value = useMemo(() => ({ locale, words, offered }), [locale, words, offered]);
  // Beside an empty or wrong box the browser speaks the phone's language. On a page in another language, the page says it instead, and keeps it true while the customer types.
  useEffect(() => {
    if (!words) return;
    const t = translator(words), noted = new Set<HTMLInputElement>();
    const explain = (box: HTMLInputElement) => {
      if (noted.delete(box)) box.setCustomValidity('');
      const note = boxNote(box, t);
      if (note) { box.setCustomValidity(note); noted.add(box); }
    };
    const refused = (event: Event) => explain(event.target as HTMLInputElement), typed = () => [...noted].forEach(explain);
    document.addEventListener('invalid', refused, true); document.addEventListener('input', typed, true);
    return () => {
      document.removeEventListener('invalid', refused, true); document.removeEventListener('input', typed, true);
      noted.forEach((box) => box.setCustomValidity(''));
    };
  }, [words]);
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
