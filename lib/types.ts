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

export interface InquiryInput {
  name: string;
  email: string;
  phone?: string;
  message: string;
  type: "quote" | "appointment" | "general";
  productIds: string[];
  preferredDate?: string;
  consent: boolean;
  website?: string;
}
