import type { Catalog } from './types';

export interface MenuLink { label: string; href: string }

/** The header's product row. Colors, styles and sizes are chosen on the page each link opens. */
export function productMenu({ categories }: Pick<Catalog, 'categories'>): MenuLink[] {
  return [...categories.map(({ slug, name }) => ({ label: name, href: `/collections/${slug}` })), { label: 'Showroom', href: '/contact' }];
}

/** The phone menu has room for the pages that a computer shows in the footer. */
export const MORE_LINKS: MenuLink[] = [
  { label: 'Free design services', href: '/design-services' },
  { label: 'Our story', href: '/about' },
];
