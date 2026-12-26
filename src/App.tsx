import { useEffect, useMemo, useRef, useState } from 'react';
import { CyclingGameEngine } from './game/engine';
import { getTrackSummaries } from './game/tracks';
import { HudSnapshot, TouchInputState, TrackId } from './game/types';
import { TitleOverlay } from './components/TitleOverlay';
import { GameHud } from './components/GameHud';
import { PauseModal } from './components/PauseModal';
import { FinishModal } from './components/FinishModal';

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<CyclingGameEngine | null>(null);
  const [snap, setSnap] = useState<HudSnapshot | null>(null);

  const trackSummaries = useMemo(() => getTrackSummaries(), []);

  useEffect(() => {
    const el = canvasMountRef.current;
    if (!el) return;
    const engine = new CyclingGameEngine(el, (nextSnap) => {
      setSnap(nextSnap);
    });
    engineRef.current = engine;
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const handleSelectTrack = (id: TrackId) => {
    engineRef.current?.selectTrack(id);
  };
  const handleStart = () => {
    engineRef.current?.startRace();
  };
  const handlePause = () => {
    engineRef.current?.pauseRace();
  };
  const handleResume = () => {
    engineRef.current?.resumeRace();
  };
  const handleHome = () => {
    engineRef.current?.returnToTitle();
  };
  const handleToggleMute = () => {
    engineRef.current?.toggleMute();
  };
  const handleCycleCamera = () => {
    engineRef.current?.cycleCamera();
  };
  const handleTouchInput = (partial: Partial<TouchInputState>) => {
    engineRef.current?.setTouchInput(partial);
  };

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-slate-950">
      {/* Isolated WebGL canvas mount so React re-renders never affect the 3D scene */}
      <div ref={canvasMountRef} className="absolute inset-0 h-full w-full" />

      {snap && snap.phase === 'title' && (
        <TitleOverlay
          tracks={trackSummaries}
          selectedTrack={snap.trackId}
          bestRecord={snap.record}
          onSelectTrack={handleSelectTrack}
          onStart={handleStart}
        />
      )}

      {snap && (snap.phase === 'countdown' || snap.phase === 'racing') && (
        <GameHud
          snap={snap}
          onPause={handlePause}
          onToggleMute={handleToggleMute}
          onCycleCamera={handleCycleCamera}
          onTouchInput={handleTouchInput}
        />
      )}

      {snap && snap.phase === 'paused' && (
        <PauseModal
          trackName={snap.trackName}
          onResume={handleResume}
          onRestart={handleStart}
          onHome={handleHome}
        />
      )}

      {snap && snap.phase === 'finished' && (
        <FinishModal snap={snap} onRestart={handleStart} onHome={handleHome} />
      )}
    </div>
  );
}
