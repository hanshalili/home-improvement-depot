'use client';
import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';

/** Wipes in the photos of its children the first time each scrolls into view. Without JavaScript, or for someone who asked for less motion, they are simply there. */
export function Reveal({ children, className }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    // Only what is still below the screen waits, so nothing already seen disappears.
    const waiting = [...ref.current!.children].filter((node) => node.getBoundingClientRect().top > window.innerHeight);
    const observer = new IntersectionObserver((entries) => {
      for (const { isIntersecting, target } of entries) if (isIntersecting) { target.classList.remove('will-reveal'); observer.unobserve(target); }
    }, { threshold: 0.12 });
    for (const node of waiting) { node.classList.add('will-reveal'); observer.observe(node); }
    return () => { observer.disconnect(); for (const node of waiting) node.classList.remove('will-reveal'); };
  }, []);
  return <div ref={ref} className={className}>{children}</div>;
}
