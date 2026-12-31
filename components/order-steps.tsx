'use client';
import { useT } from '@/components/language';
import { CheckIcon } from './icons';
import styles from './shop.module.css';

/** How far along a quote request is. Choosing products already counts, because it is done. `at` is the step being worked on; 4 means all are finished. */
export function OrderSteps({ at }: { at: 2 | 3 | 4 }) {
  const t = useT();
  return <ol className={styles.steps} aria-label={t('Steps to your quote')}>{[t('Choose products'), t('Your details'), t('Check and send')].map((label, index) => {
    const done = index + 1 < at;
    return <li key={label} data-done={done} aria-current={index + 1 === at ? 'step' : undefined}><span aria-hidden="true">{done ? <CheckIcon/> : index + 1}</span>{label}{done && <span className="sr-only"> ({t('done')})</span>}</li>;
  })}</ol>;
}
