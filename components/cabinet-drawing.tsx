import type { CabinetSize, FrontRow } from '@/lib/shop';
import { inches } from '@/lib/shop';
import { useT } from './language';

const TOE_KICK = 4.5;
const GAP = 0.75;
const FIXED_HEIGHTS: Record<string, number> = { drawer: 6, panel: 6, 'deep-drawer': 0, door: 0, 'tall-door': 0 };
const SHARES: Record<string, number> = { 'deep-drawer': 1, door: 1, 'tall-door': 1.8 };

function rows(front: FrontRow[], height: number) {
  const fixed = front.reduce((sum, [kind]) => sum + FIXED_HEIGHTS[kind], 0);
  const shares = front.reduce((sum, [kind]) => sum + (SHARES[kind] || 0), 0);
  const free = height - fixed - GAP * (front.length + 1);
  let next = GAP;
  return front.map(([kind, count]) => {
    const size = FIXED_HEIGHTS[kind] || free * SHARES[kind] / shares;
    const top = next;
    next += size + GAP;
    return { kind, count, top, size };
  });
}

/** Our own front-view drawing, made from the item's size, so every size has a picture. */
export function CabinetDrawing({ name, size: cabinet, labels = false }: { name: string; size: CabinetSize; labels?: boolean }) {
  const t = useT();
  const { width, height, group } = cabinet;
  const body = group === 'Wall' ? height : height - TOE_KICK;
  // One scale for a whole group, so a 12-inch cabinet looks narrower than a 36-inch one.
  const frame = group === 'Tall' ? 96 : 42;
  const left = (frame - width) / 2;
  const top = (frame - height) / 2;
  const text = frame / 17;
  return <svg className="cabinet-drawing" viewBox={labels ? `${-frame * .12} ${-frame * .06} ${frame * 1.24} ${frame * 1.2}` : `0 0 ${frame} ${frame}`} role="img" aria-label={t('Front drawing of {name}', { name })} strokeWidth={frame / 220} stroke="currentColor" fill="none">
    {group !== 'Wall' && <rect x={left + 1} y={top + body} width={width - 2} height={TOE_KICK} fill="#d8d6d1"/>}
    <rect x={left} y={top} width={width} height={body} fill="#eceae6"/>
    {rows(cabinet.front, body).map(({ kind, count, top: rowTop, size }, row) => Array.from({ length: count }, (_, index) => {
      const front = (width - GAP * (count + 1)) / count;
      const x = left + GAP + index * (front + GAP);
      const y = top + rowTop;
      const rail = Math.min(2, size / 4, front / 4);
      const door = kind.endsWith('door');
      const handle = count > 1 && index === 0 ? x + front - rail / 2 : x + rail / 2;
      const handleTop = group === 'Wall' || kind === 'tall-door' && row > 0 && group === 'Tall' ? y + (group === 'Wall' ? size - 6 : 4) : y + 2;
      return <g key={`${row}-${index}`}>
        <rect x={x} y={y} width={front} height={size} fill="#fbfaf8"/>
        <rect x={x + rail} y={y + rail} width={front - rail * 2} height={size - rail * 2} fill="#f3f1ed"/>
        {kind !== 'panel' && (door ? <path d={`M${handle} ${handleTop}v4`} strokeWidth={frame / 110}/> : <path d={`M${x + front / 2 - 2} ${y + size / 2}h4`} strokeWidth={frame / 110}/>)}
      </g>;
    }))}
    {labels && <g fill="currentColor" stroke="none" fontSize={text} textAnchor="middle">
      <path d={`M${left} ${top + height + text * .8}h${width}M${left + width + text * .8} ${top}v${height}`} stroke="currentColor" strokeWidth={frame / 300}/>
      <text x={left + width / 2} y={top + height + text * 2}>{inches(width)}</text>
      <text transform={`translate(${left + width + text * 1.9} ${top + height / 2}) rotate(90)`}>{inches(height)}</text>
    </g>}
  </svg>;
}
