import type { Offer, SizeChoice } from './shop';

export interface Product {
  id: string;
  slug: string;
  name: string;
  category: string;
  categoryName: string;
  style?: string;
  /** Flooring: the square feet one box covers. */
  boxSquareFeet?: number;
  description: string;
  images: string[];
  specifications: { label: string; value: string }[];
  /** The colors it comes in. With more than one, the customer picks. */
  model?: string;
  colors?: string[];
  /** The maker's overall size in inches, for a product that only comes in one. */
  size?: { width: number; depth: number; height: number };
  /** The same model in another color shares this. */
  family?: string;
  sourceUrl: string;
  sourceName?: string;
  needsOwnerReview?: boolean;
}

export interface Category {
  slug: string;
  name: string;
  description: string;
  image: string;
  sourceUrl: string;
}

export interface Catalog {
  categories: Category[];
  products: Product[];
  collectedAt: string;
  sourceSite: string;
}

/** The part of a product that listing pages send to the browser. */
export type ProductSummary = Pick<Product, 'id' | 'slug' | 'name' | 'category' | 'categoryName' | 'style' | 'images' | 'colors'> & { facts: string[]; offer?: Offer; sizes?: SizeChoice[]; /** Its photo is a floor, a slab or a room, so it fills its tile. */ fills?: boolean };

export interface ProjectDetails {
  room?: string;
  size?: string;
  timeline?: string;
}

export interface InquiryInput {
  name: string;
  email: string;
  phone?: string;
  message: string;
  type: "quote" | "appointment" | "general";
  productIds: string[];
  quantities?: Record<string, number>;
  project?: ProjectDetails;
  preferredDate?: string;
  /** Photos and PDFs that were uploaded first, by id. */
  files?: string[];
  consent: boolean;
  website?: string;
}
/** Sent only to a person who is signed in to the dashboard. */
export interface OwnerViewData { asCustomer: boolean; collections: { slug: string; name: string }[]; hidden: { id: string; name: string }[] }
/** Set while a signed-in owner looks at the shop as a customer. It only ever hides things. */
export const CUSTOMER_VIEW_COOKIE = 'hid_customer_view';
