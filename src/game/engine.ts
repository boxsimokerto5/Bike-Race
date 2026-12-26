import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  CameraMode,
  GamePhase,
  HudSnapshot,
  MinimapDot,
  RacerProfile,
  RacerStanding,
  TouchInputState,
  TrackId,
} from './types';
import { BuiltTrackData, RACER_PROFILES, buildTrackData } from './tracks';
import { ProceduralTextureSet, buildTextureSet } from './textures';
import { BikeRig, createBikeRig } from './bikeModel';
import { BuiltWorld, buildTrackWorld } from './trackBuilder';
import { RaceAudio } from './audio';
import { getBestRecord, saveRaceRecord } from './storage';

interface RacerEntity {
  profile: RacerProfile;
  rig: BikeRig;
  distance: number; // total meters ridden since start (can start slightly negative on grid)
  lateral: number; // meters from centerline (-halfW..+halfW)
  lateralVel: number;
  speed: number; // m/s (15 m/s = 54 km/h)
  wheelAngle: number;
  crankAngle: number;
  leanAngle: number;
  steerAngle: number;
  sprintBlend: number;
  stamina: number; // 0..100
  isSprinting: boolean;
  isDrafting: boolean;
  boostTimer: number;
  offRoad: boolean;
  lap: number; // 1..totalLaps
  lapStartMs: number;
  bestLapMs: number | null;
  finished: boolean;
  finishTimeMs: number | null;
  // AI personality
  aiBaseSpeed: number;
  aiTargetLane: number;
  aiLaneTimer: number;
  aiSprintCooldown: number;
  aiSprintTimer: number;
  // Reusable world position cache
  worldPos: THREE.Vector3;
  worldTan: THREE.Vector3;
  worldRight: THREE.Vector3;
  worldUp: THREE.Vector3;
  slope: number;
}

interface ParticleItem {
  active: boolean;
  age: number;
  maxAge: number;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  color: THREE.Color;
  scale: number;
}

const isSoftwareGl = (() => {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
})();

// Pre-allocated scratch math helpers (zero GC inside animation loop)
const _tmpBasis = new THREE.Matrix4();
const _tmpQuat = new THREE.Quaternion();
const _tmpVecA = new THREE.Vector3();
const _tmpVecB = new THREE.Vector3();
const _tmpVecC = new THREE.Vector3();
const _tmpUp = new THREE.Vector3(0, 1, 0);
const _camTargetPos = new THREE.Vector3();
const _camTargetLook = new THREE.Vector3();
const _particleDummy = new THREE.Object3D();

const PARTICLE_COUNT = 72;

export class CyclingGameEngine {
  private container: HTMLElement;
  private onSnapshot: (snap: HudSnapshot) => void;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private fillLight: THREE.DirectionalLight;
  private pmremGenerator: THREE.PMREMGenerator;
  private envRenderTarget: THREE.WebGLRenderTarget;

  private audio = new RaceAudio();
  private trackId: TrackId = 'bukit';
  private trackData!: BuiltTrackData;
  private textures: ProceduralTextureSet | null = null;
  private world: BuiltWorld | null = null;
  private racers: RacerEntity[] = [];

  // Particle pool
  private particles: ParticleItem[] = [];
  private particleMesh: THREE.InstancedMesh;

  // Game state
  private phase: GamePhase = 'title';
  private cameraMode: CameraMode = 'chase';
  private raceTimeMs = 0;
  private countdownTimer = 0;
  private lastCountdownBeep = 4;
  private bannerText: string | null = null;
  private bannerTimer = 0;
  private isNewRecord = false;
  private elapsedClock = 0;
  private hitstopTimer = 0;
  private shakeIntensity = 0;
  private snapAccumulator = 0;
  private titleOrbitAngle = 0;
  private disposed = false;
  private frameId = 0;
  private lastFrameMs = performance.now();
  private contextLost = false;

  // Camera smooth state
  private camPos = new THREE.Vector3(0, 4, 9);
  private camLook = new THREE.Vector3(0, 1.5, -10);
  private currentFov = 58;

  // Inputs
  private keys = new Set<string>();
  private touch: TouchInputState = {
    left: false,
    right: false,
    brake: false,
    sprint: false,
    pedal: false,
  };
  private boostCooldown = 0;
  private resizeHandler: () => void;
  private keyDownHandler: (e: KeyboardEvent) => void;
  private keyUpHandler: (e: KeyboardEvent) => void;
  private blurHandler: () => void;
  private ctxLostHandler: (e: Event) => void;
  private ctxRestoredHandler: () => void;

  constructor(container: HTMLElement, onSnapshot: (snap: HudSnapshot) => void) {
    this.container = container;
    this.onSnapshot = onSnapshot;

    this.scene = new THREE.Scene();

    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(58, w / h, 0.25, 1400);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.setSize(w, h);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = !isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    // Mandatory studio environment reflection (RoomEnvironment)
    this.pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    this.envRenderTarget = this.pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = this.envRenderTarget.texture;

    // 3-point warm/cool outdoor rig
    this.hemiLight = new THREE.HemisphereLight(0x8cc4f0, 0x5c7a48, 1.05);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff1d6, 2.35);
    this.sunLight.castShadow = !isSoftwareGl;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    const d = 28;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = 140;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.03;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.fillLight = new THREE.DirectionalLight(0xa5d4ff, 0.45);
    this.fillLight.position.set(-20, 12, 30);
    this.scene.add(this.fillLight);

    // Pooled particle mesh (dust, boost sparks, pickup bursts)
    const pGeo = new THREE.BoxGeometry(0.18, 0.18, 0.18);
    const pMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.particleMesh = new THREE.InstancedMesh(pGeo, pMat, PARTICLE_COUNT);
    this.particleMesh.frustumCulled = false;
    this.particleMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    const zeroMat = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < PARTICLE_COUNT; i++) {
      this.particles.push({
        active: false,
        age: 0,
        maxAge: 0.5,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        color: new THREE.Color(0xffffff),
        scale: 1,
      });
      this.particleMesh.setMatrixAt(i, zeroMat);
      this.particleMesh.setColorAt(i, this.particles[i].color);
    }
    this.scene.add(this.particleMesh);

    // Load initial track
    this.loadTrack(this.trackId);
    if (!isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    // Bind events
    this.resizeHandler = () => {
      if (this.disposed) return;
      const rw = this.container.clientWidth || window.innerWidth;
      const rh = this.container.clientHeight || window.innerHeight;
      this.camera.aspect = rw / rh;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(rw, rh);
    };
    window.addEventListener('resize', this.resizeHandler);

    this.keyDownHandler = (e: KeyboardEvent) => {
      const code = e.code;
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) {
        e.preventDefault();
      }
      this.audio.unlock();

      if (!e.repeat) {
        if (code === 'Escape' || code === 'KeyP') {
          if (this.phase === 'racing' || this.phase === 'countdown') {
            this.pauseRace();
            return;
          } else if (this.phase === 'paused') {
            this.resumeRace();
            return;
          }
        }
        if (code === 'KeyC') {
          this.cycleCamera();
        }
        if (code === 'KeyM') {
          this.toggleMute();
        }
        if ((code === 'Enter' || code === 'Space') && this.phase === 'title') {
          this.startRace();
          return;
        }
        if (code === 'KeyR' && (this.phase === 'paused' || this.phase === 'finished')) {
          this.startRace();
          return;
        }
      }
      this.keys.add(code);
    };

    this.keyUpHandler = (e: KeyboardEvent) => {
      this.keys.delete(e.code);
    };

    this.blurHandler = () => {
      this.keys.clear();
      this.touch = { left: false, right: false, brake: false, sprint: false, pedal: false };
    };

    this.ctxLostHandler = (e: Event) => {
      e.preventDefault();
      this.contextLost = true;
    };
    this.ctxRestoredHandler = () => {
      this.contextLost = false;
    };

    window.addEventListener('keydown', this.keyDownHandler);
    window.addEventListener('keyup', this.keyUpHandler);
    window.addEventListener('blur', this.blurHandler);
    this.renderer.domElement.addEventListener('webglcontextlost', this.ctxLostHandler);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.ctxRestoredHandler);

    this.emitSnapshot();
    this.lastFrameMs = performance.now();
    this.scheduleNextFrame();
  }

  private loadTrack(trackId: TrackId): void {
    this.trackId = trackId;

    // Clean up previous track world & racers
    if (this.world) {
      this.scene.remove(this.world.group);
      this.world.dispose();
      this.world = null;
    }
    for (const r of this.racers) {
      this.scene.remove(r.rig.root);
      r.rig.dispose();
    }
    this.racers = [];
    if (this.textures) {
      this.textures.dispose();
      this.textures = null;
    }

    this.trackData = buildTrackData(trackId);
    const { palette } = this.trackData.def;

    // Lighting & horizon-matched fog
    this.scene.background = new THREE.Color(palette.fogColor);
    this.scene.fog = new THREE.FogExp2(palette.fogColor, palette.fogDensity);
    this.sunLight.color.setHex(palette.sunColor);
    this.sunLight.intensity = palette.sunIntensity;
    this.hemiLight.color.setHex(palette.hemiSky);
    this.hemiLight.groundColor.setHex(palette.hemiGround);
    this.hemiLight.intensity = palette.hemiIntensity;

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.textures = buildTextureSet(
      maxAniso,
      palette.groundBase,
      palette.groundLight,
      palette.groundDark,
    );

    this.world = buildTrackWorld(this.trackData, this.textures);
    this.scene.add(this.world.group);

    // Spawn 6 cyclists on a crisp 2x3 staggered starting grid
    const gridOffsets: Array<{ dist: number; lat: number; aiSpeed: number }> = [
      { dist: -6.5, lat: -1.6, aiSpeed: 0 }, // player starts back-mid for fun overtakes!
      { dist: -1.2, lat: 1.6, aiSpeed: 15.8 },
      { dist: -1.2, lat: -1.8, aiSpeed: 15.2 },
      { dist: -4.0, lat: 1.9, aiSpeed: 14.6 },
      { dist: -4.0, lat: -2.0, aiSpeed: 14.1 },
      { dist: -6.5, lat: 1.8, aiSpeed: 13.7 },
    ];

    RACER_PROFILES.forEach((profile, idx) => {
      const rig = createBikeRig(profile, this.textures!.shadowMap);
      this.scene.add(rig.root);
      const grid = gridOffsets[idx];
      const r: RacerEntity = {
        profile,
        rig,
        distance: grid.dist,
        lateral: grid.lat,
        lateralVel: 0,
        speed: 0,
        wheelAngle: 0,
        crankAngle: idx * 1.1,
        leanAngle: 0,
        steerAngle: 0,
        sprintBlend: 0,
        stamina: 100,
        isSprinting: false,
        isDrafting: false,
        boostTimer: 0,
        offRoad: false,
        lap: 1,
        lapStartMs: 0,
        bestLapMs: null,
        finished: false,
        finishTimeMs: null,
        aiBaseSpeed: grid.aiSpeed,
        aiTargetLane: grid.lat,
        aiLaneTimer: 1.5 + idx * 0.6,
        aiSprintCooldown: 6 + idx * 2.5,
        aiSprintTimer: 0,
        worldPos: new THREE.Vector3(),
        worldTan: new THREE.Vector3(),
        worldRight: new THREE.Vector3(),
        worldUp: new THREE.Vector3(),
        slope: 0,
      };
      this.placeRacerTransform(r);
      this.racers.push(r);
    });

    this.resetParticles();
    this.snapCameraToInitial();
  }

  private resetGrid(): void {
    const gridOffsets = [
      { dist: -6.5, lat: -1.6 },
      { dist: -1.2, lat: 1.6 },
      { dist: -1.2, lat: -1.8 },
      { dist: -4.0, lat: 1.9 },
      { dist: -4.0, lat: -2.0 },
      { dist: -6.5, lat: 1.8 },
    ];
    this.racers.forEach((r, idx) => {
      r.distance = gridOffsets[idx].dist;
      r.lateral = gridOffsets[idx].lat;
      r.lateralVel = 0;
      r.speed = 0;
      r.leanAngle = 0;
      r.steerAngle = 0;
      r.sprintBlend = 0;
      r.stamina = 100;
      r.isSprinting = false;
      r.isDrafting = false;
      r.boostTimer = 0;
      r.offRoad = false;
      r.lap = 1;
      r.lapStartMs = 0;
      r.bestLapMs = null;
      r.finished = false;
      r.finishTimeMs = null;
      r.aiTargetLane = gridOffsets[idx].lat;
      r.aiLaneTimer = 1.5 + idx * 0.5;
      r.aiSprintCooldown = 7 + idx * 2.2;
      r.aiSprintTimer = 0;
      this.placeRacerTransform(r);
    });
    if (this.world) {
      this.world.pickups.forEach((p) => {
        p.collectedCooldown = 0;
        p.mesh.visible = true;
      });
      this.world.cones.forEach((c) => {
        c.hitCooldown = 0;
        c.tippedAngle = 0;
        c.mesh.rotation.x = 0;
      });
    }
    this.resetParticles();
    this.raceTimeMs = 0;
    this.isNewRecord = false;
    this.bannerText = null;
    this.bannerTimer = 0;
    this.hitstopTimer = 0;
    this.shakeIntensity = 0;
    this.boostCooldown = 0;
  }

  private resetParticles(): void {
    const zeroMat = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < PARTICLE_COUNT; i++) {
      this.particles[i].active = false;
      this.particleMesh.setMatrixAt(i, zeroMat);
    }
    this.particleMesh.instanceMatrix.needsUpdate = true;
  }

  private spawnBurst(origin: THREE.Vector3, count: number, colorHex: number, speed = 4.5): void {
    let spawned = 0;
    for (let i = 0; i < PARTICLE_COUNT && spawned < count; i++) {
      const p = this.particles[i];
      if (!p.active) {
        p.active = true;
        p.age = 0;
        p.maxAge = 0.28 + Math.random() * 0.28;
        p.pos.copy(origin);
        p.vel.set(
          (Math.random() - 0.5) * speed * 1.4,
          1.2 + Math.random() * speed * 0.8,
          (Math.random() - 0.5) * speed * 1.4,
        );
        p.color.setHex(colorHex);
        p.scale = 0.7 + Math.random() * 0.8;
        this.particleMesh.setColorAt(i, p.color);
        spawned++;
      }
    }
    if (this.particleMesh.instanceColor) {
      this.particleMesh.instanceColor.needsUpdate = true;
    }
  }

  // --- Public controls ---
  selectTrack(trackId: TrackId): void {
    if (this.trackId === trackId && this.phase === 'title') return;
    this.audio.unlock();
    this.loadTrack(trackId);
    if (this.phase !== 'title') {
      this.phase = 'title';
    }
    this.emitSnapshot();
  }

  startRace(): void {
    this.audio.unlock();
    this.resetGrid();
    this.phase = 'countdown';
    this.countdownTimer = 3.2;
    this.lastCountdownBeep = 4;
    this.snapCameraToChase();
    this.emitSnapshot();
  }

  pauseRace(): void {
    if (this.phase === 'racing' || this.phase === 'countdown') {
      this.phase = 'paused';
      this.audio.updateContinuous(0, 0, false, false, false, false);
      this.emitSnapshot();
    }
  }

  resumeRace(): void {
    if (this.phase === 'paused') {
      this.phase = this.countdownTimer > 0.4 ? 'countdown' : 'racing';
      this.lastFrameMs = performance.now();
      this.emitSnapshot();
    }
  }

  returnToTitle(): void {
    this.phase = 'title';
    this.resetGrid();
    this.audio.updateContinuous(0, 0, false, false, false, false);
    this.emitSnapshot();
  }

  cycleCamera(): void {
    const order: CameraMode[] = ['chase', 'close', 'low'];
    const idx = (order.indexOf(this.cameraMode) + 1) % order.length;
    this.cameraMode = order[idx];
    this.emitSnapshot();
  }

  toggleMute(): void {
    this.audio.unlock();
    this.audio.toggleMute();
    this.emitSnapshot();
  }

  setTouchInput(partial: Partial<TouchInputState>): void {
    this.audio.unlock();
    this.touch = { ...this.touch, ...partial };
  }

  // --- Loop scheduling (respects Software WebGL pacing!) ---
  private scheduleNextFrame(): void {
    if (this.disposed) return;
    if (isSoftwareGl) {
      this.frameId = requestAnimationFrame(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = (): void => {
    if (this.disposed) return;
    const now = performance.now();
    const rawDt = (now - this.lastFrameMs) / 1000;
    this.lastFrameMs = now;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);

    if (!this.contextLost) {
      this.update(dt);
      this.renderer.render(this.scene, this.camera);
    }

    if (isSoftwareGl) {
      this.afterDraw(() => {
        if (!this.disposed) this.tick();
      });
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  private update(dt: number): void {
    this.elapsedClock += dt;

    if (this.bannerTimer > 0) {
      this.bannerTimer = Math.max(0, this.bannerTimer - dt);
      if (this.bannerTimer === 0) {
        this.bannerText = null;
      }
    }

    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      this.updateCamera(dt);
      return;
    }

    if (this.phase === 'title') {
      this.titleOrbitAngle += dt * 0.28;
      this.world?.updateAnimatedProps(this.elapsedClock, dt);
      // Gentle living breathing idle on cyclists
      for (let i = 0; i < this.racers.length; i++) {
        const r = this.racers[i];
        r.rig.updateAnimation(0, this.elapsedClock * 0.4 + i, 0, Math.sin(this.elapsedClock + i) * 0.03, 0, 0.1);
      }
      this.updateTitleCamera(dt);
      this.audio.updateContinuous(dt, 0, false, false, false, false);
    } else if (this.phase === 'countdown') {
      this.countdownTimer -= dt;
      const ceilVal = Math.ceil(this.countdownTimer);
      if (ceilVal < this.lastCountdownBeep && ceilVal >= 0 && ceilVal <= 3) {
        this.lastCountdownBeep = ceilVal;
        if (ceilVal > 0) {
          this.audio.playCountdown(false);
        } else {
          this.audio.playCountdown(true);
        }
        this.emitSnapshot();
      }
      this.world?.updateAnimatedProps(this.elapsedClock, dt);
      this.updateCamera(dt);
      if (this.countdownTimer <= 0) {
        this.phase = 'racing';
        this.showBanner('MULAI!', 1.0);
        this.emitSnapshot();
      }
    } else if (this.phase === 'racing') {
      this.raceTimeMs += dt * 1000;
      this.boostCooldown = Math.max(0, this.boostCooldown - dt);
      this.stepSimulation(dt);
      this.world?.updateAnimatedProps(this.elapsedClock, dt);
      this.updateParticles(dt);
      this.updateCamera(dt);
    } else if (this.phase === 'finished') {
      // Gently coast everyone forward after crossing the finish line
      this.stepPostFinish(dt);
      this.world?.updateAnimatedProps(this.elapsedClock, dt);
      this.updateParticles(dt);
      this.updateTitleCamera(dt);
      this.audio.updateContinuous(dt, 0.12, false, false, false, false);
    }

    this.snapAccumulator += dt;
    if (this.snapAccumulator >= 0.065) {
      this.snapAccumulator = 0;
      this.emitSnapshot();
    }
  }

  private showBanner(text: string, duration: number): void {
    this.bannerText = text;
    this.bannerTimer = duration;
  }

  private stepSimulation(dt: number): void {
    const trackLen = this.trackData.length;
    const halfW = this.trackData.def.roadWidth * 0.5;
    const player = this.racers[0];

    const accelHeld = this.keys.has('KeyW') || this.keys.has('ArrowUp') || this.touch.pedal;
    const brakeHeld = this.keys.has('KeyS') || this.keys.has('ArrowDown') || this.touch.brake;
    const leftHeld = this.keys.has('KeyA') || this.keys.has('ArrowLeft') || this.touch.left;
    const rightHeld = this.keys.has('KeyD') || this.keys.has('ArrowRight') || this.touch.right;
    const sprintHeld = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.keys.has('Space') || this.touch.sprint;

    // Reset drafting state first
    for (const r of this.racers) r.isDrafting = false;

    // Compute drafting (riding closely behind another rider)
    for (const r of this.racers) {
      if (r.speed < 7) continue;
      for (const other of this.racers) {
        if (other === r) continue;
        const dDist = other.distance - r.distance;
        const dLat = Math.abs(other.lateral - r.lateral);
        if (dDist > 2.2 && dDist < 12.5 && dLat < 1.35) {
          r.isDrafting = true;
          break;
        }
      }
    }

    // Update each racer
    for (let i = 0; i < this.racers.length; i++) {
      const r = this.racers[i];
      if (r.profile.isPlayer) {
        this.stepPlayerPhysics(r, dt, accelHeld, brakeHeld, leftHeld, rightHeld, sprintHeld, halfW);
      } else {
        this.stepAiPhysics(r, player, dt, halfW);
      }

      // Check interactions with boosts, pickups, cones, gravel
      this.handleTrackInteractions(r, halfW);

      // Advance distance along loop
      const prevDist = r.distance;
      r.distance += r.speed * dt;
      r.wheelAngle += (r.speed * dt) / 0.36;
      const isPedaling = r.profile.isPlayer ? accelHeld || r.isSprinting : r.speed > 4;
      if (isPedaling && r.speed > 0.5) {
        r.crankAngle += (r.speed * 0.62 + (r.isSprinting ? 2.4 : 0)) * dt;
      }

      // Check lap crossing at multiple of trackLen
      if (r.distance > 0 && !r.finished) {
        const prevLap = Math.floor(Math.max(0, prevDist) / trackLen) + 1;
        const newLap = Math.floor(r.distance / trackLen) + 1;
        if (newLap > prevLap && newLap > r.lap) {
          const lapDuration = this.raceTimeMs - r.lapStartMs;
          if (r.bestLapMs === null || lapDuration < r.bestLapMs) {
            r.bestLapMs = lapDuration;
          }
          r.lapStartMs = this.raceTimeMs;
          r.lap = newLap;

          if (newLap > this.trackData.def.laps) {
            r.finished = true;
            r.lap = this.trackData.def.laps;
            r.finishTimeMs = this.raceTimeMs;
            if (r.profile.isPlayer) {
              this.handlePlayerFinish(r);
            }
          } else if (r.profile.isPlayer) {
            this.audio.playLapBell();
            if (newLap === this.trackData.def.laps) {
              this.showBanner('Putaran Terakhir!', 1.8);
            } else {
              this.showBanner(`Putaran ${newLap}`, 1.4);
            }
          }
        }
      }

      this.placeRacerTransform(r);
    }

    // Resolve gentle rider-to-rider shoulder bumps
    for (let i = 0; i < this.racers.length; i++) {
      for (let j = i + 1; j < this.racers.length; j++) {
        const a = this.racers[i];
        const b = this.racers[j];
        const dd = a.distance - b.distance;
        const dl = a.lateral - b.lateral;
        if (Math.abs(dd) < 1.9 && Math.abs(dl) < 1.05) {
          const pushSign = dl >= 0 ? 1 : -1;
          const overlap = (1.05 - Math.abs(dl)) * 0.5;
          a.lateral += pushSign * overlap;
          b.lateral -= pushSign * overlap;
          a.lateralVel += pushSign * 1.4;
          b.lateralVel -= pushSign * 1.4;
          if (a.profile.isPlayer || b.profile.isPlayer) {
            this.shakeIntensity = Math.max(this.shakeIntensity, 0.14);
            this.audio.playImpact(0.45);
          }
        }
      }
    }

    // Update continuous player audio
    this.audio.updateContinuous(
      dt,
      THREE.MathUtils.clamp(player.speed / 22, 0, 1.3),
      accelHeld || player.isSprinting,
      player.isSprinting,
      player.isDrafting,
      true,
    );
  }

  private stepPlayerPhysics(
    r: RacerEntity,
    dt: number,
    accelHeld: boolean,
    brakeHeld: boolean,
    leftHeld: boolean,
    rightHeld: boolean,
    sprintHeld: boolean,
    halfW: number,
  ): void {
    // Stamina & sprint
    const wantsSprint = sprintHeld && r.stamina > 6 && !brakeHeld && r.speed > 4;
    r.isSprinting = wantsSprint;
    if (r.isSprinting) {
      r.stamina = Math.max(0, r.stamina - 24 * dt);
    } else {
      const regen = r.isDrafting ? 18 : accelHeld ? 8.5 : 13.5;
      r.stamina = Math.min(100, r.stamina + regen * dt);
    }

    if (r.boostTimer > 0) {
      r.boostTimer = Math.max(0, r.boostTimer - dt);
    }

    // Compute target acceleration & drag (incorporating slope gravity & slipstream)
    const slopeGravity = -r.slope * 22.0; // uphill slows down, downhill accelerates!
    const dragFactor = r.isDrafting ? 0.68 : 1.0;
    const baseTopSpeed = r.isSprinting ? 21.8 : r.isDrafting ? 18.2 : 16.4;
    const boostAdd = r.boostTimer > 0 ? 7.2 : 0;
    const topSpeed = baseTopSpeed + boostAdd;

    let accel = 0;
    if (accelHeld || r.isSprinting || r.boostTimer > 0) {
      const drive = r.isSprinting ? 14.5 : 8.6;
      accel += drive * (1 - r.speed / (topSpeed + 9));
    } else {
      // Gentle natural rolling resistance
      accel -= 2.0 + r.speed * 0.14;
    }

    if (brakeHeld) {
      accel -= 16.5;
    }

    // Quadratic aerodynamic drag
    accel -= 0.019 * r.speed * r.speed * dragFactor;
    accel += slopeGravity * 0.45;

    // Off-road gravel shoulder drag
    r.offRoad = Math.abs(r.lateral) > halfW - 0.15;
    if (r.offRoad) {
      accel -= 4.8 + r.speed * 0.25;
      if (r.speed > 7 && Math.random() < 0.28) {
        this.spawnBurst(r.worldPos, 1, 0xb89668, 2.2);
      }
    }

    r.speed = THREE.MathUtils.clamp(r.speed + accel * dt, 0, r.boostTimer > 0 ? 29 : 25);

    // Steering with crisp counter-lean
    const steerInput = (rightHeld ? 1 : 0) - (leftHeld ? 1 : 0);
    const steerResp = 6.5 + Math.min(1, r.speed / 12) * 3.5;
    const targetLatVel = steerInput * steerResp;
    r.lateralVel = THREE.MathUtils.damp(r.lateralVel, targetLatVel, 9.5, dt);
    r.lateral = THREE.MathUtils.clamp(r.lateral + r.lateralVel * dt, -halfW - 1.1, halfW + 1.1);

    const targetLean = steerInput * 0.34 * Math.min(1, r.speed / 10);
    r.leanAngle = THREE.MathUtils.damp(r.leanAngle, targetLean, 9.0, dt);
    r.steerAngle = THREE.MathUtils.damp(r.steerAngle, -steerInput * 0.26, 11.0, dt);
    r.sprintBlend = THREE.MathUtils.damp(r.sprintBlend, r.isSprinting || r.boostTimer > 0 ? 1 : 0, 7.0, dt);

    // Emit faint wind sparks on sprint or boost
    if ((r.isSprinting || r.boostTimer > 0) && Math.random() < 0.32) {
      _tmpVecA.copy(r.worldPos).addScaledVector(_tmpUp, 0.7).addScaledVector(r.worldTan, -0.8);
      this.spawnBurst(_tmpVecA, 1, r.boostTimer > 0 ? 0xfbbf24 : 0xe2e8f0, 2.6);
    }
  }

  private stepAiPhysics(
    r: RacerEntity,
    player: RacerEntity,
    dt: number,
    halfW: number,
  ): void {
    // Dynamic racing lane weaving
    r.aiLaneTimer -= dt;
    if (r.aiLaneTimer <= 0) {
      r.aiLaneTimer = 2.0 + Math.random() * 2.8;
      r.aiTargetLane = (Math.random() - 0.5) * (halfW * 1.28);
    }

    // Occasional AI sprint surges
    r.aiSprintCooldown -= dt;
    if (r.aiSprintCooldown <= 0 && r.stamina > 65) {
      r.aiSprintTimer = 2.0 + Math.random() * 1.4;
      r.aiSprintCooldown = 10 + Math.random() * 7;
    }
    if (r.aiSprintTimer > 0) {
      r.aiSprintTimer -= dt;
      r.isSprinting = true;
      r.stamina = Math.max(0, r.stamina - 22 * dt);
    } else {
      r.isSprinting = false;
      r.stamina = Math.min(100, r.stamina + 11 * dt);
    }

    // Mild peloton rubber-banding so races stay exciting
    const distDiff = r.distance - player.distance;
    const rubberBand = THREE.MathUtils.clamp(-distDiff * 0.018, -1.65, 1.55);
    const slopeFactor = -r.slope * 5.2;
    const draftBonus = r.isDrafting ? 1.15 : 0;
    const sprintBonus = r.isSprinting ? 2.4 : 0;
    const boostBonus = r.boostTimer > 0 ? 5.5 : 0;
    if (r.boostTimer > 0) r.boostTimer = Math.max(0, r.boostTimer - dt);

    const targetSpeed = Math.max(
      7.5,
      r.aiBaseSpeed + rubberBand + slopeFactor + draftBonus + sprintBonus + boostBonus,
    );
    r.speed = THREE.MathUtils.damp(r.speed, targetSpeed, 2.2, dt);

    const latDiff = r.aiTargetLane - r.lateral;
    const latStep = THREE.MathUtils.clamp(latDiff * 1.8, -3.8, 3.8);
    r.lateralVel = THREE.MathUtils.damp(r.lateralVel, latStep, 5.5, dt);
    r.lateral = THREE.MathUtils.clamp(r.lateral + r.lateralVel * dt, -halfW + 1.0, halfW - 1.0);

    r.leanAngle = THREE.MathUtils.damp(r.leanAngle, THREE.MathUtils.clamp(r.lateralVel * 0.075, -0.28, 0.28), 7, dt);
    r.steerAngle = THREE.MathUtils.damp(r.steerAngle, -r.lateralVel * 0.04, 8, dt);
    r.sprintBlend = THREE.MathUtils.damp(r.sprintBlend, r.isSprinting ? 1 : 0, 6, dt);
  }

  private handleTrackInteractions(r: RacerEntity, halfW: number): void {
    if (!this.world) return;
    const tNow = ((r.distance / this.trackData.length) % 1 + 1) % 1;

    // Boost pads
    for (const b of this.world.boosts) {
      const dtLoop = Math.min(Math.abs(tNow - b.t), 1 - Math.abs(tNow - b.t));
      const dMeters = dtLoop * this.trackData.length;
      const laneDist = Math.abs(r.lateral - b.lane * halfW);
      if (dMeters < b.length * 0.55 && laneDist < b.width * 0.65 && r.boostTimer < 0.7) {
        r.boostTimer = 1.6;
        r.speed = Math.min(28, r.speed + 6.5);
        if (r.profile.isPlayer && this.boostCooldown <= 0) {
          this.boostCooldown = 0.8;
          this.audio.playBoost();
          this.shakeIntensity = Math.max(this.shakeIntensity, 0.16);
          this.spawnBurst(r.worldPos, 14, 0xfbbf24, 6.2);
          this.showBanner('Kecepatan Ekstra!', 0.9);
        }
      }
    }

    // Stamina bidon pickups
    for (const p of this.world.pickups) {
      if (p.collectedCooldown > 0) continue;
      const dx = r.worldPos.x - p.basePos.x;
      const dz = r.worldPos.z - p.basePos.z;
      if (dx * dx + dz * dz < 2.6 * 2.6) {
        p.collectedCooldown = 6.5;
        p.mesh.visible = false;
        r.stamina = Math.min(100, r.stamina + 42);
        if (r.profile.isPlayer) {
          this.audio.playPickup();
          this.spawnBurst(p.basePos, 12, 0x38bdf8, 5.2);
          this.showBanner('Stamina +42%', 0.85);
        }
      }
    }

    // Hazard cones (player-impacting with hitstop & shake!)
    for (const c of this.world.cones) {
      if (c.hitCooldown > 0) continue;
      const dx = r.worldPos.x - c.worldPos.x;
      const dz = r.worldPos.z - c.worldPos.z;
      if (dx * dx + dz * dz < 1.35 * 1.35) {
        c.hitCooldown = 3.5;
        r.speed *= 0.68;
        if (r.profile.isPlayer) {
          this.hitstopTimer = 0.045;
          this.shakeIntensity = Math.max(this.shakeIntensity, 0.34);
          this.audio.playImpact(1.0);
          this.spawnBurst(c.worldPos, 12, 0xf97316, 5.5);
        }
      }
    }

    // Gravel patches
    for (const g of this.world.gravel) {
      const dx = r.worldPos.x - g.worldPos.x;
      const dz = r.worldPos.z - g.worldPos.z;
      if (dx * dx + dz * dz < g.radius * g.radius) {
        r.speed = Math.max(5, r.speed - 9.5 * 0.016);
        r.offRoad = true;
        if (r.profile.isPlayer && Math.random() < 0.25) {
          this.shakeIntensity = Math.max(this.shakeIntensity, 0.06);
          this.spawnBurst(r.worldPos, 1, 0xc2a273, 2.5);
        }
      }
    }
  }

  private stepPostFinish(dt: number): void {
    for (const r of this.racers) {
      r.speed = THREE.MathUtils.damp(r.speed, 4.5, 1.4, dt);
      r.distance += r.speed * dt;
      r.wheelAngle += (r.speed * dt) / 0.36;
      r.leanAngle = THREE.MathUtils.damp(r.leanAngle, 0, 5, dt);
      r.sprintBlend = THREE.MathUtils.damp(r.sprintBlend, 0, 5, dt);
      this.placeRacerTransform(r);
    }
  }

  private handlePlayerFinish(player: RacerEntity): void {
    // Estimate final times for any AI who hasn't finished yet
    const totalTarget = this.trackData.length * this.trackData.def.laps;
    this.racers.forEach((r) => {
      if (!r.finished) {
        const remaining = Math.max(0, totalTarget - r.distance);
        const estSpeed = Math.max(10, r.speed);
        r.finishTimeMs = this.raceTimeMs + (remaining / estSpeed) * 1000;
      }
    });

    const standings = this.computeStandings();
    const myRank = standings.find((s) => s.isPlayer)?.position ?? 1;
    const saved = saveRaceRecord(this.trackId, player.finishTimeMs!, player.bestLapMs, myRank);
    this.isNewRecord = saved.isNewRecord;

    this.phase = 'finished';
    this.audio.playFinish(myRank === 1);
    this.spawnBurst(player.worldPos, 28, 0xfbbf24, 7.5);
    this.emitSnapshot();
  }

  private placeRacerTransform(r: RacerEntity): void {
    const t = ((r.distance / this.trackData.length) % 1 + 1) % 1;
    const { slope } = this.trackData.sampleAt(t, r.worldPos, r.worldTan, r.worldRight, r.worldUp);
    r.slope = slope;
    r.worldPos.addScaledVector(r.worldRight, r.lateral);

    r.rig.root.position.copy(r.worldPos);
    // Construct orthonormal basis where local -Z is forward (worldTan), +X is worldRight, +Y is worldUp
    _tmpBasis.makeBasis(r.worldRight, r.worldUp, _tmpVecA.copy(r.worldTan).negate());
    _tmpQuat.setFromRotationMatrix(_tmpBasis);
    r.rig.root.quaternion.copy(_tmpQuat);

    r.rig.updateAnimation(
      r.wheelAngle,
      r.crankAngle,
      r.leanAngle,
      r.steerAngle,
      r.sprintBlend,
      THREE.MathUtils.clamp(r.speed / 18, 0, 1),
    );
  }

  private updateParticles(dt: number): void {
    let anyActive = false;
    for (let i = 0; i < PARTICLE_COUNT; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      anyActive = true;
      p.age += dt;
      if (p.age >= p.maxAge) {
        p.active = false;
        _particleDummy.scale.set(0, 0, 0);
        _particleDummy.updateMatrix();
        this.particleMesh.setMatrixAt(i, _particleDummy.matrix);
        continue;
      }
      p.vel.y -= 9.8 * dt;
      p.pos.addScaledVector(p.vel, dt);
      const lifeRatio = 1 - p.age / p.maxAge;
      _particleDummy.position.copy(p.pos);
      _particleDummy.scale.setScalar(p.scale * lifeRatio);
      _particleDummy.rotation.set(p.age * 6, p.age * 4, 0);
      _particleDummy.updateMatrix();
      this.particleMesh.setMatrixAt(i, _particleDummy.matrix);
    }
    if (anyActive) {
      this.particleMesh.instanceMatrix.needsUpdate = true;
    }
  }

  private snapCameraToInitial(): void {
    const player = this.racers[0];
    if (!player) return;
    this.titleOrbitAngle = 0.55;
    this.camPos.set(player.worldPos.x + 8, player.worldPos.y + 4.2, player.worldPos.z + 9);
    this.camLook.copy(player.worldPos).addScaledVector(_tmpUp, 1.3);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
  }

  private snapCameraToChase(): void {
    const player = this.racers[0];
    if (!player) return;
    this.camPos.copy(player.worldPos).addScaledVector(player.worldTan, -7.2).addScaledVector(_tmpUp, 3.2);
    this.camLook.copy(player.worldPos).addScaledVector(player.worldTan, 10).addScaledVector(_tmpUp, 1.2);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
  }

  private updateTitleCamera(dt: number): void {
    const p = this.racers[0];
    if (!p) return;
    const radius = 9.5;
    const cx = p.worldPos.x + Math.sin(this.titleOrbitAngle) * radius;
    const cz = p.worldPos.z + Math.cos(this.titleOrbitAngle) * radius;
    const cy = p.worldPos.y + 3.6 + Math.sin(this.titleOrbitAngle * 1.6) * 0.6;
    _camTargetPos.set(cx, cy, cz);
    _camTargetLook.copy(p.worldPos).addScaledVector(p.worldTan, 2.0).addScaledVector(_tmpUp, 1.25);

    this.camPos.x = THREE.MathUtils.damp(this.camPos.x, _camTargetPos.x, 4.0, dt);
    this.camPos.y = THREE.MathUtils.damp(this.camPos.y, _camTargetPos.y, 4.0, dt);
    this.camPos.z = THREE.MathUtils.damp(this.camPos.z, _camTargetPos.z, 4.0, dt);
    this.camLook.x = THREE.MathUtils.damp(this.camLook.x, _camTargetLook.x, 5.0, dt);
    this.camLook.y = THREE.MathUtils.damp(this.camLook.y, _camTargetLook.y, 5.0, dt);
    this.camLook.z = THREE.MathUtils.damp(this.camLook.z, _camTargetLook.z, 5.0, dt);

    this.currentFov = THREE.MathUtils.damp(this.currentFov, 50, 4.0, dt);
    this.camera.fov = this.currentFov;
    this.camera.updateProjectionMatrix();
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);

    this.updateSunFollow(p.worldPos);
  }

  private updateCamera(dt: number): void {
    const p = this.racers[0];
    if (!p) return;

    let backDist = 6.8;
    let height = 2.95;
    let lookAhead = 11;
    let baseFov = 58;
    if (this.cameraMode === 'close') {
      backDist = 4.6;
      height = 2.2;
      lookAhead = 14;
      baseFov = 62;
    } else if (this.cameraMode === 'low') {
      backDist = 5.4;
      height = 1.45;
      lookAhead = 13;
      baseFov = 66;
    }

    _camTargetPos
      .copy(p.worldPos)
      .addScaledVector(p.worldTan, -backDist)
      .addScaledVector(_tmpUp, height)
      .addScaledVector(p.worldRight, p.leanAngle * -0.9);

    _camTargetLook
      .copy(p.worldPos)
      .addScaledVector(p.worldTan, lookAhead)
      .addScaledVector(_tmpUp, 1.35);

    this.camPos.x = THREE.MathUtils.damp(this.camPos.x, _camTargetPos.x, 7.5, dt);
    this.camPos.y = THREE.MathUtils.damp(this.camPos.y, _camTargetPos.y, 6.5, dt);
    this.camPos.z = THREE.MathUtils.damp(this.camPos.z, _camTargetPos.z, 7.5, dt);

    this.camLook.x = THREE.MathUtils.damp(this.camLook.x, _camTargetLook.x, 10.5, dt);
    this.camLook.y = THREE.MathUtils.damp(this.camLook.y, _camTargetLook.y, 10.5, dt);
    this.camLook.z = THREE.MathUtils.damp(this.camLook.z, _camTargetLook.z, 10.5, dt);

    // Decaying camera shake on impacts/boosts
    _tmpVecB.set(0, 0, 0);
    if (this.shakeIntensity > 0.004) {
      _tmpVecB.set(
        (Math.random() - 0.5) * this.shakeIntensity,
        (Math.random() - 0.5) * this.shakeIntensity,
        0,
      );
      this.shakeIntensity = THREE.MathUtils.damp(this.shakeIntensity, 0, 9.5, dt);
    } else {
      this.shakeIntensity = 0;
    }

    // Dynamic FOV widening with speed / sprint / boost
    const targetFov =
      baseFov +
      THREE.MathUtils.clamp((p.speed - 8) * 0.55, 0, 9) +
      (p.isSprinting ? 4.5 : 0) +
      (p.boostTimer > 0 ? 6 : 0);
    this.currentFov = THREE.MathUtils.damp(this.currentFov, targetFov, 5.5, dt);
    this.camera.fov = this.currentFov;
    this.camera.updateProjectionMatrix();

    this.camera.position.copy(this.camPos).add(_tmpVecB);
    this.camera.lookAt(this.camLook);

    this.updateSunFollow(p.worldPos);
  }

  private updateSunFollow(target: THREE.Vector3): void {
    const [sx, sy, sz] = this.trackData.def.palette.sunDir;
    _tmpVecC.set(sx, sy, sz).normalize();
    this.sunLight.position.copy(target).addScaledVector(_tmpVecC, 58);
    this.sunLight.target.position.copy(target);
  }

  private computeStandings(): RacerStanding[] {
    const trackLen = this.trackData.length;
    const sorted = [...this.racers].sort((a, b) => {
      if (a.finished && b.finished) {
        return (a.finishTimeMs ?? 0) - (b.finishTimeMs ?? 0);
      }
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.distance - a.distance;
    });

    const leaderDist = sorted[0]?.distance ?? 0;
    const leaderTime = sorted[0]?.finishTimeMs ?? 0;

    return sorted.map((r, idx) => {
      const gapMs =
        r.finished && sorted[0].finished
          ? Math.max(0, (r.finishTimeMs ?? 0) - leaderTime)
          : Math.max(0, ((leaderDist - r.distance) / Math.max(12, r.speed)) * 1000);
      return {
        id: r.profile.id,
        name: r.profile.name,
        jerseyColor: r.profile.jerseyColor,
        isPlayer: r.profile.isPlayer,
        position: idx + 1,
        lap: Math.min(this.trackData.def.laps, r.lap),
        finished: r.finished,
        finishTimeMs: r.finishTimeMs,
        gapMs: idx === 0 ? 0 : Math.round(gapMs),
        progress: Math.max(0, r.distance / trackLen),
      };
    });
  }

  private emitSnapshot(): void {
    const player = this.racers[0];
    if (!player) return;
    const standings = this.computeStandings();
    const myStanding = standings.find((s) => s.isPlayer);
    const totalMeters = this.trackData.length * this.trackData.def.laps;

    const minimapDots: MinimapDot[] = this.racers.map((r) => {
      const p = this.trackData.projectMinimap(r.worldPos.x, r.worldPos.z);
      return {
        x: p.x,
        y: p.y,
        color: r.profile.jerseyColor,
        isPlayer: r.profile.isPlayer,
      };
    });

    this.onSnapshot({
      phase: this.phase,
      trackId: this.trackId,
      trackName: this.trackData.def.name,
      cameraMode: this.cameraMode,
      muted: this.audio.isMuted(),
      position: myStanding?.position ?? 1,
      totalRacers: this.racers.length,
      lap: Math.min(this.trackData.def.laps, player.lap),
      totalLaps: this.trackData.def.laps,
      speedKmh: Math.round(player.speed * 3.6),
      stamina: Math.round(player.stamina),
      isSprinting: player.isSprinting,
      isDrafting: player.isDrafting,
      boostTimer: player.boostTimer,
      slopePercent: Math.round(player.slope * 100),
      raceTimeMs: this.raceTimeMs,
      currentLapMs: Math.max(0, this.raceTimeMs - player.lapStartMs),
      bestLapMs: player.bestLapMs,
      countdownValue: Math.max(0, Math.ceil(this.countdownTimer)),
      bannerText: this.bannerText,
      minimapPath: this.trackData.minimapPath,
      minimapDots,
      standings,
      isNewRecord: this.isNewRecord,
      record: getBestRecord(this.trackId),
      progressPercent: THREE.MathUtils.clamp((player.distance / totalMeters) * 100, 0, 100),
      offRoad: player.offRoad,
    });
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    window.removeEventListener('resize', this.resizeHandler);
    window.removeEventListener('keydown', this.keyDownHandler);
    window.removeEventListener('keyup', this.keyUpHandler);
    window.removeEventListener('blur', this.blurHandler);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.ctxLostHandler);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.ctxRestoredHandler);

    if (this.world) this.world.dispose();
    for (const r of this.racers) r.rig.dispose();
    if (this.textures) this.textures.dispose();
    this.particleMesh.geometry.dispose();
    (this.particleMesh.material as THREE.Material).dispose();
    this.envRenderTarget.dispose();
    this.pmremGenerator.dispose();
    this.audio.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
