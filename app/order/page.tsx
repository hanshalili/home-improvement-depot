import type { Metadata } from 'next';
import Link from 'next/link';
import { OrderByCode } from '@/components/order-by-code';
import styles from '@/components/order-by-code.module.css';
import { openShop } from '@/lib/server/customer-session';

export const metadata: Metadata = { title: 'Order by code', description: 'Type or paste a list of cabinet and product codes with quantities, check it, and add everything to your cart at once.' };

export default async function OrderPage() {
  const { items } = await openShop();
  const finishes = [...new Map(items.filter(({ category, option }) => category === 'cabinets' && option).map(({ productId, productName }) => [productId, productName]))].map(([id, name]) => ({ id, name }));
  return <main id="main-content" className="page-main">
    <section className={`page-heading section ${styles.heading}`}><h1>Order by code.</h1><p>Already have a list? Type or paste it, check it, and add it all to your cart at once. On paper or in a PDF? <Link href="/send-list">Send us your list</Link> instead.</p></section>
    <section className="section catalog-section"><OrderByCode finishes={finishes}/></section>
  </main>;
}
