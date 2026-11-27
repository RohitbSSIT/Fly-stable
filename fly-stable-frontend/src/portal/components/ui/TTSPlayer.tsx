import React, { useState } from 'react';
import { 
  Play, 
  Pause, 
  Square, 
  SkipForward, 
  SkipBack, 
  Settings, 
  ChevronDown, 
  Volume2, 
  Clock, 
  Eye, 
  EyeOff, 
  RefreshCcw 
} from 'lucide-react';
import { useTTS } from '../../hooks/useTTS';

interface TTSPlayerProps {
  tts: ReturnType<typeof useTTS>;
  totalSections: number;
}

export default function TTSPlayer({ tts, totalSections }: TTSPlayerProps) {
  const {
    isPaused,
    playbackState, // Hardened FSM State
    currentIdx,
    playbackSpeed,
    selectedVoice,
    voices,
    autoFollowEnabled,
    setAutoFollowEnabled,
    autoHighlightEnabled,
    setAutoHighlightEnabled,
    estimatedMinutes,
    hasActiveSession,
    play,
    pause,
    resume,
    stop,
    next,
    prev,
    setSpeed,
    setVoice,
    loadResumePosition
  } = tts;

  const [isCollapsed, setIsCollapsed] = useState(false);
  const [showSettings, setShowSettings] = useState(false);

  // Check if SpeechSynthesis is supported
  const isSupported = typeof window !== 'undefined' && 'speechSynthesis' in window;

  // Keyboard shortcut listener: Spacebar toggles playback, Arrow keys skip, Escape stops
  React.useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Helper to check if user is typing inside an input/textarea/select/contenteditable
      const active = document.activeElement;
      const isInput = active && (
        active.tagName === 'INPUT' ||
        active.tagName === 'TEXTAREA' ||
        active.tagName === 'SELECT' ||
        active.getAttribute('contenteditable') === 'true'
      );

      if (isInput) return;

      switch (e.code) {
        case 'Space':
          e.preventDefault();
          if (playbackState === 'playing') {
            pause();
          } else if (playbackState === 'paused') {
            resume();
          } else {
            play(currentIdx);
          }
          break;
        case 'ArrowRight':
          e.preventDefault();
          next();
          break;
        case 'ArrowLeft':
          e.preventDefault();
          prev();
          break;
        case 'Escape':
          e.preventDefault();
          stop();
          break;
        default:
          break;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [playbackState, currentIdx, play, pause, resume, stop, next, prev]);

  if (!isSupported) {
    return (
      <div className="fixed bottom-6 right-6 z-50 max-w-sm bg-red-50 border border-red-200 rounded-2xl p-4 shadow-xl flex items-start gap-3">
        <div className="w-8 h-8 rounded-full bg-red-100 flex items-center justify-center shrink-0">
          <Volume2 className="w-4 h-4 text-red-600" />
        </div>
        <div>
          <h4 className="text-xs font-bold text-red-900 uppercase tracking-wider">Narration Offline</h4>
          <p className="text-[11px] text-red-600 font-medium mt-0.5">Text-to-Speech is not supported on this device/browser.</p>
        </div>
      </div>
    );
  }

  // English filter for voice list
  const englishVoices = voices.filter(v => v.lang.startsWith('en'));

  if (isCollapsed) {
    return (
      <button
        onClick={(e) => { e.currentTarget.blur(); setIsCollapsed(false); }}
        aria-label="Expand Narration Console"
        className="fixed bottom-6 right-6 z-40 w-14 h-14 rounded-full bg-slate-900 border border-slate-800 text-white shadow-2xl flex items-center justify-center hover:bg-fly-blue hover:border-fly-blue hover:scale-105 active:scale-95 transition-all group"
      >
        <Volume2 className="w-6 h-6 text-white group-hover:animate-bounce shrink-0" />
        {playbackState === 'playing' && (
          <span className="absolute top-0 right-0 w-3.5 h-3.5 bg-sky-400 border-2 border-slate-900 rounded-full animate-ping" />
        )}
      </button>
    );
  }

  return (
    <div 
      className="fixed bottom-6 right-6 z-40 w-full max-w-sm bg-slate-950/95 backdrop-blur-md border border-slate-800/80 rounded-[2rem] shadow-2xl overflow-hidden transition-all duration-300"
      role="region"
      aria-label="Chapter Audio Player"
    >
      {/* 🚀 Header & Metadata */}
      <div className="px-5 py-4 border-b border-slate-800/60 flex items-center justify-between bg-slate-900/30">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-fly-blue/10 border border-fly-blue/20 flex items-center justify-center shrink-0">
            <Volume2 className="w-4 h-4 text-[#00F3FF] drop-shadow-[0_0_8px_rgba(0,243,255,0.4)]" />
          </div>
          <div>
            <h4 className="text-[10px] font-black text-slate-400 uppercase tracking-widest leading-none">Learning Narration</h4>
            <div className="flex items-center gap-1.5 mt-1 text-slate-300 leading-none">
              <Clock className="w-3 h-3 text-[#00F3FF] shrink-0" />
              <span className="text-[10px] font-bold">
                {estimatedMinutes} min listen
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            onClick={(e) => { e.currentTarget.blur(); setShowSettings(!showSettings); }}
            aria-label="Narration Settings"
            className={`p-2 rounded-xl border transition-all ${
              showSettings 
                ? 'bg-slate-800 border-slate-700 text-[#00F3FF]' 
                : 'bg-transparent border-transparent text-slate-400 hover:bg-slate-900/60 hover:text-white'
            }`}
          >
            <Settings className="w-4 h-4" />
          </button>
          <button
            onClick={(e) => { e.currentTarget.blur(); setIsCollapsed(true); }}
            aria-label="Collapse Player"
            className="p-2 rounded-xl text-slate-400 hover:bg-slate-900/60 hover:text-white border border-transparent transition-all"
          >
            <ChevronDown className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* ⚠️ Error Recovery Banner */}
      {playbackState === 'error' && (
        <div className="bg-red-500/10 border-b border-red-500/20 px-5 py-2 flex items-center justify-between gap-4">
          <span className="text-[9px] font-black text-red-400 uppercase tracking-wider">Narration Error Detected</span>
          <button 
            onClick={(e) => { e.currentTarget.blur(); stop(); }}
            className="text-[9px] font-black text-red-300 hover:text-red-200 uppercase tracking-wider underline cursor-pointer"
          >
            Reset
          </button>
        </div>
      )}

      {/* 🛡️ Auto-Follow Manual Override Toast */}
      {!autoFollowEnabled && (
        <div className="bg-amber-500/10 border-b border-amber-500/20 px-5 py-2 flex items-center justify-between gap-4">
          <span className="text-[9px] font-black text-amber-400 uppercase tracking-wider">Auto-follow paused</span>
          <button 
            onClick={(e) => { e.currentTarget.blur(); setAutoFollowEnabled(true); }}
            className="text-[9px] font-black text-amber-300 hover:text-amber-200 uppercase tracking-wider underline cursor-pointer"
          >
            Resume
          </button>
        </div>
      )}

      {/* 🚀 Active Status & Recovery Actions */}
      {hasActiveSession && playbackState === 'idle' && (
        <div className="bg-fly-blue/10 border-b border-fly-blue/20 px-5 py-3 flex items-center justify-between gap-4">
          <div>
            <div className="text-[9px] font-black text-sky-400 uppercase tracking-widest">Interrupted Study Detected</div>
            <div className="text-[9px] text-slate-400 font-bold mt-0.5">Resume from last position?</div>
          </div>
          <button
            onClick={(e) => { e.currentTarget.blur(); loadResumePosition(); }}
            className="px-3 py-1.5 bg-fly-blue text-white rounded-lg text-[9px] font-black uppercase tracking-wider hover:bg-sky-500 active:scale-95 transition-all flex items-center gap-1 cursor-pointer"
          >
            <RefreshCcw className="w-2.5 h-2.5 animate-[spin_4s_linear_infinite]" /> Resume
          </button>
        </div>
      )}

      <div className="p-5 flex flex-col gap-5">
        {/* 🚀 Progress Indicator */}
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between text-[9px] font-black uppercase tracking-widest text-slate-400">
            <span>
              {playbackState === 'playing' || playbackState === 'paused'
                ? `Section ${currentIdx + 1} of ${totalSections}` 
                : playbackState === 'loading'
                ? 'Preparing Speech Audio...'
                : 'Narration Ready'}
            </span>
            <span>
              {totalSections > 0 ? Math.round(((currentIdx) / totalSections) * 100) : 0}% Read
            </span>
          </div>
          <div className="w-full bg-slate-900 border border-slate-800 h-1.5 rounded-full overflow-hidden">
            <div 
              className="bg-gradient-to-r from-sky-500 to-[#00F3FF] h-full rounded-full transition-all duration-300 shadow-[0_0_8px_rgba(0,243,255,0.6)]" 
              style={{ width: `${totalSections > 0 ? ((currentIdx) / totalSections) * 100 : 0}%` }}
            />
          </div>
        </div>

        {/* 🚀 Settings Panel (Drawer Slide-Down) */}
        {showSettings && (
          <div className="bg-slate-900/60 border border-slate-800/80 rounded-2xl p-4 flex flex-col gap-4">
            {/* Speed Control */}
            <div className="flex items-center justify-between gap-4">
              <label htmlFor="speed-select" className="text-[10px] font-black text-slate-400 uppercase tracking-widest">
                Speed Rate
              </label>
              <select
                id="speed-select"
                value={playbackSpeed}
                onChange={(e) => setSpeed(parseFloat(e.target.value))}
                className="bg-slate-950 border border-slate-800 text-white rounded-lg px-2 py-1 text-[10px] font-bold focus:border-[#00F3FF] outline-none"
              >
                <option value="0.5">0.5x (Very Slow)</option>
                <option value="0.75">0.75x (Slow)</option>
                <option value="1">1.0x (Normal)</option>
                <option value="1.25">1.25x</option>
                <option value="1.5">1.5x (Fast)</option>
                <option value="2">2.0x (Double)</option>
              </select>
            </div>

            {/* Voice Control */}
            <div className="flex items-center justify-between gap-4">
              <label htmlFor="voice-select" className="text-[10px] font-black text-slate-400 uppercase tracking-widest shrink-0">
                Voice Accent
              </label>
              <select
                id="voice-select"
                value={selectedVoice?.name || ''}
                onChange={(e) => {
                  const matched = voices.find(v => v.name === e.target.value);
                  if (matched) setVoice(matched);
                }}
                className="bg-slate-950 border border-slate-800 text-white rounded-lg px-2 py-1 text-[10px] font-bold focus:border-[#00F3FF] outline-none truncate max-w-[180px]"
              >
                {englishVoices.map(v => (
                  <option key={v.name} value={v.name}>
                    {v.name.replace('Microsoft', 'MS').replace('Google', 'GG').replace('Natural', 'Nat')}
                  </option>
                ))}
                {englishVoices.length === 0 && voices.map(v => (
                  <option key={v.name} value={v.name}>
                    {v.name} ({v.lang})
                  </option>
                ))}
              </select>
            </div>

            {/* Highlight Toggle */}
            <div className="flex items-center justify-between gap-4 border-t border-slate-800/60 pt-3">
              <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">
                Visual Highlight Tracker
              </span>
              <button
                onClick={(e) => { e.currentTarget.blur(); setAutoHighlightEnabled(!autoHighlightEnabled); }}
                aria-label={autoHighlightEnabled ? "Disable Text Highlighting" : "Enable Text Highlighting"}
                className={`p-1.5 rounded-lg border transition-all ${
                  autoHighlightEnabled
                    ? 'bg-fly-blue/10 border-fly-blue/30 text-sky-400'
                    : 'bg-slate-950 border-slate-800 text-slate-500'
                }`}
              >
                {autoHighlightEnabled ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
              </button>
            </div>
          </div>
        )}

        {/* 🚀 Main Audio Control Buttons */}
        <div className="flex items-center justify-center gap-3.5">
          {/* Previous Button */}
          <button
            onClick={(e) => { e.currentTarget.blur(); prev(); }}
            disabled={currentIdx === 0}
            aria-label="Previous Paragraph"
            className="w-10 h-10 rounded-full bg-slate-900 border border-slate-800 text-slate-400 hover:bg-slate-800 hover:text-white active:scale-90 disabled:opacity-40 disabled:pointer-events-none transition-all flex items-center justify-center shrink-0"
          >
            <SkipBack className="w-4 h-4 fill-current" />
          </button>

          {/* Primary Play/Pause Button mapped to FSM States */}
          {playbackState === 'loading' ? (
            <button
              disabled
              aria-label="Loading Narration"
              className="w-14 h-14 rounded-full bg-slate-900 border border-[#00F3FF] text-[#00F3FF] flex items-center justify-center shrink-0 cursor-not-allowed"
            >
              <RefreshCcw className="w-6 h-6 animate-spin stroke-[2]" />
            </button>
          ) : playbackState === 'playing' ? (
            <button
              onClick={(e) => { e.currentTarget.blur(); pause(); }}
              aria-label="Pause Narration"
              className="w-14 h-14 rounded-full bg-[#00F3FF] text-slate-950 shadow-[0_0_15px_rgba(0,243,255,0.4)] hover:bg-[#33f5ff] active:scale-95 transition-all flex items-center justify-center shrink-0 cursor-pointer"
            >
              <Pause className="w-6 h-6 stroke-[3] fill-current" />
            </button>
          ) : (
            <button
              onClick={(e) => { e.currentTarget.blur(); if (isPaused) { resume(); } else { play(currentIdx); } }}
              aria-label="Play Narration"
              className="w-14 h-14 rounded-full bg-[#00F3FF] text-slate-950 shadow-[0_0_15px_rgba(0,243,255,0.4)] hover:bg-[#33f5ff] active:scale-95 transition-all flex items-center justify-center shrink-0 cursor-pointer"
            >
              <Play className="w-6 h-6 stroke-[3] fill-current translate-x-0.5" />
            </button>
          )}

          {/* Stop Button */}
          <button
            onClick={(e) => { e.currentTarget.blur(); stop(); }}
            disabled={playbackState === 'idle' || playbackState === 'stopped'}
            aria-label="Stop Narration"
            className="w-10 h-10 rounded-full bg-slate-900 border border-slate-800 text-slate-400 hover:bg-slate-800 hover:text-white active:scale-90 disabled:opacity-40 disabled:pointer-events-none transition-all flex items-center justify-center shrink-0"
          >
            <Square className="w-4 h-4 fill-current" />
          </button>

          {/* Next Button */}
          <button
            onClick={(e) => { e.currentTarget.blur(); next(); }}
            disabled={currentIdx === totalSections - 1}
            aria-label="Next Paragraph"
            className="w-10 h-10 rounded-full bg-slate-900 border border-slate-800 text-slate-400 hover:bg-slate-800 hover:text-white active:scale-90 disabled:opacity-40 disabled:pointer-events-none transition-all flex items-center justify-center shrink-0"
          >
            <SkipForward className="w-4 h-4 fill-current" />
          </button>
        </div>
      </div>
      
      {/* 📢 Polite Accessibility Audio Status updates */}
      <div 
        className="sr-only" 
        role="status" 
        aria-live="polite"
      >
        {playbackState === 'playing' 
          ? `Reading paragraph ${currentIdx + 1} of ${totalSections}` 
          : playbackState === 'paused'
          ? "Narration paused" 
          : playbackState === 'loading'
          ? "Preparing audio player"
          : "Narration stopped"
        }
      </div>
    </div>
  );
}
