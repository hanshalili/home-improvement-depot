import "server-only";
import { cookies } from "next/headers";
import { cache } from "react";
import { LANGUAGE_COOKIE, translator } from "../i18n";
import type { Locale } from "../i18n";

/** The language the visitor chose with the switch in the menu. */
export const currentLocale = cache(async (): Promise<Locale> => (await cookies()).get(LANGUAGE_COOKIE)?.value === "es" ? "es" : "en");
export const serverT = async () => translator(await currentLocale());
