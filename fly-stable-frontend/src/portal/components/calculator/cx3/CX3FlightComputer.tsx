import React from 'react';
import { useCX3State } from './useCX3State';
import { CX3Display } from './CX3Display';
import { CX3Keypad } from './CX3Keypad';
import { Volume2, VolumeX, Sun, Moon, Sparkles, X, Minimize2, Pin } from 'lucide-react';

interface CX3FlightComputerProps {
  isDocked?: boolean;
  onToggleDock?: () => void;
  onClose?: () => void;
  onMinimize?: () => void;
  isMinimized?: boolean;
}

export const CX3FlightComputer: React.FC<CX3FlightComputerProps> = ({
  isDocked = false,
  onToggleDock,
  onClose,
  onMinimize,
}) => {
  const {
    mode,
    theme,
    setTheme,
    soundEnabled,
    setSoundEnabled,
    activeFltEq,
    setActiveFltEq,
    activeConvCat,
    selectedRowIndex,
    setSelectedRowIndex,
    inputBuffer,
    isEditing,
    calcDisplay,
    calcFormula,
    calcHistory,
    calcMemory,
    stopwatchTime,
    stopwatchRunning,
    setStopwatchRunning,
    setStopwatchTime,
    countdownTime,
    countdownRunning,
    setCountdownRunning,
    setCountdownTime,
    currentTime,
    wbStations,
    wbTotalWeight,
    wbTotalMoment,
    wbCG,
    convValue,
    convFromUnit,
    convToUnit,
    convResult,
    cycleRowUnit,
    getActiveFields,
    handleKeypadPress,
  } = useCX3State();

  const cycleTheme = () => {
    if (theme === 'standard') setTheme('daylight');
    else if (theme === 'daylight') setTheme('night');
    else setTheme('standard');
  };

  return (
    <div 
      id="content"
      style={{ height: '430px' }}
      className={`relative flex flex-col h-[430px] bg-[#363b3e] text-white border-2 border-[#202325] rounded-xl shadow-2xl overflow-y-auto font-cx3 select-none ${
        isDocked ? 'w-full max-w-[390px]' : 'w-[360px] sm:w-[385px]'
      }`}
    >
      {/* 1. Header Bar with Brand & Utility Controls */}
      <div className="sticky top-0 z-20 bg-[#24282a] px-3 py-1.5 border-b border-black/80 flex items-center justify-between shadow-md">
        <div className="flex items-center gap-2">
          {/* Fly Stable Logo & Name */}
          <div className="flex items-center gap-1.5 bg-black/50 px-2 py-0.5 rounded border border-white/10">
            <span className="font-bold text-[#f59e0b] tracking-wider text-[13px] whitespace-nowrap">Fly Stable</span>
          </div>

          <div className="flex items-center gap-1.5">
            <span className="text-[10px] uppercase tracking-wider text-slate-300 font-normal">
              Flight Computer
            </span>
          </div>
        </div>

        {/* Utility Buttons */}
        <div className="flex items-center gap-1.5">
          {/* Sound Toggle */}
          <button
            type="button"
            onClick={() => setSoundEnabled(!soundEnabled)}
            className="p-1 rounded bg-black/40 border border-white/10 text-slate-300 hover:text-white hover:bg-slate-700/60 transition-colors"
            title={soundEnabled ? 'Mute Keypad Audio' : 'Enable Keypad Audio'}
          >
            {soundEnabled ? <Volume2 size={13} className="text-emerald-400" /> : <VolumeX size={13} className="text-red-400" />}
          </button>

          {/* Theme Cycler (Standard, Daylight, Night) */}
          <button
            type="button"
            onClick={cycleTheme}
            className="p-1 rounded bg-black/40 border border-white/10 text-slate-300 hover:text-amber-400 hover:bg-slate-700/60 transition-colors"
            title={`Display Mode: ${theme.toUpperCase()} (Click to toggle)`}
          >
            {theme === 'standard' && <Sparkles size={13} className="text-amber-400" />}
            {theme === 'daylight' && <Sun size={13} className="text-sky-300" />}
            {theme === 'night' && <Moon size={13} className="text-[#99FF33]" />}
          </button>

          {/* Dock / Undock */}
          {onToggleDock && (
            <button
              type="button"
              onClick={onToggleDock}
              className={`p-1 rounded border border-white/10 transition-colors ${
                isDocked ? 'text-amber-400 bg-amber-500/20' : 'text-slate-300 bg-black/40 hover:text-white hover:bg-slate-700/60'
              }`}
              title={isDocked ? 'Undock Calculator' : 'Dock on Right Panel'}
            >
              <Pin size={13} />
            </button>
          )}

          {/* Minimize */}
          {onMinimize && (
            <button
              type="button"
              onClick={onMinimize}
              className="p-1 rounded bg-black/40 border border-white/10 text-slate-300 hover:text-white hover:bg-slate-700/60 transition-colors"
              title="Minimize"
            >
              <Minimize2 size={13} />
            </button>
          )}

          {/* Close */}
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="p-1 rounded bg-black/40 border border-white/10 text-slate-300 hover:text-red-400 hover:bg-red-500/20 transition-colors"
              title="Close Flight Computer"
            >
              <X size={13} />
            </button>
          )}
        </div>
      </div>

      {/* 2. Chassis Screen & Keypad matching prepware.com/cx3e/index.html */}
      <div className="p-2 sm:p-2.5 flex flex-col gap-2 bg-[#363b3e]">
        {/* The Authentic Screen Window */}
        <div className="w-full rounded-md overflow-hidden border border-black shadow-lg">
          <CX3Display
            mode={mode}
            theme={theme}
            activeFltEq={activeFltEq}
            activeConvCat={activeConvCat}
            selectedRowIndex={selectedRowIndex}
            inputBuffer={inputBuffer}
            isEditing={isEditing}
            fields={getActiveFields()}
            calcDisplay={calcDisplay}
            calcFormula={calcFormula}
            calcHistory={calcHistory}
            calcMemory={calcMemory}
            stopwatchTime={stopwatchTime}
            stopwatchRunning={stopwatchRunning}
            countdownTime={countdownTime}
            countdownRunning={countdownRunning}
            currentTime={currentTime}
            wbStations={wbStations}
            wbTotalWeight={wbTotalWeight}
            wbTotalMoment={wbTotalMoment}
            wbCG={wbCG}
            convValue={convValue}
            convFromUnit={convFromUnit}
            convToUnit={convToUnit}
            convResult={convResult}
            onSelectFltEq={(eq) => {
              setActiveFltEq(eq);
              setSelectedRowIndex(0);
            }}
            onSelectRow={(idx) => {
              setSelectedRowIndex(idx);
            }}
            onToggleUnit={cycleRowUnit}
            onSetTheme={setTheme}
            soundEnabled={soundEnabled}
            onToggleSound={() => setSoundEnabled(!soundEnabled)}
            onToggleStopwatch={() => setStopwatchRunning(!stopwatchRunning)}
            onResetStopwatch={() => {
              setStopwatchRunning(false);
              setStopwatchTime(0);
            }}
            onToggleCountdown={() => setCountdownRunning(!countdownRunning)}
            onResetCountdown={() => {
              setCountdownRunning(false);
              setCountdownTime(3600);
            }}
          />
        </div>

        {/* The Authentic 35-Button Keypad (7 rows x 5 columns) */}
        <div className="w-full pt-1">
          <CX3Keypad
            theme={theme}
            onKeyPress={handleKeypadPress}
          />
        </div>

        {/* Footer info line */}
        <div className="pt-1 text-center text-[10px] text-slate-400 font-normal tracking-wider opacity-75">
          Fly Stable CX-3 • Keyboard &amp; Numpad Enabled
        </div>
      </div>
    </div>
  );
};
