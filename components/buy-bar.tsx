'use client';
import { useEffect, useState } from 'react';
import type { RefObject } from 'react';
import styles from './catalog.module.css';
import { SiteImage } from './site-image';

/**
 * On a phone the button to buy is a long scroll away, so a copy of it stays at the bottom edge until the real one is on screen.
 * It presses the real button, which knows the size and quantity. Screen readers and the keyboard only meet the real one.
 */
export function BuyBar({ box, image, fills, name, price, label }: { box: RefObject<HTMLElement | null>; image: string; fills: boolean; name: string; price: string; label: string }) {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const button = box.current?.querySelector('button.button-primary'), footer = document.querySelector('.site-footer');
    if (!button) return;
    const inView = new Set<Element>();
    const observer = new IntersectionObserver((entries) => {
      for (const { target, isIntersecting } of entries) if (isIntersecting) inView.add(target); else inView.delete(target);
      setShown(!inView.size);
    });
    for (const node of [button, footer]) if (node) observer.observe(node);
    return () => observer.disconnect();
    // The real button is another one once a size is chosen.
  }, [box, label]);
  return <div className={styles.buyBar} data-shown={shown} aria-hidden="true">
    <span className={styles.barPhoto} data-fill={fills}><SiteImage src={image} alt="" fill sizes="52px"/></span>
    <p><strong>{name}</strong><span>{price}</span></p>
    <button type="button" tabIndex={-1} className="button button-primary" onClick={() => box.current?.querySelector<HTMLButtonElement>('button.button-primary')?.click()}>{label}</button>
  </div>;
}
