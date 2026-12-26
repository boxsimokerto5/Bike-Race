import { BestRecord, TrackId } from './types';

const STORAGE_KEY = 'gowes-juara-records-v1';

type RecordsMap = Partial<Record<TrackId, BestRecord>>;

const EMPTY_RECORD: BestRecord = {
  bestFinishMs: null,
  bestLapMs: null,
  bestPosition: null,
};

function readAll(): RecordsMap {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') return parsed as RecordsMap;
  } catch {
    // ignore storage errors
  }
  return {};
}

function writeAll(map: RecordsMap): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore storage errors
  }
}

export function getBestRecord(trackId: TrackId): BestRecord {
  const all = readAll();
  return all[trackId] ?? { ...EMPTY_RECORD };
}

export function saveRaceRecord(
  trackId: TrackId,
  finishTimeMs: number,
  bestLapMs: number | null,
  position: number,
): { record: BestRecord; isNewRecord: boolean } {
  const all = readAll();
  const prev = all[trackId] ?? { ...EMPTY_RECORD };
  let isNewRecord = false;

  const next: BestRecord = { ...prev };
  if (prev.bestFinishMs === null || finishTimeMs < prev.bestFinishMs) {
    next.bestFinishMs = finishTimeMs;
    isNewRecord = true;
  }
  if (bestLapMs !== null && (prev.bestLapMs === null || bestLapMs < prev.bestLapMs)) {
    next.bestLapMs = bestLapMs;
  }
  if (prev.bestPosition === null || position < prev.bestPosition) {
    next.bestPosition = position;
  }

  all[trackId] = next;
  writeAll(all);
  return { record: next, isNewRecord };
}
