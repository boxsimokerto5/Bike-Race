import * as THREE from 'three';
import { RacerProfile } from './types';
import { createJerseyTexture } from './textures';

export interface BikeRig {
  root: THREE.Group; // bottom-center pivot flush with ground (y = 0)
  tiltGroup: THREE.Group; // leans left/right in corners
  frontWheel: THREE.Group;
  rearWheel: THREE.Group;
  forkSteer: THREE.Group;
  crank: THREE.Group;
  torsoPivot: THREE.Group;
  leftHip: THREE.Group;
  leftKnee: THREE.Group;
  rightHip: THREE.Group;
  rightKnee: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftPedal: THREE.Mesh;
  rightPedal: THREE.Mesh;
  contactShadow: THREE.Mesh;
  updateAnimation: (
    wheelAngle: number,
    crankAngle: number,
    leanAngle: number,
    steerAngle: number,
    sprintAmount: number,
    speedNorm: number,
  ) => void;
  dispose: () => void;
}

const WHEEL_RADIUS = 0.36;
const REAR_Z = 0.57;
const FRONT_Z = -0.59;
const BB_Y = 0.31;
const BB_Z = 0.10;
const CRANK_R = 0.16;
const THIGH_LEN = 0.42;
const SHIN_LEN = 0.42;
const HIP_BASE_Y = 1.01;
const HIP_BASE_Z = 0.25;

// Shared reusable tube builder connecting two 3D points
function makeTube(
  p1: [number, number, number],
  p2: [number, number, number],
  radius: number,
  material: THREE.Material,
  radialSegments = 8,
): THREE.Mesh {
  const a = new THREE.Vector3(...p1);
  const b = new THREE.Vector3(...p2);
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  const geo = new THREE.CylinderGeometry(radius, radius, len, radialSegments);
  const mesh = new THREE.Mesh(geo, material);
  mesh.position.addVectors(a, b).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function buildWheel(
  tireMat: THREE.Material,
  rimMat: THREE.Material,
  metalMat: THREE.Material,
  spokeMat: THREE.Material,
  accentMat: THREE.Material,
): THREE.Group {
  const wheel = new THREE.Group();

  // Rubber tire (in YZ plane since bike rolls along -Z)
  const tire = new THREE.Mesh(
    new THREE.TorusGeometry(WHEEL_RADIUS - 0.025, 0.03, 12, 32),
    tireMat,
  );
  tire.rotation.y = Math.PI / 2;
  tire.castShadow = true;
  wheel.add(tire);

  // Deep-section aero carbon rim
  const rim = new THREE.Mesh(
    new THREE.TorusGeometry(WHEEL_RADIUS - 0.068, 0.022, 10, 32),
    rimMat,
  );
  rim.rotation.y = Math.PI / 2;
  wheel.add(rim);

  // Accent rim decal stripe
  const decal = new THREE.Mesh(
    new THREE.TorusGeometry(WHEEL_RADIUS - 0.068, 0.0235, 8, 12, Math.PI * 0.45),
    accentMat,
  );
  decal.rotation.y = Math.PI / 2;
  wheel.add(decal);

  // Brushed alloy hub
  const hub = new THREE.Mesh(
    new THREE.CylinderGeometry(0.032, 0.032, 0.11, 12),
    metalMat,
  );
  hub.rotation.z = Math.PI / 2;
  wheel.add(hub);

  // Disc brake rotor
  const rotor = new THREE.Mesh(
    new THREE.CylinderGeometry(0.088, 0.088, 0.008, 16),
    metalMat,
  );
  rotor.rotation.z = Math.PI / 2;
  rotor.position.x = -0.045;
  wheel.add(rotor);

  // 6 pairs of slender cross spokes
  for (let i = 0; i < 6; i++) {
    const spoke = new THREE.Mesh(
      new THREE.CylinderGeometry(0.004, 0.004, (WHEEL_RADIUS - 0.07) * 2, 4),
      spokeMat,
    );
    spoke.rotation.x = (i / 6) * Math.PI;
    wheel.add(spoke);
  }

  return wheel;
}

// 2-bone IK solver in the YZ sagittal plane (hip -> knee -> ankle, bending knee forward toward -Z)
function solveLegIK(
  hipY: number,
  hipZ: number,
  footY: number,
  footZ: number,
  upper: number,
  lower: number,
): { hipPitch: number; kneePitch: number } {
  const dy = footY - hipY;
  const dz = footZ - hipZ;
  const dist = THREE.MathUtils.clamp(Math.hypot(dy, dz), 0.18, upper + lower - 0.01);

  // Angle of hip->foot vector relative to straight down (0, -1, 0)
  // Forward is -Z, so positive pitch around +X swings straight-down leg toward -Z!
  const baseAngle = Math.atan2(-dz, -dy);
  const cosHip = THREE.MathUtils.clamp(
    (upper * upper + dist * dist - lower * lower) / (2 * upper * dist),
    -1,
    1,
  );
  const cosKnee = THREE.MathUtils.clamp(
    (upper * upper + lower * lower - dist * dist) / (2 * upper * lower),
    -1,
    1,
  );

  const hipOffset = Math.acos(cosHip);
  const kneeInterior = Math.acos(cosKnee);

  // Knee bends forward (-Z), so hip tilts forward (+offset), knee bends backward (-(PI - interior))
  return {
    hipPitch: baseAngle + hipOffset,
    kneePitch: -(Math.PI - kneeInterior),
  };
}

export function createBikeRig(
  profile: RacerProfile,
  shadowTexture: THREE.CanvasTexture,
): BikeRig {
  const root = new THREE.Group();
  const tiltGroup = new THREE.Group();
  root.add(tiltGroup);

  const disposables: Array<{ dispose: () => void }> = [];
  const trackMat = <T extends THREE.Material>(m: T): T => {
    disposables.push(m);
    return m;
  };

  // PBR materials with strong roughness/metalness contrast between adjacent parts
  const frameMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(profile.bikeColor),
      metalness: 0.45,
      roughness: 0.22,
      clearcoat: 1.0,
      clearcoatRoughness: 0.12,
    }),
  );
  const accentMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(profile.jerseyColor),
      metalness: 0.35,
      roughness: 0.32,
    }),
  );
  const carbonMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1a1f28,
      metalness: 0.2,
      roughness: 0.38,
    }),
  );
  const tireMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x181a1f,
      metalness: 0.0,
      roughness: 0.88,
    }),
  );
  const alloyMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xcbd5e1,
      metalness: 0.88,
      roughness: 0.2,
    }),
  );
  const spokeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      metalness: 0.85,
      roughness: 0.25,
    }),
  );

  const jerseyTex = createJerseyTexture(profile.jerseyColor, profile.accentColor);
  disposables.push(jerseyTex);
  const jerseyMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: jerseyTex,
      roughness: 0.78,
      metalness: 0.04,
    }),
  );
  const shortsMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x161b26,
      roughness: 0.84,
      metalness: 0.04,
    }),
  );
  const skinMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd9a17b,
      roughness: 0.65,
      metalness: 0.0,
    }),
  );
  const helmetMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(profile.helmetColor),
      roughness: 0.18,
      metalness: 0.22,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
    }),
  );
  const visorMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x111827,
      metalness: 0.78,
      roughness: 0.08,
      clearcoat: 1.0,
    }),
  );
  const shoeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      roughness: 0.36,
      metalness: 0.08,
    }),
  );

  // Soft radial contact shadow grounded flush at y = 0.025
  const shadowGeo = new THREE.PlaneGeometry(1.15, 2.25);
  const shadowMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: shadowTexture,
      transparent: true,
      opacity: 0.52,
      depthWrite: false,
    }),
  );
  const contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.y = 0.03;
  root.add(contactShadow);

  // --- REAR & FRONT WHEELS ---
  const rearWheel = buildWheel(tireMat, carbonMat, alloyMat, spokeMat, accentMat);
  rearWheel.position.set(0, WHEEL_RADIUS, REAR_Z);
  tiltGroup.add(rearWheel);

  const forkSteer = new THREE.Group();
  forkSteer.position.set(0, 0.78, -0.43);
  tiltGroup.add(forkSteer);

  const frontWheel = buildWheel(tireMat, carbonMat, alloyMat, spokeMat, accentMat);
  frontWheel.position.set(0, WHEEL_RADIUS - 0.78, FRONT_Z - -0.43);
  forkSteer.add(frontWheel);

  // Fork blades
  forkSteer.add(makeTube([-0.055, 0.02, 0.0], [-0.06, WHEEL_RADIUS - 0.78, FRONT_Z - -0.43], 0.017, frameMat));
  forkSteer.add(makeTube([0.055, 0.02, 0.0], [0.06, WHEEL_RADIUS - 0.78, FRONT_Z - -0.43], 0.017, frameMat));

  // Stem & aero drop handlebars attached to forkSteer
  forkSteer.add(makeTube([0, 0.08, 0.01], [0, 0.14, -0.09], 0.02, carbonMat));
  const barCross = makeTube([-0.24, 0.14, -0.09], [0.24, 0.14, -0.09], 0.018, carbonMat);
  forkSteer.add(barCross);

  // Curved drop hooks (left & right)
  const dropCurveL = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.24, 0.14, -0.09),
    new THREE.Vector3(-0.24, 0.12, -0.17),
    new THREE.Vector3(-0.24, 0.04, -0.19),
    new THREE.Vector3(-0.24, 0.01, -0.06),
  ]);
  const dropL = new THREE.Mesh(new THREE.TubeGeometry(dropCurveL, 12, 0.015, 8, false), tireMat);
  forkSteer.add(dropL);

  const dropCurveR = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.24, 0.14, -0.09),
    new THREE.Vector3(0.24, 0.12, -0.17),
    new THREE.Vector3(0.24, 0.04, -0.19),
    new THREE.Vector3(0.24, 0.01, -0.06),
  ]);
  const dropR = new THREE.Mesh(new THREE.TubeGeometry(dropCurveR, 12, 0.015, 8, false), tireMat);
  forkSteer.add(dropR);

  // Brake hoods
  const hoodGeo = new THREE.BoxGeometry(0.036, 0.07, 0.045);
  const hoodL = new THREE.Mesh(hoodGeo, tireMat);
  hoodL.position.set(-0.24, 0.16, -0.16);
  hoodL.rotation.x = 0.25;
  forkSteer.add(hoodL);
  const hoodR = hoodL.clone();
  hoodR.position.x = 0.24;
  forkSteer.add(hoodR);

  // --- DIAMOND AERO CARBON FRAME ---
  const headTop: [number, number, number] = [0, 0.85, -0.43];
  const headBot: [number, number, number] = [0, 0.72, -0.40];
  const seatCluster: [number, number, number] = [0, 0.79, 0.22];
  const bbPos: [number, number, number] = [0, BB_Y, BB_Z];

  tiltGroup.add(makeTube(headTop, headBot, 0.028, frameMat, 10)); // Head tube
  tiltGroup.add(makeTube(headTop, seatCluster, 0.026, frameMat, 10)); // Top tube
  tiltGroup.add(makeTube(headBot, bbPos, 0.031, frameMat, 10)); // Aero down tube
  tiltGroup.add(makeTube(seatCluster, bbPos, 0.025, frameMat, 10)); // Seat tube
  // Stays
  tiltGroup.add(makeTube([-0.045, BB_Y, BB_Z], [-0.058, WHEEL_RADIUS, REAR_Z], 0.013, frameMat));
  tiltGroup.add(makeTube([0.045, BB_Y, BB_Z], [0.058, WHEEL_RADIUS, REAR_Z], 0.013, frameMat));
  tiltGroup.add(makeTube([-0.028, 0.74, 0.22], [-0.058, WHEEL_RADIUS, REAR_Z], 0.012, accentMat));
  tiltGroup.add(makeTube([0.028, 0.74, 0.22], [0.058, WHEEL_RADIUS, REAR_Z], 0.012, accentMat));

  // Seatpost & racing saddle
  tiltGroup.add(makeTube(seatCluster, [0, 0.96, 0.26], 0.017, carbonMat));
  const saddle = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.04, 0.26), tireMat);
  saddle.position.set(0, 0.97, 0.25);
  saddle.castShadow = true;
  tiltGroup.add(saddle);

  // Water bottle in frame cage
  const bottle = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.034, 0.16, 10), accentMat);
  bottle.position.set(0, 0.50, -0.07);
  bottle.rotation.x = 0.72;
  tiltGroup.add(bottle);

  // Rear safety LED tail light
  const tailLight = new THREE.Mesh(
    new THREE.BoxGeometry(0.045, 0.025, 0.025),
    trackMat(new THREE.MeshStandardMaterial({ color: 0xff2222, emissive: 0xef4444, emissiveIntensity: 1.6 })),
  );
  tailLight.position.set(0, 0.89, 0.29);
  tiltGroup.add(tailLight);

  // --- CRANKSET & PEDALS ---
  const crank = new THREE.Group();
  crank.position.set(0, BB_Y, BB_Z);
  tiltGroup.add(crank);

  const chainring = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.115, 0.012, 20), alloyMat);
  chainring.rotation.z = Math.PI / 2;
  chainring.position.x = 0.065;
  crank.add(chainring);

  const leftArmCrank = new THREE.Mesh(new THREE.BoxGeometry(0.018, CRANK_R, 0.028), carbonMat);
  leftArmCrank.position.set(-0.08, -CRANK_R / 2, 0);
  crank.add(leftArmCrank);

  const rightArmCrank = new THREE.Mesh(new THREE.BoxGeometry(0.018, CRANK_R, 0.028), carbonMat);
  rightArmCrank.position.set(0.08, CRANK_R / 2, 0);
  crank.add(rightArmCrank);

  const pedalGeo = new THREE.BoxGeometry(0.09, 0.02, 0.08);
  const leftPedal = new THREE.Mesh(pedalGeo, carbonMat);
  leftPedal.position.set(-0.14, -CRANK_R, 0);
  crank.add(leftPedal);
  const rightPedal = new THREE.Mesh(pedalGeo, carbonMat);
  rightPedal.position.set(0.14, CRANK_R, 0);
  crank.add(rightPedal);

  // --- ARTICULATED CYCLIST ---
  // Pelvis / cycling shorts base
  const torsoPivot = new THREE.Group();
  torsoPivot.position.set(0, HIP_BASE_Y, HIP_BASE_Z);
  tiltGroup.add(torsoPivot);

  const pelvis = new THREE.Mesh(new THREE.CapsuleGeometry(0.135, 0.14, 6, 12), shortsMat);
  pelvis.rotation.z = Math.PI / 2;
  pelvis.position.set(0, 0.02, 0);
  pelvis.castShadow = true;
  torsoPivot.add(pelvis);

  // Torso (jersey) leaning forward
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.155, 0.34, 8, 14), jerseyMat);
  torso.scale.set(1.12, 1.0, 0.78);
  torso.position.set(0, 0.25, -0.17);
  torso.rotation.x = 0.72;
  torso.castShadow = true;
  torsoPivot.add(torso);

  // Shoulders yoke
  const shoulders = new THREE.Mesh(new THREE.CapsuleGeometry(0.095, 0.26, 6, 12), jerseyMat);
  shoulders.rotation.z = Math.PI / 2;
  shoulders.position.set(0, 0.42, -0.35);
  shoulders.castShadow = true;
  torsoPivot.add(shoulders);

  // Head & sculpted aero helmet
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.56, -0.46);
  torsoPivot.add(headGroup);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.115, 16, 14), skinMat);
  head.castShadow = true;
  headGroup.add(head);

  const helmet = new THREE.Mesh(
    new THREE.SphereGeometry(0.132, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.62),
    helmetMat,
  );
  helmet.scale.set(1.0, 0.94, 1.32);
  helmet.position.set(0, 0.02, 0.04);
  helmet.rotation.x = 0.16;
  helmet.castShadow = true;
  headGroup.add(helmet);

  // Helmet rear vent fin accent
  const fin = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.04, 0.16), accentMat);
  fin.position.set(0, 0.09, 0.12);
  fin.rotation.x = -0.12;
  headGroup.add(fin);

  // Sunglasses visor
  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.055, 0.08), visorMat);
  visor.position.set(0, 0.01, -0.105);
  headGroup.add(visor);

  // Arms reaching forward to brake hoods
  const makeArm = (side: -1 | 1): THREE.Group => {
    const g = new THREE.Group();
    g.position.set(side * 0.21, 0.40, -0.34);
    const upper = makeTube([0, 0, 0], [side * 0.02, -0.22, -0.16], 0.048, jerseyMat, 10);
    const forearm = makeTube([side * 0.02, -0.22, -0.16], [side * 0.03, -0.34, -0.39], 0.038, skinMat, 10);
    const glove = new THREE.Mesh(new THREE.SphereGeometry(0.042, 10, 10), tireMat);
    glove.position.set(side * 0.03, -0.34, -0.39);
    g.add(upper, forearm, glove);
    return g;
  };
  const leftArm = makeArm(-1);
  const rightArm = makeArm(1);
  torsoPivot.add(leftArm, rightArm);

  // Articulated legs (thigh + shin + cycling shoe)
  const makeLeg = (side: -1 | 1): { hip: THREE.Group; knee: THREE.Group } => {
    const hip = new THREE.Group();
    hip.position.set(side * 0.135, HIP_BASE_Y, HIP_BASE_Z);
    const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.068, THIGH_LEN - 0.12, 6, 10), shortsMat);
    thigh.position.set(0, -THIGH_LEN / 2, 0);
    thigh.castShadow = true;
    hip.add(thigh);

    const knee = new THREE.Group();
    knee.position.set(0, -THIGH_LEN, 0);
    const shin = new THREE.Mesh(new THREE.CapsuleGeometry(0.048, SHIN_LEN - 0.12, 6, 10), skinMat);
    shin.position.set(0, -SHIN_LEN / 2, 0);
    shin.castShadow = true;
    knee.add(shin);

    const sock = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.042, 0.14, 10), accentMat);
    sock.position.set(0, -SHIN_LEN + 0.09, 0);
    knee.add(sock);

    const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.065, 0.21), shoeMat);
    shoe.position.set(0, -SHIN_LEN - 0.01, -0.055);
    shoe.castShadow = true;
    knee.add(shoe);

    hip.add(knee);
    tiltGroup.add(hip);
    return { hip, knee };
  };

  const leftLeg = makeLeg(-1);
  const rightLeg = makeLeg(1);

  const updateAnimation = (
    wheelAngle: number,
    crankAngle: number,
    leanAngle: number,
    steerAngle: number,
    sprintAmount: number,
    speedNorm: number,
  ) => {
    rearWheel.rotation.x = -wheelAngle;
    frontWheel.rotation.x = -wheelAngle;
    forkSteer.rotation.y = steerAngle;
    crank.rotation.x = -crankAngle;
    // Keep pedals level relative to horizon
    leftPedal.rotation.x = crankAngle;
    rightPedal.rotation.x = crankAngle;

    tiltGroup.rotation.z = -leanAngle;

    // Rider rises out of the saddle & rocks side-to-side during hard sprints
    const sprintRock = sprintAmount * Math.sin(crankAngle) * 0.06;
    const sprintLift = sprintAmount * 0.07;
    const hipY = HIP_BASE_Y + sprintLift;
    const hipZ = HIP_BASE_Z - sprintAmount * 0.05;

    torsoPivot.position.set(sprintRock * 0.45, hipY, hipZ);
    torsoPivot.rotation.x = 0.04 + speedNorm * 0.08 + sprintAmount * 0.14;
    torsoPivot.rotation.z = -sprintRock * 1.1;

    // Left pedal world-local in tiltGroup
    // When crank.rotation.x = -crankAngle, point (0, -CRANK_R, 0) transforms to:
    // y' = -CRANK_R * cos(-crankAngle) = -CRANK_R * cos(crankAngle)
    // z' = -CRANK_R * sin(-crankAngle) = +CRANK_R * sin(crankAngle)
    const lFootY = BB_Y - CRANK_R * Math.cos(crankAngle) + 0.04;
    const lFootZ = BB_Z + CRANK_R * Math.sin(crankAngle);
    const rFootY = BB_Y + CRANK_R * Math.cos(crankAngle) + 0.04;
    const rFootZ = BB_Z - CRANK_R * Math.sin(crankAngle);

    leftLeg.hip.position.set(-0.135, hipY, hipZ);
    rightLeg.hip.position.set(0.135, hipY, hipZ);

    const lIK = solveLegIK(hipY, hipZ, lFootY, lFootZ, THIGH_LEN, SHIN_LEN);
    const rIK = solveLegIK(hipY, hipZ, rFootY, rFootZ, THIGH_LEN, SHIN_LEN);

    leftLeg.hip.rotation.x = lIK.hipPitch;
    leftLeg.knee.rotation.x = lIK.kneePitch;
    rightLeg.hip.rotation.x = rIK.hipPitch;
    rightLeg.knee.rotation.x = rIK.kneePitch;
  };

  // Initialize standing pose
  updateAnimation(0, 0.5, 0, 0, 0, 0);

  return {
    root,
    tiltGroup,
    frontWheel,
    rearWheel,
    forkSteer,
    crank,
    torsoPivot,
    leftHip: leftLeg.hip,
    leftKnee: leftLeg.knee,
    rightHip: rightLeg.hip,
    rightKnee: rightLeg.knee,
    leftArm,
    rightArm,
    leftPedal,
    rightPedal,
    contactShadow,
    updateAnimation,
    dispose() {
      root.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          (obj as THREE.Mesh).geometry.dispose();
        }
      });
      disposables.forEach((d) => d.dispose());
    },
  };
}
