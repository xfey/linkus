import { useCallback, useEffect, useState } from 'react';
import { AMapShanghaiMap } from './AMapShanghaiMap';
import { LeafletShanghaiMap } from './LeafletShanghaiMap';
import { loadMapConfig, type AMapConfig } from './amap-loader';
import type { MapProps } from './map-pin';
import styles from './shanghai-map.module.css';

/** Both engines accept/return WGS84; consumers and persisted tasks never see GCJ-02. */
export function ShanghaiMapView(props: MapProps) {
  const [config, setConfig] = useState<AMapConfig | { provider: 'osm' } | null>(null);
  const [failed, setFailed] = useState(false);
  const fallback = useCallback(() => setFailed(true), []);
  useEffect(() => {
    let active = true;
    void loadMapConfig().then(value => { if (active) setConfig(value); });
    return () => { active = false; };
  }, []);
  if (failed || config?.provider === 'osm') return <LeafletShanghaiMap {...props} />;
  if (config?.provider === 'amap') return <AMapShanghaiMap {...props} config={config} onUnavailable={fallback} />;
  const mode = props.mode ?? 'checkin';
  return <div className={styles.mapFrame} data-mode={mode} data-tiles="loading" data-source="loading"
    data-testid={mode === 'pick' ? 'shanghai-pin-picker' : mode === 'preview' ? 'squad-map' : 'shanghai-map'} />;
}
