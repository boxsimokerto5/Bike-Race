export function formatRaceTime(ms: number): string {
  const safe = Math.max(0, ms);
  const totalSec = safe / 1000;
  const mins = Math.floor(totalSec / 60);
  const secs = Math.floor(totalSec % 60);
  const tenths = Math.floor((safe % 1000) / 100);
  const mm = String(mins).padStart(2, '0');
  const ss = String(secs).padStart(2, '0');
  return `${mm}:${ss}.${tenths}`;
}

export function formatGap(ms: number): string {
  if (ms <= 50) return '—';
  const sec = (ms / 1000).toFixed(2);
  return `+${sec} d`;
}
