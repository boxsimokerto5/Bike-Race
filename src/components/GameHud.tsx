import { Camera, Pause, Volume2, VolumeX } from 'lucide-react';
import { HudSnapshot, TouchInputState } from '../game/types';
import { formatRaceTime } from '../utils/format';

interface GameHudProps {
  snap: HudSnapshot;
  onPause: () => void;
  onToggleMute: () => void;
  onCycleCamera: () => void;
  onTouchInput: (partial: Partial<TouchInputState>) => void;
}

const CAMERA_LABELS = {
  chase: 'Belakang',
  close: 'Dekat',
  low: 'Rendah',
};

export function GameHud({
  snap,
  onPause,
  onToggleMute,
  onCycleCamera,
  onTouchInput,
}: GameHudProps) {
  const staminaColor =
    snap.stamina > 50 ? '#10b981' : snap.stamina > 24 ? '#f59e0b' : '#ef4444';

  const statusTag =
    snap.boostTimer > 0
      ? { label: 'Kecepatan Ekstra', cls: 'bg-amber-500 text-slate-950' }
      : snap.isSprinting
      ? { label: 'Sprint', cls: 'bg-orange-500 text-slate-950' }
      : snap.isDrafting
      ? { label: 'Slipstream', cls: 'bg-sky-500 text-slate-950' }
      : snap.offRoad
      ? { label: 'Kerikil', cls: 'bg-stone-600 text-white' }
      : null;

  return (
    <div className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between p-3 sm:p-5">
      {/* Top Row: Left Stats + Right Minimap & Quick Buttons */}
      <div className="flex items-start justify-between gap-3">
        {/* Top-left compact telemetry cluster */}
        <div className="game-surface flex items-center gap-4 rounded-xl px-3.5 py-2 sm:px-4 sm:py-2.5 text-white">
          <div>
            <div className="text-[10px] font-medium text-slate-300 leading-none">Posisi</div>
            <div className="font-display text-2xl sm:text-3xl font-bold leading-none mt-1 tabular-nums text-amber-400">
              {snap.position}
              <span className="text-sm font-medium text-slate-300">/{snap.totalRacers}</span>
            </div>
          </div>

          <div className="h-8 w-px bg-white/15" />

          <div>
            <div className="text-[10px] font-medium text-slate-300 leading-none">Putaran</div>
            <div className="font-display text-xl sm:text-2xl font-bold leading-none mt-1 tabular-nums">
              {snap.lap}
              <span className="text-sm font-medium text-slate-300">/{snap.totalLaps}</span>
            </div>
          </div>

          <div className="hidden sm:block h-8 w-px bg-white/15" />

          <div className="hidden sm:block">
            <div className="text-[10px] font-medium text-slate-300 leading-none">Waktu</div>
            <div className="font-display text-xl font-semibold leading-none mt-1 tabular-nums">
              {formatRaceTime(snap.raceTimeMs)}
            </div>
          </div>
        </div>

        {/* Top-right: Controls + Live Track Minimap */}
        <div className="flex flex-col items-end gap-2">
          <div className="pointer-events-auto flex items-center gap-1.5">
            <button
              type="button"
              onClick={onCycleCamera}
              title={`Kamera: ${CAMERA_LABELS[snap.cameraMode]} (C)`}
              className="game-surface flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-medium text-slate-100 hover:bg-slate-800/90 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Camera className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{CAMERA_LABELS[snap.cameraMode]}</span>
            </button>
            <button
              type="button"
              onClick={onToggleMute}
              title={snap.muted ? 'Aktifkan Suara (M)' : 'Bisu (M)'}
              aria-label={snap.muted ? 'Aktifkan Suara' : 'Bisukan Suara'}
              className="game-surface flex h-8 w-8 items-center justify-center rounded-lg text-slate-100 hover:bg-slate-800/90 transition-colors cursor-pointer"
            >
              {snap.muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={onPause}
              title="Jeda (Esc)"
              aria-label="Jeda Permainan"
              className="game-surface flex h-8 w-8 items-center justify-center rounded-lg text-slate-100 hover:bg-slate-800/90 transition-colors cursor-pointer"
            >
              <Pause className="h-4 w-4" />
            </button>
          </div>

          {/* Minimal SVG Track Minimap */}
          <div className="game-surface hidden sm:flex h-24 w-24 items-center justify-center rounded-xl p-1.5">
            <svg viewBox="0 0 100 100" className="h-full w-full overflow-visible">
              <path
                d={snap.minimapPath}
                fill="none"
                stroke="rgba(255,255,255,0.28)"
                strokeWidth="6"
                strokeLinejoin="round"
              />
              {snap.minimapDots.map((dot, idx) =>
                dot.isPlayer ? null : (
                  <circle
                    key={idx}
                    cx={dot.x}
                    cy={dot.y}
                    r="4.2"
                    fill={dot.color}
                    stroke="#0b1120"
                    strokeWidth="1.2"
                  />
                ),
              )}
              {snap.minimapDots
                .filter((d) => d.isPlayer)
                .map((dot, idx) => (
                  <circle
                    key={`p-${idx}`}
                    cx={dot.x}
                    cy={dot.y}
                    r="5.6"
                    fill="#f59e0b"
                    stroke="#ffffff"
                    strokeWidth="1.8"
                  />
                ))}
            </svg>
          </div>
        </div>
      </div>

      {/* Center Ephemeral Countdown / Milestone Banner */}
      <div className="flex flex-col items-center justify-center">
        {snap.phase === 'countdown' && (
          <div className="font-display text-7xl sm:text-8xl font-bold italic text-white drop-shadow-[0_6px_18px_rgba(0,0,0,0.65)] tabular-nums">
            {snap.countdownValue > 0 ? snap.countdownValue : 'MULAI!'}
          </div>
        )}
        {snap.phase === 'racing' && snap.bannerText && (
          <div className="game-surface rounded-xl px-5 py-2 font-display text-xl sm:text-2xl font-bold italic text-amber-400">
            {snap.bannerText}
          </div>
        )}
      </div>

      {/* Bottom Row: Mobile Touch Pads + Right Speedometer & Stamina */}
      <div className="flex items-end justify-between gap-3">
        {/* Touch controls shown on touch / compact screens */}
        <div className="pointer-events-auto flex sm:hidden items-center gap-2">
          <button
            type="button"
            onPointerDown={() => onTouchInput({ left: true, pedal: true })}
            onPointerUp={() => onTouchInput({ left: false })}
            onPointerCancel={() => onTouchInput({ left: false })}
            onPointerLeave={() => onTouchInput({ left: false })}
            className="game-surface flex h-12 w-12 items-center justify-center rounded-xl font-display text-xl font-bold text-white active:bg-amber-500 active:text-slate-950"
            aria-label="Belok Kiri"
          >
            ←
          </button>
          <button
            type="button"
            onPointerDown={() => onTouchInput({ right: true, pedal: true })}
            onPointerUp={() => onTouchInput({ right: false })}
            onPointerCancel={() => onTouchInput({ right: false })}
            onPointerLeave={() => onTouchInput({ right: false })}
            className="game-surface flex h-12 w-12 items-center justify-center rounded-xl font-display text-xl font-bold text-white active:bg-amber-500 active:text-slate-950"
            aria-label="Belok Kanan"
          >
            →
          </button>
        </div>

        {/* Subtle progress bar on desktop bottom-left */}
        <div className="hidden sm:flex items-center gap-3 text-xs text-slate-100 drop-shadow-[0_1px_4px_rgba(0,0,0,0.85)]">
          <span className="font-medium">{snap.trackName}</span>
          <span aria-hidden="true">·</span>
          <span className="tabular-nums">
            {snap.slopePercent >= 2
              ? `Tanjakan +${snap.slopePercent}%`
              : snap.slopePercent <= -2
              ? `Turunan ${snap.slopePercent}%`
              : 'Jalan Datar'}
          </span>
          <span aria-hidden="true">·</span>
          <span className="tabular-nums">{Math.round(snap.progressPercent)}%</span>
        </div>

        <div className="flex items-end gap-2">
          {/* Touch Sprint / Pedal buttons on mobile */}
          <div className="pointer-events-auto flex sm:hidden items-center gap-2">
            <button
              type="button"
              onPointerDown={() => onTouchInput({ brake: true })}
              onPointerUp={() => onTouchInput({ brake: false })}
              onPointerCancel={() => onTouchInput({ brake: false })}
              onPointerLeave={() => onTouchInput({ brake: false })}
              className="game-surface flex h-12 items-center justify-center rounded-xl px-3 font-display text-xs font-bold text-white active:bg-red-500"
            >
              Rem
            </button>
            <button
              type="button"
              onPointerDown={() => onTouchInput({ pedal: true, sprint: true })}
              onPointerUp={() => onTouchInput({ sprint: false })}
              onPointerCancel={() => onTouchInput({ sprint: false })}
              onPointerLeave={() => onTouchInput({ sprint: false })}
              className="flex h-12 items-center justify-center rounded-xl bg-amber-500 px-3.5 font-display text-xs font-bold text-slate-950 active:bg-amber-400"
            >
              Sprint
            </button>
          </div>

          {/* Speedometer + Stamina Cluster */}
          <div className="game-surface flex flex-col items-end rounded-xl px-3.5 py-2 sm:px-4 sm:py-2.5 min-w-[126px] sm:min-w-[168px]">
            {statusTag && (
              <div className={`mb-1 rounded px-2 py-0.5 font-display text-[10px] font-bold ${statusTag.cls}`}>
                {statusTag.label}
              </div>
            )}
            <div className="flex items-baseline gap-1.5">
              <span className="font-display text-3xl sm:text-4xl font-bold italic leading-none tabular-nums text-white">
                {snap.speedKmh}
              </span>
              <span className="text-[11px] font-medium text-slate-300">km/jam</span>
            </div>
            <div className="mt-2 w-full">
              <div className="mb-1 flex items-center justify-between text-[10px] text-slate-300">
                <span>Stamina</span>
                <span className="tabular-nums font-medium">{snap.stamina}%</span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-white/12">
                <div
                  className="h-full rounded-full transition-transform duration-100 origin-left"
                  style={{
                    backgroundColor: staminaColor,
                    transform: `scaleX(${Math.max(0, Math.min(1, snap.stamina / 100))})`,
                  }}
                />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
