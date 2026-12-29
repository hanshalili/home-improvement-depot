import "server-only";
import { cache } from "react";
import { seesAsCustomer, shopOwner } from "./owner-view";
import { shopEnabled, shopMode } from "./shop";
import { getStoreSettings } from "./store-settings";
import { EXAMPLE_FACTS, factsOf, NO_FACTS } from "../store-settings";
import type { ShownFacts, StoreFacts } from "../store-settings";

/** True only for someone signed in to the dashboard, and in the preview on this computer. Customers and search engines never are, nor is an owner who chose to see the shop as a customer. */
export const seesExamples = cache(async (): Promise<boolean> => !await seesAsCustomer() && (shopMode() === "preview" || Boolean(await shopOwner())));

/** The store's facts. For the store's own people, a labelled example stands in for each one that is still missing. */
export const shownFacts = cache(async (): Promise<ShownFacts> => {
  const facts = shopEnabled() ? factsOf(getStoreSettings()) : NO_FACTS;
  if (!await seesExamples()) return { ...facts, examples: [] };
  const missing = (Object.keys(NO_FACTS) as (keyof StoreFacts)[]).filter((key) => !facts[key]);
  return { ...facts, ...Object.fromEntries(missing.map((key) => [key, EXAMPLE_FACTS[key]])), examples: missing };
});
