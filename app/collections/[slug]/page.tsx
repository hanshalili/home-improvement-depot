import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { CatalogPage } from '@/components/catalog-page';
import { getCategory } from '@/lib/catalog';

type Props = { params: Promise<{ slug: string }> };
export async function generateMetadata({ params }: Props): Promise<Metadata> { const category = getCategory((await params).slug); return { title: category?.name || 'Collection', description: category?.description }; }
export default async function CollectionPage({ params }: Props) {
  const category = getCategory((await params).slug);
  if (!category) notFound();
  return <CatalogPage category={category}/>;
}
