import { titled } from '@/lib/server/language';
import { CatalogPage } from '@/components/catalog-page';

export const generateMetadata = titled({ title: 'All products', description: 'Browse cabinets, countertops, flooring, hardware, fixtures, and outdoor living, and ask for a personal quote.' });
export default function ProductsPage() { return <CatalogPage/>; }
