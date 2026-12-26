import * as THREE from 'three';
import { BuiltTrackData } from './tracks';
import { ProceduralTextureSet } from './textures';

export interface ActivePickup {
  t: number;
  lane: number;
  mesh: THREE.Group;
  basePos: THREE.Vector3;
  collectedCooldown: number;
}

export interface ActiveCone {
  t: number;
  lane: number;
  mesh: THREE.Group;
  worldPos: THREE.Vector3;
  hitCooldown: number;
  tippedAngle: number;
}

export interface ActiveGravel {
  t: number;
  lane: number;
  radius: number;
  worldPos: THREE.Vector3;
}

export interface ActiveBoost {
  t: number;
  lane: number;
  length: number;
  width: number;
  worldPos: THREE.Vector3;
  mesh: THREE.Mesh;
}

export interface BuiltWorld {
  group: THREE.Group;
  pickups: ActivePickup[];
  cones: ActiveCone[];
  gravel: ActiveGravel[];
  boosts: ActiveBoost[];
  flagsMesh: THREE.InstancedMesh | null;
  flagBases: Array<{ pos: THREE.Vector3; yaw: number; phase: number }>;
  updateAnimatedProps: (time: number, dt: number) => void;
  dispose: () => void;
}

function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function createSkyDome(topHex: string, horizonHex: string): THREE.Mesh {
  const geo = new THREE.SphereGeometry(950, 32, 20);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uTopColor: { value: new THREE.Color(topHex) },
      uHorizonColor: { value: new THREE.Color(horizonHex) },
    },
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 uTopColor;
      uniform vec3 uHorizonColor;
      varying vec3 vWorldPos;
      void main() {
        float h = normalize(vWorldPos).y;
        float t = clamp(pow(max(h, 0.0), 0.58), 0.0, 1.0);
        vec3 col = mix(uHorizonColor, uTopColor, t);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const mesh = new THREE.Mesh(geo, mat);
  return mesh;
}

function createRoadRibbon(
  track: BuiltTrackData,
  widthOffsetLeft: number,
  widthOffsetRight: number,
  yOffsetLeft: number,
  yOffsetRight: number,
  uvRepeatLength: number,
  uvRepeatWidth = 1,
): THREE.BufferGeometry {
  const N = track.sampleCount;
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= N; i++) {
    const s = track.samples[i % N];
    const vCoord = (i / N) * (track.length / uvRepeatLength);

    const lx = s.position.x + s.right.x * widthOffsetLeft;
    const ly = s.position.y + yOffsetLeft;
    const lz = s.position.z + s.right.z * widthOffsetLeft;

    const rx = s.position.x + s.right.x * widthOffsetRight;
    const ry = s.position.y + yOffsetRight;
    const rz = s.position.z + s.right.z * widthOffsetRight;

    positions.push(lx, ly, lz, rx, ry, rz);
    normals.push(0, 1, 0, 0, 1, 0);
    uvs.push(0, vCoord, uvRepeatWidth, vCoord);

    if (i < N) {
      const base = i * 2;
      // Front-facing upward (+Y normal) triangle winding
      indices.push(base, base + 1, base + 2);
      indices.push(base + 1, base + 3, base + 2);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export function buildTrackWorld(
  track: BuiltTrackData,
  textures: ProceduralTextureSet,
): BuiltWorld {
  const group = new THREE.Group();
  const { def } = track;
  const halfW = def.roadWidth * 0.5;
  const rand = seededRand(def.id === 'bukit' ? 101 : def.id === 'pantai' ? 202 : 303);

  const disposables: Array<{ dispose: () => void }> = [];
  const trackRes = <T extends { dispose: () => void }>(r: T): T => {
    disposables.push(r);
    return r;
  };

  // --- SKY DOME ---
  const sky = createSkyDome(def.palette.skyTop, def.palette.skyHorizon);
  trackRes(sky.geometry);
  trackRes(sky.material as THREE.Material);
  group.add(sky);

  // --- WIDE GROUND BASE (extends far beyond playable loop to avoid floating void) ---
  const groundPlaneGeo = trackRes(new THREE.PlaneGeometry(1800, 1800, 1, 1));
  const groundMat = trackRes(
    new THREE.MeshStandardMaterial({
      map: textures.grassMap,
      roughness: 0.94,
      metalness: 0.0,
    }),
  );
  const groundPlane = new THREE.Mesh(groundPlaneGeo, groundMat);
  groundPlane.rotation.x = -Math.PI / 2;
  groundPlane.position.set(130, -2.5, -55);
  groundPlane.receiveShadow = true;
  group.add(groundPlane);

  if (def.palette.hasOcean) {
    const oceanGeo = trackRes(new THREE.PlaneGeometry(2400, 2400));
    const oceanMat = trackRes(
      new THREE.MeshPhysicalMaterial({
        color: def.palette.oceanColor,
        roughness: 0.16,
        metalness: 0.12,
        clearcoat: 0.85,
        clearcoatRoughness: 0.2,
      }),
    );
    const ocean = new THREE.Mesh(oceanGeo, oceanMat);
    ocean.rotation.x = -Math.PI / 2;
    ocean.position.set(130, -0.6, -55);
    group.add(ocean);
  }

  // --- DISTANT LAYERED MOUNTAIN RING ---
  const mtnGeo = trackRes(new THREE.ConeGeometry(110, 145, 7));
  const mtnMat = trackRes(
    new THREE.MeshStandardMaterial({
      color: def.palette.mountainColor,
      roughness: 0.95,
      metalness: 0.0,
      flatShading: true,
    }),
  );
  const mtnCount = 24;
  const mtns = new THREE.InstancedMesh(mtnGeo, mtnMat, mtnCount);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < mtnCount; i++) {
    const angle = (i / mtnCount) * Math.PI * 2;
    const dist = 500 + rand() * 190;
    const sx = 0.85 + rand() * 1.15;
    const sy = 0.65 + rand() * 1.05;
    dummy.position.set(
      130 + Math.cos(angle) * dist,
      sy * 68 - 10,
      -55 + Math.sin(angle) * dist,
    );
    dummy.rotation.set(0, rand() * Math.PI, 0);
    dummy.scale.set(sx, sy, sx * (0.8 + rand() * 0.4));
    dummy.updateMatrix();
    mtns.setMatrixAt(i, dummy.matrix);
  }
  mtns.instanceMatrix.needsUpdate = true;
  mtns.computeBoundingSphere();
  group.add(mtns);

  // --- ROAD ASPHALT RIBBON ---
  const asphaltGeo = trackRes(createRoadRibbon(track, -halfW, halfW, 0, 0, 18, 1));
  const asphaltMat = trackRes(
    new THREE.MeshStandardMaterial({
      map: textures.asphaltMap,
      bumpMap: textures.asphaltBump,
      bumpScale: 0.04,
      roughness: 0.82,
      metalness: 0.04,
    }),
  );
  const roadMesh = new THREE.Mesh(asphaltGeo, asphaltMat);
  roadMesh.receiveShadow = true;
  group.add(roadMesh);

  // --- RED-WHITE RUMBLE CURBS ---
  const curbW = 0.95;
  const curbMat = trackRes(
    new THREE.MeshStandardMaterial({
      map: textures.curbMap,
      roughness: 0.72,
      metalness: 0.05,
    }),
  );
  const curbLeftGeo = trackRes(createRoadRibbon(track, -halfW - curbW, -halfW, 0.09, 0.02, 10, 1));
  const curbRightGeo = trackRes(createRoadRibbon(track, halfW, halfW + curbW, 0.02, 0.09, 10, 1));
  const curbL = new THREE.Mesh(curbLeftGeo, curbMat);
  const curbR = new THREE.Mesh(curbRightGeo, curbMat);
  curbL.receiveShadow = true;
  curbR.receiveShadow = true;
  group.add(curbL, curbR);

  // --- SLOPING EMBANKMENT SHOULDERS (connects elevated road smoothly down into ground) ---
  const shoulderGeoL = trackRes(createRoadRibbon(track, -halfW - 42, -halfW - curbW + 0.05, -2.6, 0.04, 24, 3));
  const shoulderGeoR = trackRes(createRoadRibbon(track, halfW + curbW - 0.05, halfW + 42, 0.04, -2.6, 24, 3));
  const shoulderL = new THREE.Mesh(shoulderGeoL, groundMat);
  const shoulderR = new THREE.Mesh(shoulderGeoR, groundMat);
  shoulderL.receiveShadow = true;
  shoulderR.receiveShadow = true;
  group.add(shoulderL, shoulderR);

  // Outer grassy apron sloping lower for smooth transitions on high hills
  const bankL = trackRes(createRoadRibbon(track, -halfW - 110, -halfW - 40, -2.6, -2.5, 36, 4));
  const bankR = trackRes(createRoadRibbon(track, halfW + 40, halfW + 110, -2.5, -2.6, 36, 4));
  group.add(new THREE.Mesh(bankL, groundMat), new THREE.Mesh(bankR, groundMat));

  // --- START / FINISH GANTRY ARCH ---
  const s0 = track.samples[0];
  const gantry = new THREE.Group();
  gantry.position.copy(s0.position);
  gantry.rotation.y = Math.atan2(-s0.tangent.x, -s0.tangent.z);

  const trussMat = trackRes(
    new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      metalness: 0.72,
      roughness: 0.28,
    }),
  );
  const pillarGeo = trackRes(new THREE.CylinderGeometry(0.32, 0.38, 7.6, 12));
  const pillarL = new THREE.Mesh(pillarGeo, trussMat);
  pillarL.position.set(-halfW - 1.1, 3.8, 0);
  pillarL.castShadow = true;
  const pillarR = pillarL.clone();
  pillarR.position.x = halfW + 1.1;

  // Base plinths
  const plinthGeo = trackRes(new THREE.BoxGeometry(1.4, 0.9, 1.4));
  const plinthMat = trackRes(new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.85 }));
  const plinthL = new THREE.Mesh(plinthGeo, plinthMat);
  plinthL.position.set(-halfW - 1.1, 0.45, 0);
  const plinthR = plinthL.clone();
  plinthR.position.x = halfW + 1.1;

  const crossbarGeo = trackRes(new THREE.BoxGeometry(def.roadWidth + 3.0, 0.55, 0.6));
  const crossbar = new THREE.Mesh(crossbarGeo, trussMat);
  crossbar.position.set(0, 7.5, 0);
  crossbar.castShadow = true;

  const bannerGeo = trackRes(new THREE.PlaneGeometry(def.roadWidth + 1.4, 2.2));
  const bannerMat = trackRes(
    new THREE.MeshStandardMaterial({
      map: textures.bannerMap,
      roughness: 0.45,
      side: THREE.DoubleSide,
    }),
  );
  const bannerFront = new THREE.Mesh(bannerGeo, bannerMat);
  bannerFront.position.set(0, 6.2, 0.32);
  const bannerBack = bannerFront.clone();
  bannerBack.position.z = -0.32;
  bannerBack.rotation.y = Math.PI;

  // Start/finish road paint strip (polygonOffset avoids Z-fighting)
  const startLineGeo = trackRes(new THREE.PlaneGeometry(def.roadWidth - 0.5, 2.2));
  const startLineMat = trackRes(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.7,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
  );
  const startLine = new THREE.Mesh(startLineGeo, startLineMat);
  startLine.rotation.x = -Math.PI / 2;
  startLine.position.set(0, 0.025, 0);

  gantry.add(pillarL, pillarR, plinthL, plinthR, crossbar, bannerFront, bannerBack, startLine);
  group.add(gantry);

  // --- INSTANCED MULTI-PART TREES (Trunk + 3 Tiered Foliage Cones) ---
  const treePositions: Array<{ x: number; y: number; z: number; s: number; rot: number }> = [];
  const sampleCount = track.sampleCount;
  const _tmpPos = new THREE.Vector3();

  const isTooCloseToRoad = (tx: number, tz: number, minDist: number): boolean => {
    for (let i = 0; i < sampleCount; i += 4) {
      const sp = track.samples[i].position;
      const dx = tx - sp.x;
      const dz = tz - sp.z;
      if (dx * dx + dz * dz < minDist * minDist) return true;
    }
    return false;
  };

  for (let i = 0; i < sampleCount; i += 3) {
    const s = track.samples[i];
    for (const side of [-1, 1]) {
      if (rand() > 0.78) continue;
      // Skip ocean side on Pantai track for open coastal vista!
      if (def.palette.hasOcean && side === -1 && i > 30 && i < 210) continue;

      const offset = halfW + 7.5 + rand() * 34;
      const tx = s.position.x + s.right.x * side * offset;
      const tz = s.position.z + s.right.z * side * offset;
      if (isTooCloseToRoad(tx, tz, halfW + 6.5)) continue;

      // Ground height smoothly matches embankment near road
      const drop = Math.min(2.4, ((offset - halfW - curbW) / 40) * 2.4);
      const ty = s.position.y - drop - 0.15;
      treePositions.push({
        x: tx,
        y: ty,
        z: tz,
        s: 0.78 + rand() * 0.56,
        rot: rand() * Math.PI * 2,
      });
    }
  }

  const treeCount = treePositions.length;
  if (treeCount > 0) {
    const trunkGeo = trackRes(new THREE.CylinderGeometry(0.28, 0.44, 3.0, 7));
    const trunkMat = trackRes(new THREE.MeshStandardMaterial({ color: 0x5d4037, roughness: 0.92 }));
    const foliageGeo1 = trackRes(new THREE.ConeGeometry(2.6, 4.2, 8));
    const foliageGeo2 = trackRes(new THREE.ConeGeometry(2.05, 3.8, 8));
    const foliageGeo3 = trackRes(new THREE.ConeGeometry(1.4, 3.2, 8));
    const foliageMat = trackRes(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.86,
        metalness: 0.0,
      }),
    );

    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCount);
    const leaves1 = new THREE.InstancedMesh(foliageGeo1, foliageMat, treeCount);
    const leaves2 = new THREE.InstancedMesh(foliageGeo2, foliageMat, treeCount);
    const leaves3 = new THREE.InstancedMesh(foliageGeo3, foliageMat, treeCount);
    trunks.castShadow = true;
    leaves1.castShadow = true;

    const cBase = new THREE.Color(def.palette.foliageBase);
    const cA = new THREE.Color(def.palette.foliageTintA);
    const cB = new THREE.Color(def.palette.foliageTintB);
    const tmpCol = new THREE.Color();

    for (let i = 0; i < treeCount; i++) {
      const tp = treePositions[i];
      dummy.rotation.set(0, tp.rot, 0);
      dummy.scale.set(tp.s, tp.s, tp.s);

      dummy.position.set(tp.x, tp.y + 1.5 * tp.s, tp.z);
      dummy.updateMatrix();
      trunks.setMatrixAt(i, dummy.matrix);

      dummy.position.set(tp.x, tp.y + 4.0 * tp.s, tp.z);
      dummy.updateMatrix();
      leaves1.setMatrixAt(i, dummy.matrix);

      dummy.position.set(tp.x, tp.y + 6.2 * tp.s, tp.z);
      dummy.updateMatrix();
      leaves2.setMatrixAt(i, dummy.matrix);

      dummy.position.set(tp.x, tp.y + 8.0 * tp.s, tp.z);
      dummy.updateMatrix();
      leaves3.setMatrixAt(i, dummy.matrix);

      const mix = rand();
      tmpCol.copy(mix < 0.35 ? cA : mix < 0.7 ? cBase : cB);
      leaves1.setColorAt(i, tmpCol);
      leaves2.setColorAt(i, tmpCol);
      leaves3.setColorAt(i, tmpCol);
    }
    [trunks, leaves1, leaves2, leaves3].forEach((m) => {
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
      m.computeBoundingSphere();
      group.add(m);
    });
  }

  // --- INSTANCED ROADSIDE BARRIER POSTS & FLAGS ---
  const postMat = trackRes(new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.75, metalness: 0.25 }));
  const postGeo = trackRes(new THREE.CylinderGeometry(0.11, 0.13, 1.35, 8));
  const reflectorGeo = trackRes(new THREE.BoxGeometry(0.18, 0.22, 0.18));
  const reflectorMat = trackRes(new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xf59e0b, emissiveIntensity: 0.45 }));

  const postPositions: Array<{ x: number; y: number; z: number; yaw: number; side: number }> = [];
  const flagBases: Array<{ pos: THREE.Vector3; yaw: number; phase: number }> = [];

  for (let i = 0; i < sampleCount; i += 4) {
    const s = track.samples[i];
    const yaw = Math.atan2(-s.tangent.x, -s.tangent.z);
    for (const side of [-1, 1]) {
      const dist = halfW + 1.55;
      postPositions.push({
        x: s.position.x + s.right.x * side * dist,
        y: s.position.y + 0.04,
        z: s.position.z + s.right.z * side * dist,
        yaw,
        side,
      });
      if (i % 16 === 0 && (side === 1 || i % 32 === 0)) {
        flagBases.push({
          pos: new THREE.Vector3(
            s.position.x + s.right.x * side * (halfW + 3.1),
            s.position.y + 3.5,
            s.position.z + s.right.z * side * (halfW + 3.1),
          ),
          yaw,
          phase: i * 0.37,
        });
      }
    }
  }

  const posts = new THREE.InstancedMesh(postGeo, postMat, postPositions.length);
  const reflectors = new THREE.InstancedMesh(reflectorGeo, reflectorMat, postPositions.length);
  for (let i = 0; i < postPositions.length; i++) {
    const pp = postPositions[i];
    dummy.position.set(pp.x, pp.y + 0.68, pp.z);
    dummy.rotation.set(0, pp.yaw, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    posts.setMatrixAt(i, dummy.matrix);

    dummy.position.set(pp.x, pp.y + 1.24, pp.z);
    dummy.updateMatrix();
    reflectors.setMatrixAt(i, dummy.matrix);
  }
  posts.instanceMatrix.needsUpdate = true;
  reflectors.instanceMatrix.needsUpdate = true;
  posts.computeBoundingSphere();
  reflectors.computeBoundingSphere();
  group.add(posts, reflectors);

  // Flag poles + fluttering triangular pennants
  let flagsMesh: THREE.InstancedMesh | null = null;
  if (flagBases.length > 0) {
    const poleGeo = trackRes(new THREE.CylinderGeometry(0.055, 0.075, 4.1, 6));
    const poles = new THREE.InstancedMesh(poleGeo, postMat, flagBases.length);
    const flagShape = new THREE.Shape();
    flagShape.moveTo(0, 0.45);
    flagShape.lineTo(1.5, 0);
    flagShape.lineTo(0, -0.45);
    flagShape.closePath();
    const flagGeo = trackRes(new THREE.ShapeGeometry(flagShape));
    const flagMat = trackRes(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.65,
        side: THREE.DoubleSide,
      }),
    );
    flagsMesh = new THREE.InstancedMesh(flagGeo, flagMat, flagBases.length);
    const fColA = new THREE.Color(def.palette.bannerAccent);
    const fColB = new THREE.Color('#dc2626');
    const fColC = new THREE.Color('#f8fafc');
    for (let i = 0; i < flagBases.length; i++) {
      const fb = flagBases[i];
      dummy.position.set(fb.pos.x, fb.pos.y - 1.5, fb.pos.z);
      dummy.rotation.set(0, fb.yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      poles.setMatrixAt(i, dummy.matrix);

      dummy.position.copy(fb.pos);
      dummy.updateMatrix();
      flagsMesh.setMatrixAt(i, dummy.matrix);
      flagsMesh.setColorAt(i, i % 3 === 0 ? fColA : i % 3 === 1 ? fColB : fColC);
    }
    poles.instanceMatrix.needsUpdate = true;
    poles.computeBoundingSphere();
    flagsMesh.instanceMatrix.needsUpdate = true;
    if (flagsMesh.instanceColor) flagsMesh.instanceColor.needsUpdate = true;
    flagsMesh.computeBoundingSphere();
    group.add(poles, flagsMesh);
  }

  // --- INTERACTIVE BOOST PADS ---
  const boosts: ActiveBoost[] = [];
  const boostMat = trackRes(
    new THREE.MeshBasicMaterial({
      map: textures.boostMap,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
  );
  const tmpTan = new THREE.Vector3();
  const tmpRight = new THREE.Vector3();
  const tmpUp = new THREE.Vector3();

  for (const b of def.boosts) {
    track.sampleAt(b.t, _tmpPos, tmpTan, tmpRight, tmpUp);
    const worldPos = _tmpPos.clone().addScaledVector(tmpRight, b.lane * halfW);
    const geo = trackRes(new THREE.PlaneGeometry(b.width, b.length));
    const mesh = new THREE.Mesh(geo, boostMat);
    mesh.position.set(worldPos.x, worldPos.y + 0.04, worldPos.z);
    // Orient flat along track tangent & slope
    const q = new THREE.Quaternion().setFromRotationMatrix(
      new THREE.Matrix4().makeBasis(tmpRight, tmpUp, tmpTan.clone().negate()),
    );
    mesh.quaternion.copy(q);
    mesh.rotateX(-Math.PI / 2);
    group.add(mesh);
    boosts.push({ ...b, worldPos, mesh });
  }

  // --- GRAVEL PATCHES ---
  const gravel: ActiveGravel[] = [];
  const gravelMat = trackRes(
    new THREE.MeshStandardMaterial({
      map: textures.gravelMap,
      transparent: true,
      depthWrite: false,
      roughness: 0.98,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
  );
  for (const g of def.gravel) {
    track.sampleAt(g.t, _tmpPos, tmpTan, tmpRight, tmpUp);
    const worldPos = _tmpPos.clone().addScaledVector(tmpRight, g.lane * halfW);
    const mesh = new THREE.Mesh(trackRes(new THREE.PlaneGeometry(g.radius * 2.2, g.radius * 2.6)), gravelMat);
    mesh.position.set(worldPos.x, worldPos.y + 0.035, worldPos.z);
    mesh.rotation.x = -Math.PI / 2;
    mesh.rotation.z = rand() * Math.PI;
    group.add(mesh);
    gravel.push({ ...g, worldPos });
  }

  // --- HAZARD CONES ---
  const cones: ActiveCone[] = [];
  const coneBaseGeo = trackRes(new THREE.BoxGeometry(0.62, 0.08, 0.62));
  const coneBodyGeo = trackRes(new THREE.ConeGeometry(0.24, 0.85, 12));
  const coneStripeGeo = trackRes(new THREE.CylinderGeometry(0.11, 0.16, 0.18, 12));
  const coneOrangeMat = trackRes(new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.42 }));
  const coneWhiteMat = trackRes(new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35 }));
  const coneDarkMat = trackRes(new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.82 }));

  for (const c of def.cones) {
    track.sampleAt(c.t, _tmpPos, tmpTan, tmpRight, tmpUp);
    const worldPos = _tmpPos.clone().addScaledVector(tmpRight, c.lane * halfW);
    const coneGroup = new THREE.Group();
    coneGroup.position.copy(worldPos);
    const base = new THREE.Mesh(coneBaseGeo, coneDarkMat);
    base.position.y = 0.04;
    const body = new THREE.Mesh(coneBodyGeo, coneOrangeMat);
    body.position.y = 0.46;
    body.castShadow = true;
    const stripe = new THREE.Mesh(coneStripeGeo, coneWhiteMat);
    stripe.position.y = 0.56;
    coneGroup.add(base, body, stripe);
    group.add(coneGroup);
    cones.push({
      t: c.t,
      lane: c.lane,
      mesh: coneGroup,
      worldPos,
      hitCooldown: 0,
      tippedAngle: 0,
    });
  }

  // --- BIDON / WATER BOTTLE STAMINA PICKUPS ---
  const pickups: ActivePickup[] = [];
  const bottleBodyGeo = trackRes(new THREE.CylinderGeometry(0.24, 0.24, 0.68, 14));
  const bottleCapGeo = trackRes(new THREE.CylinderGeometry(0.15, 0.21, 0.16, 14));
  const bottleNozzleGeo = trackRes(new THREE.CylinderGeometry(0.06, 0.06, 0.14, 10));
  const ringGeo = trackRes(new THREE.TorusGeometry(0.48, 0.04, 8, 24));
  const bottleMat = trackRes(
    new THREE.MeshPhysicalMaterial({
      color: 0x0ea5e9,
      roughness: 0.2,
      metalness: 0.1,
      clearcoat: 1.0,
      emissive: 0x0284c7,
      emissiveIntensity: 0.35,
    }),
  );
  const capMat = trackRes(new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.3 }));
  const haloMat = trackRes(
    new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.72 }),
  );

  for (const p of def.pickups) {
    track.sampleAt(p.t, _tmpPos, tmpTan, tmpRight, tmpUp);
    const basePos = _tmpPos.clone().addScaledVector(tmpRight, p.lane * halfW);
    const g = new THREE.Group();
    g.position.set(basePos.x, basePos.y + 1.05, basePos.z);

    const body = new THREE.Mesh(bottleBodyGeo, bottleMat);
    const cap = new THREE.Mesh(bottleCapGeo, capMat);
    cap.position.y = 0.42;
    const nozzle = new THREE.Mesh(bottleNozzleGeo, capMat);
    nozzle.position.y = 0.56;
    const halo = new THREE.Mesh(ringGeo, haloMat);
    halo.rotation.x = Math.PI / 2;
    halo.position.y = -0.58;

    g.add(body, cap, nozzle, halo);
    group.add(g);
    pickups.push({ t: p.t, lane: p.lane, mesh: g, basePos, collectedCooldown: 0 });
  }

  const _animDummy = new THREE.Object3D();

  const updateAnimatedProps = (time: number, dt: number) => {
    // Animate fluttering flags
    if (flagsMesh) {
      for (let i = 0; i < flagBases.length; i++) {
        const fb = flagBases[i];
        _animDummy.position.copy(fb.pos);
        _animDummy.rotation.set(0, fb.yaw + Math.sin(time * 4.2 + fb.phase) * 0.28, 0);
        _animDummy.scale.set(1, 1, 1);
        _animDummy.updateMatrix();
        flagsMesh.setMatrixAt(i, _animDummy.matrix);
      }
      flagsMesh.instanceMatrix.needsUpdate = true;
    }

    // Float & spin bidon pickups
    for (const p of pickups) {
      if (p.collectedCooldown > 0) {
        p.collectedCooldown = Math.max(0, p.collectedCooldown - dt);
        p.mesh.visible = p.collectedCooldown <= 0;
      }
      if (p.mesh.visible) {
        p.mesh.position.y = p.basePos.y + 1.05 + Math.sin(time * 3.1 + p.t * 40) * 0.16;
        p.mesh.rotation.y = time * 2.1 + p.t * 10;
      }
    }

    // Recover tipped cones gracefully
    for (const c of cones) {
      if (c.hitCooldown > 0) {
        c.hitCooldown = Math.max(0, c.hitCooldown - dt);
      }
      const targetAngle = c.hitCooldown > 0.6 ? Math.PI * 0.44 : 0;
      c.tippedAngle = THREE.MathUtils.damp(c.tippedAngle, targetAngle, 8, dt);
      c.mesh.rotation.x = c.tippedAngle;
    }
  };

  return {
    group,
    pickups,
    cones,
    gravel,
    boosts,
    flagsMesh,
    flagBases,
    updateAnimatedProps,
    dispose() {
      disposables.forEach((d) => d.dispose());
    },
  };
}
