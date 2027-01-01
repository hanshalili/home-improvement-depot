'use client';
import { useT } from '@/components/language';
import Link from 'next/link';
import { useId, useState, ViewTransition } from 'react';
import { productName } from '@/lib/names';
import { ArrowIcon, CheckIcon } from './icons';
import { carryPhoto, keepFloor, keptFloor } from './photo-view';
import styles from './room-picker.module.css';
import { photoSources, SiteImage, stripOf } from './site-image';

export interface RoomFloor { slug: string; name: string; series: string; thickness: string; color: string; room: string }
interface Layer { floor: RoomFloor; ready: boolean }

const ROOM_SIZES = '(max-width: 900px) 100vw, 50vw';

/** Every floor as a plank in a rack, like in the showroom. Choosing one lays it in the room beside it. */
export function RoomPicker({ floors, start }: { floors: RoomFloor[]; start: string }) {
  const t = useT(), group = useId();
  const [layers, setLayers] = useState<Layer[]>(() => [{ floor: floors.find(({ slug }) => slug === (keptFloor() || start)) ?? floors[0], ready: true }]);
  const chosen = layers.at(-1)!.floor;
  const series = [...new Set(floors.map((floor) => floor.series))].map((letter) => [letter, floors.filter((floor) => floor.series === letter)] as const);
  function choose(floor: RoomFloor) {
    keepFloor(floor.slug);
    // The rooms already on screen stay below until the new one has arrived and covers them.
    setLayers((old) => {
      const shown = old.filter(({ ready }) => ready).slice(-2);
      return shown.at(-1)!.floor === floor ? shown : [...shown.filter((layer) => layer.floor !== floor), { floor, ready: false }];
    });
  }
  const arrived = (floor: RoomFloor) => setLayers((old) => old.map((layer) => layer.floor === floor ? { floor, ready: true } : layer));
  // A floor someone points at is fetched, so its room is there by the time it is chosen.
  const warm = ({ room }: RoomFloor) => { const image = new Image(); const { src, srcSet } = photoSources(room); image.sizes = ROOM_SIZES; if (srcSet) image.srcset = srcSet; else image.src = src; };
  return <section className={styles.picker} aria-labelledby="see-in-room">
    <ViewTransition name={`photo-${chosen.slug}`} share="grow" default="none"><div className={styles.room}>
      {layers.map(({ floor, ready }, index) => <SiteImage key={floor.slug} src={floor.room} alt={floor === chosen ? t('{name} in a room', { name: productName(t, floor.name) }) : ''} fill sizes={ROOM_SIZES} ready={index ? ready : undefined} onReady={() => arrived(floor)}/>)}
    </div></ViewTransition>
    <div className={styles.side}>
      <h2 id="see-in-room">{t('See it in a room.')}</h2>
      <p className={styles.lead}>{t('Choose a floor, and the room changes with it.')}</p>
      <fieldset className={styles.rack}><legend className="sr-only">{t('Floors')}</legend>
        {series.map(([letter, own]) => <div key={letter} className={styles.series}>
          <div className={styles.planks}>{own.map((floor) => <label key={floor.slug} className={styles.plank} title={productName(t, floor.name)} onPointerEnter={() => warm(floor)}>
            <input type="radio" name={group} checked={floor === chosen} onChange={() => choose(floor)} aria-label={productName(t, floor.name)}/>
            <SiteImage src={stripOf(floor.color)} alt="" fill sizes="60px"/>
            {floor === chosen && <CheckIcon className={styles.mark}/>}
          </label>)}</div>
          <p><strong>{t(letter)}</strong> <span>{t('{thickness} thick', { thickness: own[0].thickness })}</span></p>
        </div>)}
      </fieldset>
      <div className={styles.chosen}><p>{productName(t, chosen.name)}</p><div>
        <Link href={`/products/${chosen.slug}`} className="button button-primary" aria-label={`${t('View this floor')}: ${productName(t, chosen.name)}`} onClick={() => carryPhoto(1)}>{t('View this floor')} <ArrowIcon/></Link>
        <Link href="/collections/flooring" className="text-link">{t('All flooring')} <ArrowIcon/></Link>
      </div></div>
    </div>
  </section>;
}
