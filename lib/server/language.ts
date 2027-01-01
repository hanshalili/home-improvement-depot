import "server-only";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import { cache } from "react";
import es from "../es";
import { LANGUAGE_COOKIE, translator } from "../i18n";
import type { Locale, Words } from "../i18n";
import { shopMode } from "./shop";

/** Spanish is offered in the preview, and on the public site once the store has read the wording and sets SITE_SPANISH. */
export function spanishEnabled(): boolean { return process.env.SITE_SPANISH === "true" || shopMode() === "preview"; }
/** The language the visitor chose with the switch in the menu. */
export const currentLocale = cache(async (): Promise<Locale> => spanishEnabled() && (await cookies()).get(LANGUAGE_COOKIE)?.value === "es" ? "es" : "en");
/** Only sent to the browser for a visitor who reads Spanish, so English pages stay as light as before. */
export const wordsFor = (locale: Locale): Words => locale === "es" ? es : null;
export const serverT = async () => translator(wordsFor(await currentLocale()));
/** What a page tells the browser, with the title of its tab in the visitor's language. Only search engines read the description, and they get the English site. */
export const titled = ({ title, ...rest }: Metadata & { title: string }) => async (): Promise<Metadata> => ({ ...rest, title: (await serverT())(title) });
