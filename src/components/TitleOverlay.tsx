import { Play } from 'lucide-react';
import { BestRecord, TrackId, TrackSummary } from '../game/types';
import { formatRaceTime } from '../utils/format';

interface TitleOverlayProps {
  tracks: TrackSummary[];
  selectedTrack: TrackId;
  bestRecord: BestRecord;
  onSelectTrack: (id: TrackId) => void;
  onStart: () => void;
}

export function TitleOverlay({
  tracks,
  selectedTrack,
  bestRecord,
  onSelectTrack,
  onStart,
}: TitleOverlayProps) {
  const active = tracks.find((t) => t.id === selectedTrack) ?? tracks[0];

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-5 sm:p-8">
      {/* Subtle top-left & bottom gradient scrims for crisp contrast over the bright 3D world */}
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-56"
        style={{
          background:
            'linear-gradient(180deg, rgba(11,17,32,0.72) 0%, rgba(11,17,32,0.28) 65%, rgba(11,17,32,0) 100%)',
        }}
      />
      <div
        className="pointer-events-none absolute inset-x-0 bottom-0 h-60"
        style={{
          background:
            'linear-gradient(0deg, rgba(11,17,32,0.86) 0%, rgba(11,17,32,0.44) 60%, rgba(11,17,32,0) 100%)',
        }}
      />

      {/* Top Brand Lockup in calm negative space */}
      <div className="relative z-10 flex items-start justify-between gap-4">
        <div>
          <svg
            viewBox="0 0 380 86"
            className="h-14 sm:h-20 w-auto drop-shadow-[0_4px_12px_rgba(0,0,0,0.45)]"
            role="img"
            aria-label="Gowes Juara"
          >
            {/* Dynamic wheel & speed crest */}
            <g transform="translate(8, 12)">
              <circle cx="30" cy="30" r="26" fill="none" stroke="#f59e0b" strokeWidth="4.5" />
              <circle cx="30" cy="30" r="19" fill="none" stroke="rgba(255,255,255,0.4)" strokeWidth="1.5" />
              <circle cx="30" cy="30" r="5" fill="#f59e0b" />
              <line x1="30" y1="5" x2="30" y2="55" stroke="rgba(255,255,255,0.75)" strokeWidth="1.6" />
              <line x1="5" y1="30" x2="55" y2="30" stroke="rgba(255,255,255,0.75)" strokeWidth="1.6" />
              <line x1="12" y1="12" x2="48" y2="48" stroke="rgba(255,255,255,0.5)" strokeWidth="1.4" />
              <line x1="48" y1="12" x2="12" y2="48" stroke="rgba(255,255,255,0.5)" strokeWidth="1.4" />
              <path d="M58 18 L74 18" stroke="#f59e0b" strokeWidth="3.5" strokeLinecap="round" />
              <path d="M62 30 L80 30" stroke="#ffffff" strokeWidth="3" strokeLinecap="round" />
              <path d="M58 42 L70 42" stroke="#f59e0b" strokeWidth="2.5" strokeLinecap="round" />
            </g>
            {/* Display title */}
            <text
              x="98"
              y="46"
              fill="#ffffff"
              fontFamily="'Chakra Petch', sans-serif"
              fontWeight="700"
              fontStyle="italic"
              fontSize="44"
              letterSpacing="1"
            >
              GOWES
            </text>
            <text
              x="100"
              y="74"
              fill="#f59e0b"
              fontFamily="'Chakra Petch', sans-serif"
              fontWeight="700"
              fontSize="24"
              letterSpacing="6"
            >
              JUARA
            </text>
          </svg>
          <p className="mt-1 pl-1 text-xs sm:text-sm text-slate-200/90 drop-shadow-[0_1px_4px_rgba(0,0,0,0.6)]">
            Balap sepeda 3D · 6 pembalap · Slipstream &amp; sprint stamina
          </p>
        </div>

        {/* Quiet best record readout when available */}
        {bestRecord.bestFinishMs !== null && (
          <div className="hidden sm:block text-right text-slate-100 drop-shadow-[0_2px_6px_rgba(0,0,0,0.55)]">
            <div className="text-[11px] font-medium text-amber-300">
              Rekor {active.name}
            </div>
            <div className="font-display text-2xl font-bold tabular-nums leading-tight">
              {formatRaceTime(bestRecord.bestFinishMs)}
            </div>
            <div className="text-[11px] text-slate-200/80 tabular-nums">
              Terbaik #{bestRecord.bestPosition ?? 1}
              {bestRecord.bestLapMs ? ` · Putaran ${formatRaceTime(bestRecord.bestLapMs)}` : ''}
            </div>
          </div>
        )}
      </div>

      {/* Bottom Dock: Track Selector + Primary CTA + Single-Line Control Hint */}
      <div className="relative z-10 flex flex-col items-center gap-3">
        <div className="pointer-events-auto flex w-full max-w-2xl flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 rounded-2xl game-surface p-2.5 sm:p-3">
          {/* Segmented track buttons */}
          <div className="grid grid-cols-3 gap-1.5 flex-1">
            {tracks.map((track) => {
              const isSelected = track.id === selectedTrack;
              return (
                <button
                  key={track.id}
                  type="button"
                  onClick={() => onSelectTrack(track.id)}
                  className={`flex flex-col items-start rounded-xl px-3 py-2 text-left transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-amber-500 text-slate-950'
                      : 'bg-white/5 text-slate-100 hover:bg-white/12'
                  }`}
                >
                  <span className="font-display text-sm font-bold leading-tight whitespace-nowrap truncate w-full">
                    {track.name}
                  </span>
                  <span
                    className={`mt-0.5 text-[11px] leading-tight whitespace-nowrap tabular-nums ${
                      isSelected ? 'text-slate-900 font-medium' : 'text-slate-300'
                    }`}
                  >
                    {track.laps} put. · {track.difficulty}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Primary Start CTA */}
          <button
            type="button"
            onClick={onStart}
            className="flex items-center justify-center gap-2 rounded-xl bg-amber-500 px-7 py-3.5 font-display text-base font-bold text-slate-950 transition-transform active:scale-95 hover:bg-amber-400 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Play className="h-4 w-4 fill-slate-950" />
            <span>Mulai Balap</span>
          </button>
        </div>

        <p className="text-center text-xs text-slate-200/90 drop-shadow-[0_1px_4px_rgba(0,0,0,0.8)]">
          W/↑ Kayuh · A/D atau ←/→ Belok · S/↓ Rem · Shift/Spasi Sprint · C Kamera · Esc Jeda
        </p>
      </div>
    </div>
  );
}
