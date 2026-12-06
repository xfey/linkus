import { useState } from 'react';
import type { BadgeProgressDTO } from '../../../shared/contracts';
import sparkle from '../assets/badges/sparkle.png';
import shoeprints from '../assets/badges/shoeprints.fill.png';
import map from '../assets/badges/map.png';
import camera from '../assets/badges/camera.png';
import globe from '../assets/badges/globe.europe.africa.png';
import companions from '../assets/badges/person.2.png';
import paperplane from '../assets/badges/paperplane.png';
import categories from '../assets/badges/square.grid.2x2.png';
import { BottomSheet } from './BottomSheet';
import styles from './badges.module.css';

const icons: Record<string, string> = {
  'sparkle.png': sparkle, 'shoeprints.fill.png': shoeprints, 'map.png': map, 'camera.png': camera,
  'globe.europe.africa.png': globe, 'person.2.png': companions, 'paperplane.png': paperplane, 'square.grid.2x2.png': categories,
};
const tierNames = ['未解锁', '一档', '二档', '三档'] as const;
// Point-up regular hexagon: w = 100, h = 100 * 2 / sqrt(3).
const hexagon = '50,0 100,28.86751346 100,86.60254038 50,115.47005384 0,86.60254038 0,28.86751346';

function BadgeEmblem({ badge }: { badge: BadgeProgressDTO }) {
  return <span className={styles.emblem} data-tier={badge.tier} aria-hidden="true">
    <svg className={styles.outline} viewBox="0 0 100 115.47005384" focusable="false">
      {/* The centered 11.4% stroke is clipped by the same outer hexagon: 5.7% stays visible inside. */}
      {badge.tier === 3 && <polygon points={hexagon} className={styles.goldBorder} strokeWidth="11.4" />}
      <polygon points={hexagon} className={styles.focusRing} strokeWidth="4" />
    </svg>
    <span className={styles.icon} style={{ maskImage: `url("${icons[badge.icon] ?? sparkle}")`, WebkitMaskImage: `url("${icons[badge.icon] ?? sparkle}")` }} />
  </span>;
}

/** Preserves the server's tier/category ordering in one compact, eight-cell row. */
export function BadgeHoneycomb({ badges }: { badges: readonly BadgeProgressDTO[] }) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);
  const selected = badges.find(badge => badge.id === selectedId);
  if (!badges.length) return null;
  return <>
    <div className={styles.honeycomb}>
      <ul className={styles.grid} aria-label="徽章">
        {badges.map(badge => <li key={badge.id}>
          <button type="button" className={styles.badgeButton} aria-label={`${badge.name}，${tierNames[badge.tier]}`}
            aria-haspopup="dialog" onClick={() => { setSelectedId(badge.id); setDetailOpen(true); }}>
            <BadgeEmblem badge={badge} />
          </button>
        </li>)}
      </ul>
    </div>
    <BottomSheet open={detailOpen && Boolean(selected)} onClose={() => setDetailOpen(false)} title={selected?.name ?? '徽章'}>
      {selected && <div className={styles.detail}>
        <div className={styles.detailEmblem}><BadgeEmblem badge={selected} /></div>
        <p className={styles.condition}>{selected.condition}</p>
        <p className={styles.progress}>当前进度 <strong>{selected.current}</strong></p>
        <ul className={styles.thresholds} aria-label="档位门槛">
          {selected.targets ? selected.targets.map((target, index) => <li key={target} data-reached={selected.tier > index}
            aria-label={`${tierNames[index + 1]}，${target}，${selected.tier > index ? '已达成' : '未达成'}`}>
            {tierNames[index + 1]} · {target}
          </li>) : <li data-reached={selected.tier > 0}>{selected.tier > 0 ? '已获得' : '未解锁'}</li>}
        </ul>
      </div>}
    </BottomSheet>
  </>;
}
