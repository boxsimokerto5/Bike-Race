import { Home, Play, RotateCcw } from 'lucide-react';

interface PauseModalProps {
  trackName: string;
  onResume: () => void;
  onRestart: () => void;
  onHome: () => void;
}

export function PauseModal({ trackName, onResume, onRestart, onHome }: PauseModalProps) {
  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-slate-950/60 p-4">
      <div className="game-modal w-full max-w-sm rounded-2xl p-6 text-white">
        <div className="text-xs font-medium text-amber-400">{trackName}</div>
        <h2 className="mt-1 font-display text-3xl font-bold italic">Balap Dijeda</h2>
        <p className="mt-2 text-xs text-slate-300 leading-relaxed">
          Tekan Esc atau klik Lanjutkan untuk kembali mengayuh.
        </p>

        <div className="mt-6 flex flex-col gap-2.5">
          <button
            type="button"
            onClick={onResume}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 py-3 font-display text-sm font-bold text-slate-950 hover:bg-amber-400 transition-colors cursor-pointer"
          >
            <Play className="h-4 w-4 fill-slate-950" />
            <span>Lanjutkan</span>
          </button>
          <button
            type="button"
            onClick={onRestart}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-white/10 px-4 py-2.5 text-sm font-medium text-white hover:bg-white/16 transition-colors cursor-pointer"
          >
            <RotateCcw className="h-4 w-4" />
            <span>Ulangi Balap</span>
          </button>
          <button
            type="button"
            onClick={onHome}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-white/5 px-4 py-2.5 text-sm font-medium text-slate-200 hover:bg-white/12 transition-colors cursor-pointer"
          >
            <Home className="h-4 w-4" />
            <span>Ganti Lintasan</span>
          </button>
        </div>
      </div>
    </div>
  );
}
