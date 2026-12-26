import { Home, RotateCcw, Trophy } from 'lucide-react';
import { HudSnapshot } from '../game/types';
import { formatGap, formatRaceTime } from '../utils/format';

interface FinishModalProps {
  snap: HudSnapshot;
  onRestart: () => void;
  onHome: () => void;
}

export function FinishModal({ snap, onRestart, onHome }: FinishModalProps) {
  const headline =
    snap.position === 1
      ? 'Juara Pertama!'
      : snap.position <= 3
      ? `Naik Podium #${snap.position}`
      : `Finis Posisi #${snap.position}`;

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-slate-950/65 p-4">
      <div className="game-modal w-full max-w-md rounded-2xl p-5 sm:p-6 text-white">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="text-xs font-medium text-amber-400">
              {snap.trackName} · {snap.totalLaps} Putaran
            </div>
            <h2 className="mt-1 font-display text-3xl font-bold italic flex items-center gap-2">
              {snap.position === 1 && <Trophy className="h-7 w-7 text-amber-400 shrink-0" />}
              <span>{headline}</span>
            </h2>
          </div>
          {snap.isNewRecord && (
            <span className="rounded-lg bg-amber-500 px-2.5 py-1 font-display text-[11px] font-bold text-slate-950 whitespace-nowrap shrink-0">
              Rekor Baru!
            </span>
          )}
        </div>

        {/* Summary metrics row */}
        <div className="mt-4 grid grid-cols-3 gap-2 border-y border-white/12 py-3 text-center">
          <div>
            <div className="text-[11px] text-slate-400">Total Waktu</div>
            <div className="font-display text-lg font-bold tabular-nums">
              {formatRaceTime(snap.raceTimeMs)}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-400">Putaran Terbaik</div>
            <div className="font-display text-lg font-bold tabular-nums">
              {snap.bestLapMs ? formatRaceTime(snap.bestLapMs) : '—'}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-400">Rekor Lintasan</div>
            <div className="font-display text-lg font-bold tabular-nums text-amber-400">
              {snap.record.bestFinishMs ? formatRaceTime(snap.record.bestFinishMs) : '—'}
            </div>
          </div>
        </div>

        {/* Standings table */}
        <div className="mt-4 overflow-hidden rounded-xl border border-white/10">
          <table className="w-full text-left text-xs">
            <thead className="bg-white/6 text-slate-300">
              <tr>
                <th className="px-3 py-2 font-medium w-10">#</th>
                <th className="px-3 py-2 font-medium">Pembalap</th>
                <th className="px-3 py-2 font-medium text-right">Selisih</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/8">
              {snap.standings.map((r) => (
                <tr
                  key={r.id}
                  className={r.isPlayer ? 'bg-amber-500/18 text-amber-200 font-semibold' : 'text-slate-200'}
                >
                  <td className="px-3 py-2 font-display font-bold tabular-nums">{r.position}</td>
                  <td className="px-3 py-2 flex items-center gap-2">
                    <span
                      className="inline-block h-2.5 w-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: r.jerseyColor }}
                    />
                    <span className="truncate">{r.name}</span>
                  </td>
                  <td className="px-3 py-2 text-right font-display tabular-nums">
                    {r.position === 1 && r.finishTimeMs
                      ? formatRaceTime(r.finishTimeMs)
                      : formatGap(r.gapMs)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="mt-5 flex gap-2.5">
          <button
            type="button"
            onClick={onHome}
            className="flex items-center justify-center gap-2 rounded-xl bg-white/10 px-4 py-3 text-sm font-medium text-white hover:bg-white/16 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Home className="h-4 w-4" />
            <span>Lintasan</span>
          </button>
          <button
            type="button"
            onClick={onRestart}
            className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 py-3 font-display text-sm font-bold text-slate-950 hover:bg-amber-400 transition-colors cursor-pointer whitespace-nowrap"
          >
            <RotateCcw className="h-4 w-4" />
            <span>Balap Lagi</span>
          </button>
        </div>
      </div>
    </div>
  );
}
