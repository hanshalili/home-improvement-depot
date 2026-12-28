import type { Offer, SizeChoice } from './shop';

export interface Product {
  id: string;
  slug: string;
  name: string;
  category: string;
  categoryName: string;
  style?: string;
  description: string;
  images: string[];
  specifications: { label: string; value: string }[];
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
export type ProductSummary = Pick<Product, 'id' | 'slug' | 'name' | 'category' | 'categoryName' | 'style' | 'images'> & { color?: string; facts: string[]; offer?: Offer; sizes?: SizeChoice[] };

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
  consent: boolean;
  website?: string;
}
