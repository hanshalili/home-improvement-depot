import Link from 'next/link';
import { getCatalog } from '@/lib/catalog';
import { serverT } from '@/lib/server/language';
import styles from './catalog.module.css';
import { SiteImage } from './site-image';

/** The store's collections as small photo tiles, like the large ones on the home page. `without` leaves out the one already on screen. */
export async function CollectionRow({ title, without }: { title?: string; without?: string }) {
  const t = await serverT();
  const shown = getCatalog().categories.filter(({ slug }) => slug !== without);
  return <nav className={styles.others} aria-label={title ?? t('Collections')}>
    {title && <h2>{title}</h2>}
    <ul>{shown.map(({ slug, name, image }) => <li key={slug}><Link href={`/collections/${slug}`}><SiteImage src={image} alt="" fill sizes="(max-width: 800px) 42vw, 22vw"/><span>{t(name)}</span></Link></li>)}</ul>
  </nav>;
}
