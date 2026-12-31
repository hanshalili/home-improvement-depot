import { serverT } from '@/lib/server/language';
import { SiteImage } from '@/components/site-image';
import Link from 'next/link';
import type { Metadata } from 'next';
import siteContent from '@/data/site-content.json';
import { ArrowIcon } from '@/components/icons';
import { PhotoPanel } from '@/components/photo-panel';
export const metadata: Metadata = { title: 'Free kitchen & bathroom design', description: 'Bring your ideas to our El Centro design team. Explore kitchen and bathroom layouts, materials, and finishes with free design guidance.' };

const STEPS = [
  { title: 'Bring your ideas.', body: 'Photos, a few measurements, a favorite finish, or simply a feeling. Share where you are and what you want your space to become.' },
  { title: 'Explore the possibilities.', body: 'Talk through layouts, compare materials, and discover the details that bring your vision together with our showroom team.' },
  { title: 'Make it yours.', body: 'Build a selection and request a personal project quote. Confirm sizes, finishes, and availability with guidance along the way.' },
];

export default async function DesignServicesPage() {
  const t = await serverT();
  return <main id="main-content">
    <section className="editorial-hero">
      <SiteImage src={siteContent.heroImages.design} alt={t('Kitchen design inspiration with warm, natural finishes')} fill sizes="(max-width: 800px) 65vh, 100vw" priority/><div className="hero-shade"/>
      <div className="editorial-hero-content"><h1>{t('A vision.')}<br/>{t('A plan.')}<br/><em>{t('Your home.')}</em></h1><p>{t('Free kitchen and bathroom design with our El Centro team.')}</p><Link href="/quote?type=appointment" className="button button-primary">{t('Request a design appointment')} <ArrowIcon/></Link></div>
    </section>
    <section className="section design-intro">
      <h2>{t('Find the way')}<br/>{t('forward.')}</h2>
      <div><p>{t('Renovating a kitchen or bathroom comes with a lot of decisions. Our team helps you choose layouts, materials, and finishes that fit your style and budget.')}</p><p>{t('Whether you have a detailed plan or a folder full of inspiration, come as you are. Design guidance is free.')}</p></div>
    </section>
    <section className="section"><ol className="design-steps">{STEPS.map(({ title, body }) => <li key={title}><h3>{t(title)}</h3><p>{t(body)}</p></li>)}</ol></section>
    <PhotoPanel image="/media/nsplsh_8bb5cc5a10ae48c29669902a5bd2c6c3~mv2.jpg" alt={t('Bright bathroom with a wood vanity and a glass shower')} title={`${t('Let’s put some')} ${t('possibility on paper.')}`} text={t('Request a preferred date. Our team will contact you to arrange your visit.')} href="/quote?type=appointment" action={t('Request your free design visit')} focus="62% 50%"/>
  </main>;
}
