'use client';
import { useT } from './language';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { usePathname } from 'next/navigation';
import { analyticsAllowedPath, analyticsPage, CONSENT_KEY, measurementId, readAnalyticsConsent, type AnalyticsConsent } from '@/lib/analytics';

function subscribeConsent(callback:()=>void){window.addEventListener('storage',callback);window.addEventListener('hidepot-consent-change',callback);return()=>{window.removeEventListener('storage',callback);window.removeEventListener('hidepot-consent-change',callback);};}
function storedConsent(){try{return readAnalyticsConsent(localStorage.getItem(CONSENT_KEY));}catch{return null;}}
type AnalyticsWindow = Window & { dataLayer?: unknown[]; gtag?: (...args:unknown[])=>void; [key:`ga-disable-${string}`]:boolean|undefined };
export function AnalyticsConsentControl({ id, nonce }: { id:string|null;nonce:string }) {
  const pathname=usePathname();
  const t=useT();
  const snapshot=useSyncExternalStore(subscribeConsent,storedConsent,()=> 'unready' as const);
  const ready=snapshot!=='unready';
  const consent=snapshot==='unready'?null:snapshot;
  const [error,setError]=useState('');
  const [editing,setEditing]=useState(false);
  const validId=measurementId(id || undefined);
  useEffect(()=>{
    if(!validId)return;
    const analytics=window as unknown as AnalyticsWindow;
    const allowed=consent==='granted'&&analyticsAllowedPath(pathname);
    analytics[`ga-disable-${validId}`]=!allowed;
    if(!allowed)return;
    analytics.dataLayer ||= [];
    analytics.gtag ||= (...args:unknown[])=>{analytics.dataLayer!.push(args);};
    const tag=analytics.gtag;
    tag('consent','default',{analytics_storage:'denied',ad_storage:'denied',ad_user_data:'denied',ad_personalization:'denied'});
    tag('consent','update',{analytics_storage:'granted',ad_storage:'denied',ad_user_data:'denied',ad_personalization:'denied'});
    if(!document.getElementById('hidepot-ga')){
      tag('js',new Date());
      tag('config',validId,{send_page_view:false,allow_google_signals:false,allow_ad_personalization_signals:false,page_location:window.location.origin+pathname,page_referrer:''});
      const script=document.createElement('script');script.id='hidepot-ga';script.async=true;script.nonce=nonce;script.src=`https://www.googletagmanager.com/gtag/js?id=${validId}`;document.head.appendChild(script);
    }
    const page=analyticsPage(pathname,window.location.origin);if(page)tag('event','page_view',page);
    // Sensitive pages receive a clean document with no analytics runtime, even
    // when reached using a client-side Next Link from an opted-in page.
    const protectNavigation=(event:MouseEvent)=>{
      if(event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
      const anchor=event.target instanceof Element?event.target.closest('a'):null;if(!anchor)return;
      const url=new URL(anchor.href,window.location.origin);
      if(url.origin===window.location.origin&&!analyticsAllowedPath(url.pathname)){
        analytics[`ga-disable-${validId}`]=true;event.preventDefault();event.stopPropagation();window.location.assign(url.href);
      }
    };
    document.addEventListener('click',protectNavigation,true);
    return()=>{analytics[`ga-disable-${validId}`]=true;document.removeEventListener('click',protectNavigation,true);};
  },[consent,nonce,pathname,validId]);
  if(!validId||!ready||!analyticsAllowedPath(pathname))return null;
  function choose(value:AnalyticsConsent){try{localStorage.setItem(CONSENT_KEY,value);window.dispatchEvent(new Event('hidepot-consent-change'));}catch{setError(t('Your browser could not save this choice. Optional analytics remains disabled.'));return;}setEditing(false);if(value==='denied'){
    const analytics=window as unknown as AnalyticsWindow;analytics[`ga-disable-${validId!}`]=true;
    analytics.gtag?.('consent','update',{analytics_storage:'denied',ad_storage:'denied',ad_user_data:'denied',ad_personalization:'denied'});
    for(const cookie of document.cookie.split(';')){const name=cookie.split('=')[0].trim();if(name==='_ga'||name.startsWith('_ga_'))document.cookie=`${name}=; Max-Age=0; Path=/; SameSite=Lax`;}
  }}
  return <aside aria-label={t('Analytics preferences')} style={{position:'fixed',bottom:16,right:16,left:'auto',maxWidth:390,zIndex:200,background:'#F3F0EA',color:'#273825',padding:18,border:'1px solid #939C92',boxShadow:'0 4px 24px #0002'}}>
    {error&&<p role="alert">{error}</p>}{consent&&!editing?<button type="button" onClick={()=>setEditing(true)} style={{minHeight:44}}>{t('Analytics preferences')}</button>:<><p style={{fontSize:16,marginBottom:12}}>{t('May we use optional analytics to understand visits to our public pages? Your project details and payment pages are excluded.')}</p><div style={{display:'flex',gap:12}}><button type="button" className="button button-primary" onClick={()=>choose('granted')}>{t('Allow analytics')}</button><button type="button" className="button button-outline" onClick={()=>choose('denied')}>{t('Decline')}</button></div><a href="/privacy" style={{display:'inline-block',marginTop:10}}>{t('Privacy information')}</a></>}
  </aside>;
}
