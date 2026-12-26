export type TrackId = 'bukit' | 'pantai' | 'puncak';

export type GamePhase = 'title' | 'countdown' | 'racing' | 'paused' | 'finished';

export type CameraMode = 'chase' | 'close' | 'low';

export interface RacerProfile {
  id: string;
  name: string;
  jerseyColor: string;
  accentColor: string;
  bikeColor: string;
  helmetColor: string;
  isPlayer: boolean;
}

export interface RacerStanding {
  id: string;
  name: string;
  jerseyColor: string;
  isPlayer: boolean;
  position: number;
  lap: number;
  finished: boolean;
  finishTimeMs: number | null;
  gapMs: number;
  progress: number; // 0..totalLaps
}

export interface MinimapDot {
  x: number; // normalized 0..100
  y: number; // normalized 0..100
  color: string;
  isPlayer: boolean;
}

export interface BestRecord {
  bestFinishMs: number | null;
  bestLapMs: number | null;
  bestPosition: number | null;
}

export interface TrackSummary {
  id: TrackId;
  name: string;
  subtitle: string;
  laps: number;
  lengthMeters: number;
  difficulty: string;
  accentHex: string;
  minimapPath: string;
}

export interface HudSnapshot {
  phase: GamePhase;
  trackId: TrackId;
  trackName: string;
  cameraMode: CameraMode;
  muted: boolean;
  position: number;
  totalRacers: number;
  lap: number;
  totalLaps: number;
  speedKmh: number;
  stamina: number; // 0..100
  isSprinting: boolean;
  isDrafting: boolean;
  boostTimer: number; // >0 while boost pad active
  slopePercent: number;
  raceTimeMs: number;
  currentLapMs: number;
  bestLapMs: number | null;
  countdownValue: number; // 3, 2, 1, 0 ("MULAI!")
  bannerText: string | null;
  minimapPath: string;
  minimapDots: MinimapDot[];
  standings: RacerStanding[];
  isNewRecord: boolean;
  record: BestRecord;
  progressPercent: number;
  offRoad: boolean;
}

export interface TouchInputState {
  left: boolean;
  right: boolean;
  brake: boolean;
  sprint: boolean;
  pedal: boolean;
}
