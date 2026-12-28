import type { Metadata } from 'next';
import { CatalogPage } from '@/components/catalog-page';

export const metadata: Metadata = { title: 'All products', description: 'Browse cabinets, countertops, flooring, hardware, fixtures, and outdoor living, and ask for a personal quote.' };
export default function ProductsPage() { return <CatalogPage/>; }
