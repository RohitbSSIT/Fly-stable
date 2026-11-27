import React, { useRef, useEffect } from 'react';
import { CX3Mode, CX3Theme, FlightEquationId, ConvCategoryId, CX3Field } from './types';
import { CX3_THEMES } from './cx3Themes';

interface CX3DisplayProps {
  mode: CX3Mode;
  theme: CX3Theme;
  activeFltEq: FlightEquationId | null;
  activeConvCat: ConvCategoryId | null;
  selectedRowIndex: number;
  inputBuffer: string;
  isEditing: boolean;
  fields: CX3Field[];
  calcDisplay: string;
  calcFormula: string;
  calcHistory: Array<{ expr: string; result: string }>;
  calcMemory: number | null;
  stopwatchTime: number;
  stopwatchRunning: boolean;
  countdownTime: number;
  countdownRunning: boolean;
  currentTime: Date;
  wbStations: Array<{ id: string; name: string; weight: number; arm: number; moment: number }>;
  wbTotalWeight: number;
  wbTotalMoment: number;
  wbCG: number;
  convValue: number;
  convFromUnit: string;
  convToUnit: string;
  convResult: number;
  onSelectFltEq: (eq: FlightEquationId) => void;
  onSelectRow: (idx: number) => void;
  onToggleUnit?: (rowIdx?: number) => void;
  onSetTheme: (t: CX3Theme) => void;
  soundEnabled: boolean;
  onToggleSound: () => void;
  onToggleStopwatch: () => void;
  onResetStopwatch: () => void;
  onToggleCountdown: () => void;
  onResetCountdown: () => void;
}

export const CX3Display: React.FC<CX3DisplayProps> = ({
  mode,
  theme,
  activeFltEq,
  selectedRowIndex,
  inputBuffer,
  isEditing,
  fields,
  calcDisplay,
  calcFormula,
  calcHistory,
  calcMemory,
  stopwatchTime,
  currentTime,
  wbStations,
  wbTotalWeight,
  wbTotalMoment,
  wbCG,
  onSelectFltEq,
  onSelectRow,
  onToggleUnit,
  soundEnabled,
}) => {
  const styles = CX3_THEMES[theme];
  const windowRef = useRef<HTMLDivElement | null>(null);
  const screenRef = useRef<HTMLDivElement | null>(null);
  const activeRowRef = useRef<HTMLDivElement | null>(null);

  // 16 Standard ASA CX-3 Flight Functions in exact requested order
  const fltMenuItems: Array<{ id: FlightEquationId; num: number; label: string }> = [
    { id: 'unit_conv', num: 1, label: 'Unit Conversions' },
    { id: 'altitude', num: 2, label: 'Altitude' },
    { id: 'cloud_base', num: 3, label: 'Cloud Base' },
    { id: 'std_atm', num: 4, label: 'Standard Atmosphere' },
    { id: 'airspeed', num: 5, label: 'Airspeed' },
    { id: 'fuel', num: 6, label: 'Fuel' },
    { id: 'groundspeed', num: 7, label: 'Ground Speed' },
    { id: 'glide', num: 8, label: 'Glide' },
    { id: 'descent', num: 9, label: 'Climb & Descent' },
    { id: 'wind_comp', num: 10, label: 'Wind Component' },
    { id: 'eta', num: 11, label: 'Estimated Time Arrival' },
    { id: 'to_from', num: 12, label: 'To - From' },
    { id: 'compass', num: 13, label: 'Compass Heading' },
    { id: 'wind_corr', num: 14, label: 'Wind Correction' },
    { id: 'rhumb_line', num: 15, label: 'Rhumb Line' },
    { id: 'holding', num: 16, label: 'Holding Pattern' },
  ];

  // Prevent any touch, touchpad, or mouse wheel scrolling on the CX-3 display window
  useEffect(() => {
    const el = windowRef.current;
    if (!el) return;
    const preventScroll = (e: Event) => {
      e.preventDefault();
      e.stopPropagation();
    };
    el.addEventListener('wheel', preventScroll, { passive: false });
    el.addEventListener('touchmove', preventScroll, { passive: false });
    return () => {
      el.removeEventListener('wheel', preventScroll);
      el.removeEventListener('touchmove', preventScroll);
    };
  }, []);

  // Reset screen position to top when mode or active equation changes
  useEffect(() => {
    if (screenRef.current) {
      screenRef.current.scrollTop = 0;
    }
  }, [activeFltEq, mode]);

  // Programmatic scrolling: only keypad UP/DOWN keys adjust the view (matching official CX-3)
  useEffect(() => {
    if (activeRowRef.current && screenRef.current) {
      const screen = screenRef.current;
      const elem = activeRowRef.current;
      const screenBB = screen.getBoundingClientRect();
      const elemBB = elem.getBoundingClientRect();
      if (elemBB.bottom > screenBB.bottom) {
        screen.scrollTop += elemBB.bottom - screenBB.bottom + 2;
      } else if (elemBB.top < screenBB.top) {
        screen.scrollTop -= screenBB.top - elemBB.top + 2;
      }
    }
  }, [selectedRowIndex, activeFltEq, mode]);

  // Format stopwatch to HH:MM:SS
  const formatTimer = (totalSec: number) => {
    const hrs = Math.floor(totalSec / 3600);
    const mins = Math.floor((totalSec % 3600) / 60);
    const secs = Math.floor(totalSec % 60);
    return {
      hours: hrs.toString().padStart(2, '0'),
      minutes: mins.toString().padStart(2, '0'),
      seconds: secs.toString().padStart(2, '0'),
    };
  };

  const timerObj = formatTimer(stopwatchTime);

  // Determine line status: entered (✓), calculated (=), unsolved (?), or global (G)
  const getLineStatus = (f: CX3Field): 'entered' | 'calculated' | 'unsolved' | 'global' => {
    if (f.lineStatus) return f.lineStatus;
    if (f.isOutput) {
      return f.value !== null && f.value !== undefined ? 'calculated' : 'unsolved';
    }
    if (activeFltEq === 'altitude') {
      const paltVal = fields.find(field => field.id === 'palt')?.value;
      if (paltVal === null || paltVal === undefined) {
        return 'unsolved';
      }
    }
    if (['tc', 'tas', 'wd', 'ws', 'alt'].includes(f.id)) {
      return f.value !== null && f.value !== undefined ? 'global' : 'unsolved';
    }
    return f.value !== null && f.value !== undefined ? 'entered' : 'unsolved';
  };

  // Get status icon path based on active state and theme (as in Prepware/CX-3)
  const getStatusIconSrc = (status: 'entered' | 'calculated' | 'unsolved' | 'global', isActive: boolean) => {
    // In Standard & Night themes, active row has a light background (white / bright green), so icon must be black.
    // In Daylight theme, active row has a dark background (black), so icon must be white.
    const useBlack = theme === 'daylight' ? !isActive : isActive;
    switch (status) {
      case 'entered':
        return useBlack ? '/cx3/status_check_black.png' : '/cx3/status_check_white.png';
      case 'calculated':
        return useBlack ? '/cx3/status_equals_black.png' : '/cx3/status_equals_white.png';
      case 'global':
        return useBlack ? '/cx3/status_global_black.png' : '/cx3/status_global_white.png';
      case 'unsolved':
      default:
        return useBlack ? '/cx3/status_question_black.png' : '/cx3/status_question_white.png';
    }
  };

  // Subtitle calculation
  const getSubtitle = () => {
    if (mode === 'FLT') {
      if (!activeFltEq) return 'FLIGHT';
      const found = fltMenuItems.find(m => m.id === activeFltEq);
      return found ? found.label.toUpperCase() : activeFltEq.toUpperCase();
    }
    if (mode === 'PLAN') return 'TRIP PLAN';
    if (mode === 'TIMER') return 'TIMER';
    if (mode === 'CALC') return 'CALCULATOR';
    if (mode === 'WB') return 'WEIGHT & BALANCE';
    if (mode === 'CONV') return 'UNIT CONVERSIONS';
    if (mode === 'SET') return 'SETTINGS';
    return 'CX-3';
  };

  // Live formatted clock HH:MM
  const clockString = currentTime.toISOString().substring(11, 16);

  return (
    <div id="window-wrapper" className="w-full bg-black select-none font-cx3">
      <div 
        id="cx3-window" 
        ref={windowRef}
        style={{ 
          height: '210px',
          touchAction: 'none',
          overscrollBehavior: 'none',
        }}
        className={`w-full h-[210px] ${styles.screenBg} p-0 relative flex flex-col overflow-hidden select-none touch-none`}
      >
        {/* Status Bar (Exact prepware styling) */}
        <div 
          id="status-bar" 
          className={`flex items-center justify-between px-2 text-[12px] h-[18px] leading-[18px] font-normal tracking-wide flex-shrink-0 ${styles.statusBarBg} ${styles.statusBarText}`}
        >
          <div id="status-bar-title" className="font-semibold uppercase tracking-wider">
            {mode === 'WB' ? 'W/B' : mode}
          </div>
          <div id="status-bar-clock" className="font-normal">
            {clockString}
          </div>
          <div id="status-bar-battery" className="font-semibold tracking-wider flex items-center gap-1">
            {calcMemory !== null && <span className="bg-amber-400 text-black px-1 rounded text-[9px] font-bold mr-1">M</span>}
            <span>BATT</span>
          </div>
        </div>

        {/* Subtitle Bar */}
        <div 
          id="subtitle" 
          className={`px-2 text-[13px] h-[22px] leading-[22px] font-medium tracking-wide flex items-center justify-between flex-shrink-0 ${styles.subTitleBg} ${styles.subTitleText}`}
        >
          <span className="uppercase">{getSubtitle()}</span>
        </div>

        {/* Main Screen View Area */}
        <div 
          id="screen" 
          ref={screenRef}
          style={{ 
            touchAction: 'none',
            overscrollBehavior: 'none',
            overflow: 'hidden',
          }}
          className="flex-1 min-h-0 overflow-hidden text-[14px] leading-[24px] tracking-wide select-none touch-none"
        >
          {/* 1. FLT: Flight Menu List */}
          {mode === 'FLT' && !activeFltEq && (
            <div className="flex flex-col">
              {fltMenuItems.map((item, idx) => {
                const isActive = selectedRowIndex === idx;
                return (
                  <div
                    key={item.id}
                    ref={isActive ? activeRowRef : undefined}
                    onClick={() => onSelectFltEq(item.id)}
                    className={`widget flex items-center justify-between px-2.5 h-[26px] leading-[26px] cursor-pointer transition-none border-t ${
                      isActive ? 'border-t-transparent' : styles.widgetBorder
                    } ${
                      isActive ? `${styles.activeRowBg} ${styles.activeRowText} rounded-none` : `${styles.textColor} hover:bg-white/10`
                    }`}
                  >
                    <var className={`fieldname not-italic ${isActive ? 'font-semibold tracking-wide' : 'font-normal'}`}>
                      {item.num}. {item.label}
                    </var>
                    <var className={`unit not-italic text-[12px] ${isActive ? 'font-bold opacity-100' : 'opacity-70 font-normal'}`}>
                      &gt;
                    </var>
                  </div>
                );
              })}
            </div>
          )}

          {/* 1b. Unit Conversions View (used for FLT > Unit Conversions and CONV mode) */}
          {((mode === 'FLT' && activeFltEq === 'unit_conv') || mode === 'CONV') && (
            <div className="flex flex-col">
              {fields.map((f, idx) => {
                const isActive = selectedRowIndex === idx;
                const isCurrentEditing = isActive && isEditing;
                const iconSrc = getStatusIconSrc('unsolved', isActive);

                let displayVal = '';
                if (isCurrentEditing) {
                  displayVal = inputBuffer;
                } else if (f.value !== null && f.value !== undefined && f.value !== '') {
                  displayVal = String(f.value);
                } else {
                  displayVal = '--';
                }

                return (
                  <div
                    key={f.id}
                    ref={isActive ? activeRowRef : undefined}
                    onClick={() => onSelectRow(idx)}
                    className={`widget calculator-field flex items-center justify-between px-2 h-[26px] leading-[26px] cursor-pointer transition-none border-t ${
                      isActive ? 'border-t-transparent' : styles.widgetBorder
                    } ${
                      isActive ? `${styles.activeRowBg} ${styles.activeRowText} rounded-none` : `${styles.textColor} hover:bg-white/10`
                    }`}
                  >
                    {/* Left: Question mark icon & field name */}
                    <div className="flex items-center gap-1.5 truncate max-w-[55%]">
                      <img 
                        src={iconSrc} 
                        alt="?" 
                        className="w-[14px] h-[14px] object-contain flex-shrink-0"
                        onError={(e) => {
                          const target = e.target as HTMLElement;
                          target.style.display = 'none';
                          const fallback = target.nextElementSibling as HTMLElement;
                          if (fallback) fallback.style.display = 'flex';
                        }}
                      />
                      <div 
                        style={{ display: 'none' }}
                        className="w-[13px] h-[13px] rounded-full bg-[#f59e0b] text-black text-[10px] font-bold items-center justify-center flex-shrink-0"
                      >
                        ?
                      </div>
                      <var className={`fieldname not-italic truncate text-[14px] ${isActive ? 'font-semibold' : 'font-normal'}`}>
                        {f.name}
                      </var>
                    </div>

                    {/* Right: Value and Unit */}
                    <div className="flex items-center gap-2 justify-end flex-1 pl-1">
                      <var className={`value not-italic text-right flex-1 truncate text-[14px] ${isActive ? 'font-bold' : 'font-semibold'}`}>
                        {displayVal}
                        {isCurrentEditing && <span className="animate-pulse">_</span>}
                      </var>
                      <var 
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectRow(idx);
                          onToggleUnit?.(idx);
                        }}
                        className={`unit not-italic text-[12px] min-w-[50px] text-right truncate cursor-pointer hover:underline ${
                          isActive ? 'font-medium opacity-100' : 'font-normal opacity-85'
                        }`}
                        title="Click to cycle unit"
                      >
                        {f.unit}
                      </var>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* 2. FLT: Active Flight Equation Fields */}
          {mode === 'FLT' && activeFltEq && activeFltEq !== 'unit_conv' && (
            <div className="flex flex-col">
              {fields.map((f, idx) => {
                const isActive = selectedRowIndex === idx;
                const isCurrentEditing = isActive && isEditing;
                const status = getLineStatus(f);
                const iconSrc = getStatusIconSrc(status, isActive);
                const displayVal = isCurrentEditing
                  ? inputBuffer
                  : f.id === 'turn'
                  ? (f.unit || f.value || 'Right')
                  : f.id === 'entry'
                  ? (f.value !== null && f.value !== undefined && f.value !== '' ? f.value : ' ')
                  : (f.value !== null && f.value !== undefined && f.value !== '')
                  ? f.value
                  : '--';

                return (
                  <div
                    key={f.id}
                    ref={isActive ? activeRowRef : undefined}
                    onClick={() => onSelectRow(idx)}
                    className={`widget calculator-field flex items-center justify-between px-2 h-[26px] leading-[26px] cursor-pointer transition-none border-t ${
                      isActive ? 'border-t-transparent' : styles.widgetBorder
                    } ${
                      isActive ? `${styles.activeRowBg} ${styles.activeRowText} rounded-none` : `${styles.textColor} hover:bg-white/10`
                    }`}
                  >
                    {/* Left: Status icon & field name */}
                    <div className="flex items-center gap-1.5 truncate max-w-[55%]">
                      <img 
                        src={iconSrc} 
                        alt={status} 
                        className="w-[15px] h-[15px] object-contain flex-shrink-0"
                        onError={(e) => {
                          // Fallback if image fails
                          (e.target as HTMLElement).style.display = 'none';
                        }}
                      />
                      <var className={`fieldname not-italic truncate ${isActive ? 'font-semibold' : 'font-normal'}`}>
                        {f.name}
                      </var>
                    </div>

                    {/* Right: Value and Unit */}
                    <div className="flex items-center gap-2 justify-end flex-1 pl-1">
                      <var 
                        onClick={(e) => {
                          if (f.id === 'type' || f.id === 'turn') {
                            e.stopPropagation();
                            onToggleUnit?.(idx);
                          }
                        }}
                        className={`value not-italic text-right flex-1 truncate ${isActive ? 'font-bold' : 'font-semibold'} ${f.id === 'type' || f.id === 'turn' ? 'cursor-pointer hover:underline' : ''}`}
                        title={f.id === 'type' ? "Click or press UNIT to change fuel type" : f.id === 'turn' ? "Click or press ENTER/UNIT to toggle turn direction" : undefined}
                      >
                        {displayVal}
                        {isCurrentEditing && <span className="animate-pulse">_</span>}
                      </var>
                      {f.id !== 'turn' && f.id !== 'entry' && (
                        <var 
                          onClick={(e) => {
                            e.stopPropagation();
                            onToggleUnit?.(idx);
                          }}
                          className={`unit not-italic text-[12px] min-w-[56px] text-right truncate ${
                            isActive ? 'font-medium opacity-100' : 'font-normal opacity-85'
                          } ${f.units && f.units.length > 0 ? 'cursor-pointer hover:underline' : ''}`}
                          title="Click or press UNIT to cycle unit"
                        >
                          {f.unit}
                        </var>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* 3. PLAN: Trip Planner */}
          {mode === 'PLAN' && (
            <div className="flex flex-col">
              {[
                { name: 'Leg Distance', val: '120.0', unit: 'NM' },
                { name: 'Ground Speed', val: '115.0', unit: 'KTS' },
                { name: 'Fuel Burn Rate', val: '9.5', unit: 'GPH' },
                { name: 'Leg ETE', val: '01:02:36', unit: 'HMS' },
                { name: 'Leg Fuel Req', val: '9.9', unit: 'GAL' },
                { name: 'Total Trip Dist', val: '240.0', unit: 'NM' },
                { name: 'Total Trip Fuel', val: '19.8', unit: 'GAL' },
              ].map((row, idx) => {
                const isActive = selectedRowIndex === idx;
                return (
                  <div
                    key={row.name}
                    ref={isActive ? activeRowRef : undefined}
                    onClick={() => onSelectRow(idx)}
                    className={`widget calculator-field flex items-center justify-between px-2 h-[26px] leading-[26px] cursor-pointer border-t ${
                      isActive ? 'border-t-transparent' : styles.widgetBorder
                    } ${
                      isActive ? `${styles.activeRowBg} ${styles.activeRowText} rounded-none` : `${styles.textColor} hover:bg-white/10`
                    }`}
                  >
                    <div className="flex items-center gap-1.5 truncate">
                      <img 
                        src={getStatusIconSrc('entered', isActive)} 
                        alt="check" 
                        className="w-[15px] h-[15px] object-contain flex-shrink-0" 
                      />
                      <var className={`fieldname not-italic ${isActive ? 'font-semibold' : 'font-normal'}`}>{row.name}</var>
                    </div>
                    <div className="flex items-center gap-2 justify-end flex-1">
                      <var className={`value not-italic text-right ${isActive ? 'font-bold' : 'font-semibold'}`}>{row.val}</var>
                      <var className={`unit not-italic text-[12px] w-[45px] text-right ${isActive ? 'font-medium opacity-100' : 'font-normal opacity-85'}`}>{row.unit}</var>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* 4. TIMER: Official Prepware CX-3 Timer Widget */}
          {mode === 'TIMER' && (
            <div className="flex flex-col items-center justify-center pt-3 pb-2 px-2">
              {/* CX-3 Stopwatch Display */}
              <div className="widget cx3-timer flex items-center justify-center gap-1 text-[38px] sm:text-[44px] font-bold leading-none my-2 tracking-wider">
                <span className="hours">{timerObj.hours}</span>
                <span className="filler opacity-70">:</span>
                <span className="minutes">{timerObj.minutes}</span>
                <span className="filler opacity-70">:</span>
                <span className="seconds">{timerObj.seconds}</span>
              </div>

              {/* Timer Labels (Exact Prepware Labels) */}
              <div className="widget timer-labels flex justify-around w-full max-w-[240px] text-[11px] opacity-75 font-normal uppercase tracking-widest text-center mt-1 border-t border-slate-700/60 pt-1">
                <div className="w-1/3">Hours</div>
                <div className="w-1/3">Mins</div>
                <div className="w-1/3">Secs</div>
              </div>

              {/* Quick Action Hint */}
              <div className="mt-4 text-[11px] opacity-60 text-center font-sans">
                Press [ENTER] to Start/Stop • Press [C] to Reset
              </div>
            </div>
          )}

          {/* 5. CALC: Scientific Calculator Display */}
          {mode === 'CALC' && (
            <div className="flex flex-col h-full justify-between p-2">
              <div className="flex flex-col gap-1">
                {/* Previous expression line */}
                <div className="h-[20px] text-right text-[12px] opacity-60 font-mono overflow-hidden">
                  {calcFormula}
                </div>

                {/* Main calculation line */}
                <div className="h-[36px] text-right text-[26px] sm:text-[30px] font-bold leading-tight truncate px-1">
                  {calcDisplay}
                </div>

                {calcMemory !== null && (
                  <div className="text-[11px] text-amber-400 text-right font-medium">
                    Memory: {calcMemory}
                  </div>
                )}
              </div>

              {/* History / Tape */}
              <div className="mt-2 border-t border-slate-700/60 pt-1 flex flex-col gap-0.5 max-h-[110px] overflow-y-auto text-[11px] opacity-75 font-mono">
                {calcHistory.length > 0 ? (
                  calcHistory.slice(-4).map((h, i) => (
                    <div key={i} className="flex justify-between">
                      <span>{h.expr}</span>
                      <span className="font-bold">{h.result}</span>
                    </div>
                  ))
                ) : (
                  <div className="text-center opacity-40 py-2">Standard Flight Calculator</div>
                )}
              </div>
            </div>
          )}

          {/* 6. W/B: Weight & Balance */}
          {mode === 'WB' && (
            <div className="flex flex-col">
              {wbStations.map((st, idx) => {
                const isActive = selectedRowIndex === idx;
                const isCurrentEditing = isActive && isEditing;
                const displayVal = isCurrentEditing ? inputBuffer : st.weight;

                return (
                  <div
                    key={st.id}
                    ref={isActive ? activeRowRef : undefined}
                    onClick={() => onSelectRow(idx)}
                    className={`widget calculator-field flex items-center justify-between px-2 h-[26px] leading-[26px] cursor-pointer border-t ${
                      isActive ? 'border-t-transparent' : styles.widgetBorder
                    } ${
                      isActive ? `${styles.activeRowBg} ${styles.activeRowText} rounded-none` : `${styles.textColor} hover:bg-white/10`
                    }`}
                  >
                    <div className="flex items-center gap-1.5 truncate max-w-[50%]">
                      <img 
                        src={getStatusIconSrc('entered', isActive)} 
                        alt="check" 
                        className="w-[15px] h-[15px] object-contain flex-shrink-0" 
                      />
                      <var className={`fieldname not-italic truncate ${isActive ? 'font-semibold' : 'font-normal'}`}>{st.name}</var>
                    </div>
                    <div className="flex items-center gap-2 justify-end flex-1">
                      <var className={`value not-italic text-right ${isActive ? 'font-bold' : 'font-semibold'}`}>
                        {displayVal}
                        {isCurrentEditing && <span className="animate-pulse">_</span>}
                      </var>
                      <var className={`unit not-italic text-[12px] w-[45px] text-right ${isActive ? 'font-medium opacity-100' : 'font-normal opacity-85'}`}>LB</var>
                    </div>
                  </div>
                );
              })}

              {/* Total & CG Summary */}
              <div className="mt-1 pt-1 border-t border-slate-700/80">
                <div className="widget flex justify-between px-2 text-[12px] opacity-85">
                  <span>Total Weight:</span>
                  <span className="font-bold">{wbTotalWeight.toFixed(1)} LB</span>
                </div>
                <div className="widget flex justify-between px-2 text-[12px] opacity-85">
                  <span>Total Moment:</span>
                  <span className="font-bold">{wbTotalMoment.toFixed(1)} LB-IN</span>
                </div>
                <div className="widget flex justify-between px-2 text-[13px] font-bold text-amber-400">
                  <span>Center of Gravity (CG):</span>
                  <span>{wbCG.toFixed(2)} IN</span>
                </div>
              </div>
            </div>
          )}

          {/* 8. SET: Preferences & Settings */}
          {mode === 'SET' && (
            <div className="flex flex-col">
              {[
                { name: 'Theme', val: theme.toUpperCase() },
                { name: 'Backlighting', val: 'LEVEL 4' },
                { name: 'Keypad Audio', val: soundEnabled ? 'ON' : 'OFF' },
                { name: 'Clock Format', val: 'UTC (24H)' },
                { name: 'Speed Units', val: 'KNOTS (KTS)' },
                { name: 'Distance Units', val: 'NAUTICAL (NM)' },
                { name: 'Altitude Units', val: 'FEET (FT)' },
                { name: 'Firmware Version', val: 'v3.1.0' },
              ].map((row, idx) => {
                const isActive = selectedRowIndex === idx;
                return (
                  <div
                    key={row.name}
                    ref={isActive ? activeRowRef : undefined}
                    onClick={() => onSelectRow(idx)}
                    className={`widget flex items-center justify-between px-2 h-[26px] leading-[26px] cursor-pointer border-t ${
                      isActive ? 'border-t-transparent' : styles.widgetBorder
                    } ${
                      isActive ? `${styles.activeRowBg} ${styles.activeRowText} rounded-none` : `${styles.textColor} hover:bg-white/10`
                    }`}
                  >
                    <var className={`fieldname not-italic ${isActive ? 'font-semibold' : 'font-normal'}`}>{row.name}</var>
                    <var className={`value not-italic text-right ${isActive ? 'font-bold' : 'font-semibold'}`}>{row.val}</var>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
