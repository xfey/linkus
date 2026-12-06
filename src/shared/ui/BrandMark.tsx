/** Flat, rounded links; paired with the visible LinkUs wordmark. */
export function BrandMark({ size = 28 }: { size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 32 32" fill="none" stroke="var(--color-pine)" strokeWidth="3" aria-hidden="true" focusable="false" style={{ flexShrink: 0 }}>
    <rect x="2.5" y="8" width="17" height="16" rx="8" />
    <rect x="12.5" y="8" width="17" height="16" rx="8" />
  </svg>;
}
