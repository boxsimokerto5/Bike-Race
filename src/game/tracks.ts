import * as THREE from 'three';
import { RacerProfile, TrackId, TrackSummary } from './types';

export interface BoostZone {
  t: number; // 0..1 along loop
  lane: number; // lateral offset (-0.6..0.6 of halfWidth)
  length: number; // meters
  width: number; // meters
}

export interface PickupSpot {
  t: number;
  lane: number;
}

export interface HazardCone {
  t: number;
  lane: number;
}

export interface GravelPatch {
  t: number;
  lane: number;
  radius: number;
}

export interface TrackPalette {
  skyTop: string;
  skyHorizon: string;
  fogColor: string;
  fogDensity: number;
  sunColor: number;
  sunIntensity: number;
  sunDir: [number, number, number];
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  groundBase: string;
  groundLight: string;
  groundDark: string;
  foliageBase: number;
  foliageTintA: number;
  foliageTintB: number;
  mountainColor: number;
  hasOcean: boolean;
  oceanColor: number;
  bannerAccent: string;
}

export interface TrackDefinition {
  id: TrackId;
  name: string;
  subtitle: string;
  laps: number;
  roadWidth: number;
  difficulty: string;
  accentHex: string;
  controlPoints: Array<[number, number, number]>;
  palette: TrackPalette;
  boosts: BoostZone[];
  pickups: PickupSpot[];
  cones: HazardCone[];
  gravel: GravelPatch[];
}

export interface TrackSample {
  position: THREE.Vector3;
  tangent: THREE.Vector3;
  right: THREE.Vector3;
  up: THREE.Vector3;
  slope: number; // dy / ds
  curvature: number; // signed turn rate
}

export interface BuiltTrackData {
  def: TrackDefinition;
  curve: THREE.CatmullRomCurve3;
  length: number;
  samples: TrackSample[];
  sampleCount: number;
  minimapPath: string;
  projectMinimap: (x: number, z: number) => { x: number; y: number };
  sampleAt: (tWrapped: number, outPos: THREE.Vector3, outTan: THREE.Vector3, outRight: THREE.Vector3, outUp: THREE.Vector3) => { slope: number; curvature: number };
}

export const RACER_PROFILES: RacerProfile[] = [
  {
    id: 'player',
    name: 'Kamu',
    jerseyColor: '#f59e0b',
    accentColor: '#0f172a',
    bikeColor: '#f8fafc',
    helmetColor: '#f59e0b',
    isPlayer: true,
  },
  {
    id: 'ai-1',
    name: 'Raka Pratama',
    jerseyColor: '#dc2626',
    accentColor: '#ffffff',
    bikeColor: '#dc2626',
    helmetColor: '#f8fafc',
    isPlayer: false,
  },
  {
    id: 'ai-2',
    name: 'Bima Sakti',
    jerseyColor: '#2563eb',
    accentColor: '#38bdf8',
    bikeColor: '#1d4ed8',
    helmetColor: '#1e293b',
    isPlayer: false,
  },
  {
    id: 'ai-3',
    name: 'Dita Kirana',
    jerseyColor: '#059669',
    accentColor: '#a7f3d0',
    bikeColor: '#065f46',
    helmetColor: '#ecfdf5',
    isPlayer: false,
  },
  {
    id: 'ai-4',
    name: 'Yuda Mahendra',
    jerseyColor: '#7c3aed',
    accentColor: '#ddd6fe',
    bikeColor: '#4c1d95',
    helmetColor: '#f5f3ff',
    isPlayer: false,
  },
  {
    id: 'ai-5',
    name: 'Sari Wulandari',
    jerseyColor: '#e11d48',
    accentColor: '#fde047',
    bikeColor: '#1e293b',
    helmetColor: '#e11d48',
    isPlayer: false,
  },
];

export const TRACK_DEFS: Record<TrackId, TrackDefinition> = {
  bukit: {
    id: 'bukit',
    name: 'Bukit Pinus',
    subtitle: 'Jalan perbukitan rindang dengan tikungan mengalir',
    laps: 2,
    roadWidth: 12.5,
    difficulty: 'Menengah',
    accentHex: '#f59e0b',
    // Smooth closed clockwise loop (~1.1 km)
    controlPoints: [
      [0, 0, 0],
      [0, 0, -110],
      [30, 5, -210],
      [115, 11, -245],
      [215, 7, -210],
      [265, 2, -120],
      [240, 0, -25],
      [210, 6, 65],
      [155, 12, 130],
      [70, 5, 145],
      [12, 1, 95],
    ],
    palette: {
      skyTop: '#2466a8',
      skyHorizon: '#d9ecfa',
      fogColor: '#cfe5f6',
      fogDensity: 0.0024,
      sunColor: 0xfff1d6,
      sunIntensity: 2.35,
      sunDir: [0.6, 0.72, -0.35],
      hemiSky: 0x8cc4f0,
      hemiGround: 0x5c7a48,
      hemiIntensity: 1.05,
      groundBase: '#4f7d3a',
      groundLight: '#6ca04d',
      groundDark: '#385c29',
      foliageBase: 0x2d6a3e,
      foliageTintA: 0x3b7f44,
      foliageTintB: 0x215233,
      mountainColor: 0x62839e,
      hasOcean: false,
      oceanColor: 0x2a7ea6,
      bannerAccent: '#f59e0b',
    },
    boosts: [
      { t: 0.14, lane: -0.2, length: 12, width: 3.0 },
      { t: 0.36, lane: 0.25, length: 12, width: 3.0 },
      { t: 0.58, lane: -0.35, length: 12, width: 3.0 },
      { t: 0.82, lane: 0.0, length: 13, width: 3.2 },
    ],
    pickups: [
      { t: 0.08, lane: 0.35 },
      { t: 0.25, lane: -0.3 },
      { t: 0.46, lane: 0.25 },
      { t: 0.67, lane: -0.25 },
      { t: 0.89, lane: 0.3 },
    ],
    cones: [
      { t: 0.20, lane: 0.55 },
      { t: 0.42, lane: -0.5 },
      { t: 0.63, lane: 0.48 },
      { t: 0.76, lane: -0.52 },
      { t: 0.92, lane: 0.58 },
    ],
    gravel: [
      { t: 0.30, lane: -0.68, radius: 2.8 },
      { t: 0.52, lane: 0.66, radius: 3.0 },
      { t: 0.72, lane: -0.66, radius: 2.6 },
    ],
  },
  pantai: {
    id: 'pantai',
    name: 'Pantai Senja',
    subtitle: 'Lintasan pesisir cepat di bawah langit keemasan',
    laps: 2,
    roadWidth: 13.5,
    difficulty: 'Cepat',
    accentHex: '#f97316',
    controlPoints: [
      [0, 1.5, 0],
      [0, 1.5, -135],
      [48, 3.5, -245],
      [148, 3.0, -265],
      [255, 2.0, -210],
      [300, 1.5, -105],
      [270, 2.0, 20],
      [185, 3.0, 115],
      [80, 2.5, 130],
      [10, 1.5, 78],
    ],
    palette: {
      skyTop: '#2e4a7d',
      skyHorizon: '#f8be88',
      fogColor: '#e9bd96',
      fogDensity: 0.0021,
      sunColor: 0xffc684,
      sunIntensity: 2.6,
      sunDir: [-0.72, 0.36, -0.58],
      hemiSky: 0xffc8a2,
      hemiGround: 0x5c6858,
      hemiIntensity: 1.0,
      groundBase: '#b8a06e',
      groundLight: '#d1bb88',
      groundDark: '#968052',
      foliageBase: 0x3f7541,
      foliageTintA: 0x528d4b,
      foliageTintB: 0x2e5e32,
      mountainColor: 0x7c7484,
      hasOcean: true,
      oceanColor: 0x1e6d8f,
      bannerAccent: '#f97316',
    },
    boosts: [
      { t: 0.11, lane: 0.0, length: 14, width: 3.2 },
      { t: 0.31, lane: -0.35, length: 13, width: 3.0 },
      { t: 0.50, lane: 0.3, length: 14, width: 3.2 },
      { t: 0.71, lane: -0.2, length: 13, width: 3.0 },
      { t: 0.88, lane: 0.15, length: 14, width: 3.2 },
    ],
    pickups: [
      { t: 0.06, lane: -0.4 },
      { t: 0.22, lane: 0.35 },
      { t: 0.41, lane: -0.25 },
      { t: 0.62, lane: 0.3 },
      { t: 0.80, lane: -0.3 },
    ],
    cones: [
      { t: 0.17, lane: 0.58 },
      { t: 0.38, lane: -0.52 },
      { t: 0.57, lane: 0.55 },
      { t: 0.77, lane: -0.55 },
    ],
    gravel: [
      { t: 0.27, lane: 0.70, radius: 3.1 },
      { t: 0.66, lane: -0.70, radius: 3.1 },
    ],
  },
  puncak: {
    id: 'puncak',
    name: 'Tanjakan Puncak',
    subtitle: 'Ujian stamina dengan tanjakan curam dan turunan cepat',
    laps: 3,
    roadWidth: 11.8,
    difficulty: 'Tantangan',
    accentHex: '#10b981',
    controlPoints: [
      [0, 0, 0],
      [0, 2, -100],
      [42, 11, -185],
      [115, 22, -210],
      [198, 19, -170],
      [215, 11, -85],
      [148, 8, -22],
      [182, 15, 65],
      [142, 10, 145],
      [62, 4, 148],
      [10, 1, 88],
    ],
    palette: {
      skyTop: '#1f4e78',
      skyHorizon: '#b9d9e6',
      fogColor: '#b9d6e0',
      fogDensity: 0.0029,
      sunColor: 0xfff7e6,
      sunIntensity: 2.25,
      sunDir: [0.52, 0.82, -0.24],
      hemiSky: 0xaad4ec,
      hemiGround: 0x456040,
      hemiIntensity: 1.05,
      groundBase: '#3c6e3b',
      groundLight: '#508a4c',
      groundDark: '#2b522c',
      foliageBase: 0x225637,
      foliageTintA: 0x2e6e44,
      foliageTintB: 0x183f28,
      mountainColor: 0x4c6e80,
      hasOcean: false,
      oceanColor: 0x2a7ea6,
      bannerAccent: '#10b981',
    },
    boosts: [
      { t: 0.16, lane: -0.25, length: 12, width: 3.0 },
      { t: 0.44, lane: 0.25, length: 12, width: 3.0 },
      { t: 0.72, lane: 0.0, length: 13, width: 3.0 },
      { t: 0.90, lane: -0.15, length: 12, width: 3.0 },
    ],
    pickups: [
      { t: 0.10, lane: 0.3 },
      { t: 0.26, lane: -0.3 },
      { t: 0.37, lane: 0.28 },
      { t: 0.56, lane: -0.28 },
      { t: 0.68, lane: 0.25 },
      { t: 0.83, lane: -0.2 },
    ],
    cones: [
      { t: 0.22, lane: 0.52 },
      { t: 0.33, lane: -0.48 },
      { t: 0.52, lane: 0.46 },
      { t: 0.63, lane: -0.48 },
      { t: 0.79, lane: 0.50 },
      { t: 0.87, lane: -0.50 },
    ],
    gravel: [
      { t: 0.19, lane: -0.66, radius: 2.6 },
      { t: 0.49, lane: 0.65, radius: 2.7 },
      { t: 0.60, lane: -0.66, radius: 2.6 },
      { t: 0.85, lane: 0.65, radius: 2.8 },
    ],
  },
};

export const TRACK_LIST: TrackId[] = ['bukit', 'pantai', 'puncak'];

const _worldUp = new THREE.Vector3(0, 1, 0);

export function buildTrackData(id: TrackId): BuiltTrackData {
  const def = TRACK_DEFS[id];
  const pts = def.controlPoints.map(([x, y, z]) => new THREE.Vector3(x, y, z));
  const curve = new THREE.CatmullRomCurve3(pts, true, 'catmullrom', 0.5);
  const length = curve.getLength();
  const sampleCount = 320;
  const samples: TrackSample[] = [];

  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;

  for (let i = 0; i < sampleCount; i++) {
    const t = i / sampleCount;
    const position = curve.getPointAt(t);
    const tangent = curve.getTangentAt(t).normalize();
    const right = new THREE.Vector3().crossVectors(tangent, _worldUp).normalize();
    const up = new THREE.Vector3().crossVectors(right, tangent).normalize();
    const horizLen = Math.hypot(tangent.x, tangent.z) || 1;
    const slope = tangent.y / horizLen;

    if (position.x < minX) minX = position.x;
    if (position.x > maxX) maxX = position.x;
    if (position.z < minZ) minZ = position.z;
    if (position.z > maxZ) maxZ = position.z;

    samples.push({ position, tangent, right, up, slope, curvature: 0 });
  }

  // Compute signed curvature from adjacent tangents (positive = turning right)
  for (let i = 0; i < sampleCount; i++) {
    const prev = samples[(i - 1 + sampleCount) % sampleCount];
    const next = samples[(i + 1) % sampleCount];
    const dTanX = next.tangent.x - prev.tangent.x;
    const dTanZ = next.tangent.z - prev.tangent.z;
    const dotRight = dTanX * samples[i].right.x + dTanZ * samples[i].right.z;
    samples[i].curvature = dotRight / (2 * (length / sampleCount));
  }

  const pad = 28;
  const spanX = maxX - minX + pad * 2;
  const spanZ = maxZ - minZ + pad * 2;
  const span = Math.max(spanX, spanZ);
  const offsetX = (span - (maxX - minX)) * 0.5;
  const offsetZ = (span - (maxZ - minZ)) * 0.5;

  const projectMinimap = (x: number, z: number) => ({
    x: ((x - minX + offsetX) / span) * 100,
    y: ((z - minZ + offsetZ) / span) * 100,
  });

  const pathParts: string[] = [];
  for (let i = 0; i < sampleCount; i += 4) {
    const p = projectMinimap(samples[i].position.x, samples[i].position.z);
    pathParts.push(`${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`);
  }
  pathParts.push('Z');
  const minimapPath = pathParts.join(' ');

  const sampleAt = (
    tRaw: number,
    outPos: THREE.Vector3,
    outTan: THREE.Vector3,
    outRight: THREE.Vector3,
    outUp: THREE.Vector3,
  ) => {
    const t = ((tRaw % 1) + 1) % 1;
    const f = t * sampleCount;
    const i0 = Math.floor(f) % sampleCount;
    const i1 = (i0 + 1) % sampleCount;
    const alpha = f - Math.floor(f);
    const a = samples[i0];
    const b = samples[i1];

    outPos.lerpVectors(a.position, b.position, alpha);
    outTan.lerpVectors(a.tangent, b.tangent, alpha).normalize();
    outRight.lerpVectors(a.right, b.right, alpha).normalize();
    outUp.lerpVectors(a.up, b.up, alpha).normalize();

    return {
      slope: a.slope + (b.slope - a.slope) * alpha,
      curvature: a.curvature + (b.curvature - a.curvature) * alpha,
    };
  };

  return {
    def,
    curve,
    length,
    samples,
    sampleCount,
    minimapPath,
    projectMinimap,
    sampleAt,
  };
}

export function getTrackSummaries(): TrackSummary[] {
  return TRACK_LIST.map((id) => {
    const built = buildTrackData(id);
    return {
      id,
      name: built.def.name,
      subtitle: built.def.subtitle,
      laps: built.def.laps,
      lengthMeters: Math.round(built.length),
      difficulty: built.def.difficulty,
      accentHex: built.def.accentHex,
      minimapPath: built.minimapPath,
    };
  });
}
