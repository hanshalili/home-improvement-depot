import { summarize } from './browse';
import type { Catalog } from './types';

export interface MenuLink { label: string; href: string }
export interface MenuItem extends MenuLink { groups: { label: string; links: MenuLink[] }[] }

/** The header's product row, built from the catalog so it only ever links to things the store has. */
export function productMenu({ categories, products }: Pick<Catalog, 'categories' | 'products'>): MenuItem[] {
  const summaries = summarize(products);
  return categories.map(({ slug, name }) => {
    const href = `/collections/${slug}`;
    const groups = (['style', 'color'] as const).map((field) => ({
      label: `By ${field}`,
      links: [...new Set(summaries.filter((product) => product.category === slug).map((product) => product[field]))]
        .filter((value): value is string => Boolean(value)).sort()
        .map((value) => ({ label: value, href: `${href}?${new URLSearchParams({ [field]: value })}` })),
    })).filter((group) => group.links.length > 1);
    return { label: name, href, groups };
  });
}

export const SHOWROOM_MENU: MenuItem = {
  label: 'Showroom', href: '/contact',
  groups: [{ label: 'Come and see us', links: [
    { label: 'Free design services', href: '/design-services' },
    { label: 'Our story', href: '/about' },
    { label: 'Visit the showroom', href: '/contact' },
  ] }],
};
