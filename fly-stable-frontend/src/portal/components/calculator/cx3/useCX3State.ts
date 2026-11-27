import { useState, useEffect, useRef, useCallback } from 'react';
import { 
  CX3Mode, CX3Theme, FlightEquationId, WbEquationId, ConvCategoryId, CX3Field, WBStation 
} from './types';
import * as math from './aviationMath';

export function useCX3State() {
  const [mode, setMode] = useState<CX3Mode>('FLT');
  const [theme, setTheme] = useState<CX3Theme>('standard');
  const [soundEnabled, setSoundEnabled] = useState(true);

  // Sub-screens
  const [activeFltEq, setActiveFltEq] = useState<FlightEquationId | null>(null);
  const [activeWbEq, setActiveWbEq] = useState<WbEquationId | null>('wb_profile');
  const [activeConvCat, setActiveConvCat] = useState<ConvCategoryId | null>('speed');

  // Navigation & selection
  const [selectedRowIndex, setSelectedRowIndex] = useState(0);
  const [inputBuffer, setInputBuffer] = useState('');
  const [isEditing, setIsEditing] = useState(false);

  // Calculator Mode state
  const [calcDisplay, setCalcDisplay] = useState('0');
  const [calcFormula, setCalcFormula] = useState('');
  const [calcHistory, setCalcHistory] = useState<Array<{ expr: string; result: string }>>([]);
  const [calcMemory, setCalcMemory] = useState<number | null>(null);

  // Timer Mode state
  const [stopwatchTime, setStopwatchTime] = useState(0);
  const [stopwatchRunning, setStopwatchRunning] = useState(false);

  const [countdownTime, setCountdownTime] = useState(3600); // 1 hour default
  const [countdownInitial] = useState(3600);
  const [countdownRunning, setCountdownRunning] = useState(false);

  // Clock
  const [currentTime, setCurrentTime] = useState(new Date());

  // Real-time clock update
  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  // Stopwatch interval
  useEffect(() => {
    let interval: any;
    if (stopwatchRunning) {
      interval = setInterval(() => {
        setStopwatchTime(prev => prev + 0.1);
      }, 100);
    }
    return () => clearInterval(interval);
  }, [stopwatchRunning]);

  // Countdown interval
  useEffect(() => {
    let interval: any;
    if (countdownRunning) {
      interval = setInterval(() => {
        setCountdownTime(prev => {
          if (prev <= 1) {
            setCountdownRunning(false);
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    }
    return () => clearInterval(interval);
  }, [countdownRunning]);

  // Tactile sound effect
  const playClick = useCallback(() => {
    if (!soundEnabled || typeof window === 'undefined') return;
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) return;
      const audioCtx = new AudioCtx();
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(800, audioCtx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(300, audioCtx.currentTime + 0.03);
      gain.gain.setValueAtTime(0.08, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.03);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start();
      osc.stop(audioCtx.currentTime + 0.03);
    } catch {
      // Audio fallback
    }
  }, [soundEnabled]);

  // ----------------------------------------------------
  // Dynamic Fields for Equations
  // ----------------------------------------------------
  const [windCorrFields, setWindCorrFields] = useState<CX3Field[]>([
    { id: 'gs', name: 'GS', shortName: 'GS', value: null, unit: 'KTS', units: ['KTS', 'MPH', 'KM/H', 'M/S'], isInput: true },
    { id: 'tas', name: 'TAS', shortName: 'TAS', value: null, unit: 'KTS', units: ['KTS', 'MPH', 'KM/H', 'M/S'], isInput: true },
    { id: 'tc', name: 'TCrs', shortName: 'TCrs', value: null, unit: '°', units: ['°'], isInput: true },
    { id: 'th', name: 'THdg', shortName: 'THdg', value: null, unit: '°', units: ['°'], isInput: true },
    { id: 'ws', name: 'WSpd', shortName: 'WSpd', value: null, unit: 'KTS', units: ['KTS', 'MPH', 'KM/H', 'M/S'], isInput: true },
    { id: 'wd', name: 'WDir', shortName: 'WDir', value: null, unit: '°', units: ['°'], isInput: true },
    { id: 'wca', name: 'WCA', shortName: 'WCA', value: null, unit: '°', units: ['°'], isOutput: true, isInput: false, readOnly: true },
  ]);

  const [altitudeFields, setAltitudeFields] = useState<CX3Field[]>([
    { id: 'ialt', name: 'IAlt', shortName: 'IALT', value: 588, unit: 'FT', units: ['FT', 'M'], isInput: true },
    { id: 'baro', name: 'Baro', shortName: 'BARO', value: null, unit: 'IN HG', units: ['IN HG', 'HPA', 'MB', 'MM HG'], isInput: true },
    { id: 'palt', name: 'PAlt', shortName: 'PALT', value: null, unit: 'FT', units: ['FT', 'M'], isOutput: true },
    { id: 'oat', name: 'OAT', shortName: 'OAT', value: null, unit: '°F', units: ['°F', '°C'], isInput: true },
    { id: 'dalt', name: 'DAlt', shortName: 'DALT', value: null, unit: 'FT', units: ['FT', 'M'], isOutput: true },
  ]);

  const [airspeedFields, setAirspeedFields] = useState<CX3Field[]>([
    { id: 'tas', name: 'TAS', shortName: 'TAS', value: null, unit: 'KTS', units: ['KTS', 'MPH', 'KM/H', 'M/S'], isInput: true },
    { id: 'oat', name: 'OAT', shortName: 'OAT', value: null, unit: '°F', units: ['°F', '°C'], isInput: true },
    { id: 'mach', name: 'MACH', shortName: 'MACH', value: null, unit: '', units: [''], isInput: true },
    { id: 'tat', name: 'TAT', shortName: 'TAT', value: null, unit: '°F', units: ['°F', '°C'], isInput: true },
    { id: 'cas', name: 'CAS', shortName: 'CAS', value: null, unit: 'KTS', units: ['KTS', 'MPH', 'KM/H', 'M/S'], isInput: true },
    { id: 'palt', name: 'PAlt', shortName: 'PAlt', value: null, unit: 'FT', units: ['FT', 'M'], isInput: true },
  ]);

  const [groundSpeedFields, setGroundSpeedFields] = useState<CX3Field[]>([
    { id: 'dist', name: 'Dist', shortName: 'DIST', value: null, unit: 'NM', units: ['NM', 'SM', 'KM', 'M', 'FT'], isInput: true },
    { id: 'dur', name: 'Dur', shortName: 'DUR', value: null, unit: 'HR', units: ['HR', 'HMS', 'MIN', 'SEC'], type: 'time', isInput: true },
    { id: 'gs', name: 'GS', shortName: 'GS', value: null, unit: 'KTS', units: ['KTS', 'MPH', 'KM/H', 'M/S', 'FT/S'], isInput: true },
  ]);

  const [fuelFields, setFuelFields] = useState<CX3Field[]>([
    { id: 'vol', name: 'Vol', shortName: 'VOL', value: null, unit: 'US GAL', units: ['US GAL', 'IMP GAL', 'L'], isInput: true },
    { id: 'dur', name: 'Dur', shortName: 'DUR', value: null, unit: 'HR', units: ['HR', 'HMS', 'MIN', 'SEC'], type: 'time', isInput: true },
    { id: 'rate_vol', name: 'Rate', shortName: 'RATE', value: null, unit: 'US GPH', units: ['US GPH', 'IMP GPH', 'LPH'], isInput: true },
    { id: 'wt', name: 'Wt', shortName: 'WT', value: null, unit: 'LBS', units: ['LBS', 'KG'], isInput: true },
    { id: 'rate_wt', name: 'Rate', shortName: 'RATE', value: null, unit: 'LBS/HR', units: ['LBS/HR', 'KG/HR'], isInput: true },
    { id: 'type', name: 'Type', shortName: 'TYPE', value: 'Av Gas', unit: '', units: ['Av Gas', 'Jet A'], isInput: true, lineStatus: 'entered' },
  ]);

  const [compassFields, setCompassFields] = useState<CX3Field[]>([
    { id: 'th', name: 'THdg', shortName: 'THdg', value: null, unit: '°', units: ['°'], isInput: true },
    { id: 'var', name: 'Var', shortName: 'Var', value: null, unit: '°', units: ['°', '°W', '°E'], isInput: true },
    { id: 'mh', name: 'MHdg', shortName: 'MHdg', value: null, unit: '°', units: ['°'], isInput: false, isOutput: true, readOnly: true },
    { id: 'dev', name: 'Dev', shortName: 'Dev', value: null, unit: '°', units: ['°', '°W', '°E'], isInput: true },
    { id: 'ch', name: 'CHdg', shortName: 'CHdg', value: null, unit: '°', units: ['°'], isInput: true },
  ]);

  const [windCompFields, setWindCompFields] = useState<CX3Field[]>([
    { id: 'rwy', name: 'Runway', shortName: 'RWY', value: null, unit: '°', units: ['°'], isInput: true },
    { id: 'wd', name: 'WDir', shortName: 'WDIR', value: null, unit: '°', units: ['°'], isInput: true },
    { id: 'ws', name: 'WSpd', shortName: 'WSPD', value: null, unit: 'KTS', units: ['KTS', 'MPH', 'KM/H', 'M/S', 'FT/S'], isInput: true },
    { id: 'hwind', name: 'H Wnd', shortName: 'H WND', value: null, unit: 'KTS', units: ['KTS', 'MPH', 'KM/H', 'M/S', 'FT/S'], isOutput: true, isInput: false, readOnly: true },
    { id: 'xwind', name: 'X Wnd', shortName: 'X WND', value: null, unit: 'KTS', units: ['KTS', 'MPH', 'KM/H', 'M/S', 'FT/S'], isOutput: true, isInput: false, readOnly: true },
  ]);

  const [holdingFields, setHoldingFields] = useState<CX3Field[]>([
    { id: 'turn', name: 'Turn Dir', shortName: 'Turn Dir', value: 'Right', unit: 'Right', units: ['Right', 'Left'], type: 'select', isInput: true, lineStatus: 'entered' },
    { id: 'head', name: 'Head', shortName: 'Head', value: null, unit: '°', units: ['°'], isInput: true },
    { id: 'hold', name: 'Hold', shortName: 'Hold', value: null, unit: '°', units: ['°'], isInput: true },
    { id: 'entry', name: 'Entry', shortName: 'Entry', value: null, unit: '', units: [''], isOutput: true, isInput: false, readOnly: true },
    { id: 'inbound', name: 'Inbound', shortName: 'Inbound', value: null, unit: '°', units: ['°'], isInput: true },
  ]);

  const [climbFields, setClimbFields] = useState<CX3Field[]>([
    { id: 'dist', name: 'Dist', shortName: 'DIST', value: null, unit: 'NM', units: ['NM', 'SM', 'KM', 'M', 'FT'], isInput: true },
    { id: 'desc', name: 'Desc', shortName: 'DESC', value: null, unit: 'FT', units: ['FT', 'M'], isInput: true },
    { id: 'gs', name: 'GS', shortName: 'GS', value: null, unit: 'KTS', units: ['KTS', 'MPH', 'KM/H', 'M/S', 'FT/S'], isInput: true },
    { id: 'roc', name: 'RoC/D', shortName: 'ROC/D', value: null, unit: 'FPM', units: ['FPM', 'M/S', 'FT/S', 'M/M'], isInput: true },
    { id: 'aoc', name: 'AoC/D', shortName: 'AOC/D', value: null, unit: 'FT/NM', units: ['FT/NM', 'M/KM', '%', '°'], isInput: true },
    { id: 'rat', name: 'Rat', shortName: 'RAT', value: null, unit: ':1', units: [':1'], isInput: true },
  ]);

  const [glideFields, setGlideFields] = useState<CX3Field[]>([
    { id: 'rat', name: 'Rat', shortName: 'RAT', value: null, unit: ':1', units: [':1'], isInput: true },
    { id: 'desc', name: 'Desc', shortName: 'DESC', value: null, unit: 'FT', units: ['FT', 'M'], isInput: true },
    { id: 'dist', name: 'Dist', shortName: 'DIST', value: null, unit: 'NM', units: ['NM', 'SM', 'KM', 'M', 'FT'], isInput: true },
  ]);

  const [cloudBaseFields, setCloudBaseFields] = useState<CX3Field[]>([
    { id: 'oat', name: 'OAT', shortName: 'OAT', value: null, unit: '°F', units: ['°F', '°C'], isInput: true },
    { id: 'dewp', name: 'Dewp', shortName: 'Dewp', value: null, unit: '°F', units: ['°F', '°C'], isInput: true },
    { id: 'agl', name: 'AGL', shortName: 'AGL', value: null, unit: 'FT', units: ['FT', 'M'], isOutput: true },
  ]);

  const [stdAtmFields, setStdAtmFields] = useState<CX3Field[]>([
    { id: 'alt', name: 'Alt', shortName: 'Alt', value: null, unit: 'FT', units: ['FT', 'M'], isInput: true },
    { id: 'baro', name: 'Baro', shortName: 'Baro', value: null, unit: 'IN HG', units: ['IN HG', 'MB', 'HPA'], isOutput: true },
    { id: 'oat', name: 'OAT', shortName: 'OAT', value: null, unit: '°C', units: ['°C', '°F'], isOutput: true },
  ]);

  const [etaFields, setEtaFields] = useState<CX3Field[]>([
    { id: 'depart', name: 'Departure Time', shortName: 'DEPART', value: '14:30:00', unit: 'HMS', units: ['HMS'], type: 'time', isInput: true },
    { id: 'dur', name: 'Leg Duration', shortName: 'DUR', value: '01:45:00', unit: 'HMS', units: ['HMS'], type: 'time', isInput: true },
    { id: 'eta', name: 'Estimated Arrival', shortName: 'ETA', value: null, unit: 'HMS', units: ['HMS'], type: 'time', isOutput: true },
  ]);

  const [toFromFields, setToFromFields] = useState<CX3Field[]>([
    { id: 'from', name: 'From', shortName: 'From', value: null, unit: '°', units: ['°'], isInput: true },
    { id: 'to', name: 'To', shortName: 'To', value: null, unit: '°', units: ['°'], isInput: true },
  ]);

  const [rhumbLineFields, setRhumbLineFields] = useState<CX3Field[]>([
    { id: 'lat_a', name: 'Lat A', shortName: 'Lat A', value: null, unit: '°', units: ['°', 'DMS'], isInput: true },
    { id: 'lon_a', name: 'Long A', shortName: 'Long A', value: null, unit: '°', units: ['°', 'DMS'], isInput: true },
    { id: 'tc', name: 'TCrs', shortName: 'TCrs', value: null, unit: '°', units: ['°'], isInput: true },
    { id: 'dist', name: 'Dist', shortName: 'Dist', value: null, unit: 'NM', units: ['NM', 'SM', 'KM', 'M', 'FT'], isInput: true },
    { id: 'lat_b', name: 'Lat B', shortName: 'Lat B', value: null, unit: '°', units: ['°', 'DMS'], isInput: true },
    { id: 'lon_b', name: 'Long B', shortName: 'Long B', value: null, unit: '°', units: ['°', 'DMS'], isInput: true },
  ]);

  // Weight and Balance Stations
  const [wbStations, setWbStations] = useState<WBStation[]>([
    { id: 'empty', name: 'Empty Aircraft', weight: 1450, arm: 82.5, moment: 119625 },
    { id: 'pilot', name: 'Pilot & Front Pax', weight: 340, arm: 80.0, moment: 27200 },
    { id: 'rear', name: 'Rear Passengers', weight: 170, arm: 118.0, moment: 20060 },
    { id: 'fuel', name: 'Fuel (38 Gal)', weight: 228, arm: 95.0, moment: 21660 },
    { id: 'baggage', name: 'Baggage Area', weight: 45, arm: 142.0, moment: 6390 },
  ]);
  const [wbTotalWeight, setWbTotalWeight] = useState(2233);
  const [wbTotalMoment, setWbTotalMoment] = useState(194935);
  const [wbCG, setWbCG] = useState(87.3);

  // Unit Conversion Screen Fields (12 authentic CX-3 variables matching original interface)
  const [unitConvFields, setUnitConvFields] = useState<CX3Field[]>([
    { id: 'dist', name: 'Dist', shortName: 'Dist', value: null, unit: 'NM', units: ['NM', 'SM', 'KM', 'M', 'FT', 'IN', 'CM'], isInput: true },
    { id: 'spd', name: 'Spd', shortName: 'Spd', value: null, unit: 'KTS', units: ['KTS', 'MPH', 'KM/H', 'M/S'], isInput: true },
    { id: 'dur', name: 'Dur', shortName: 'Dur', value: null, unit: 'HR', units: ['HR', 'MIN', 'SEC', 'HMS'], type: 'time', isInput: true },
    { id: 'temp', name: 'Temp', shortName: 'Temp', value: null, unit: '°F', units: ['°F', '°C'], isInput: true },
    { id: 'pres', name: 'Pres', shortName: 'Pres', value: null, unit: 'IN HG', units: ['IN HG', 'MB', 'HPA'], isInput: true },
    { id: 'vol', name: 'Vol', shortName: 'Vol', value: null, unit: 'US GAL', units: ['US GAL', 'IMP GAL', 'L', 'US QT', 'IMP QT'], isInput: true },
    { id: 'rate', name: 'Rate', shortName: 'Rate', value: null, unit: 'US GPH', units: ['US GPH', 'IMP GPH', 'LPH'], isInput: true },
    { id: 'wt', name: 'Wt', shortName: 'Wt', value: null, unit: 'LBS', units: ['LBS', 'KG'], isInput: true },
    { id: 'rocd', name: 'RoC/D', shortName: 'RoC/D', value: null, unit: 'FPM', units: ['FPM', 'M/S'], isInput: true },
    { id: 'aocd', name: 'AoC/D', shortName: 'AoC/D', value: null, unit: 'FT/NM', units: ['FT/NM', 'FT/SM', 'M/NM', 'M/KM'], isInput: true },
    { id: 'torq', name: 'Torq', shortName: 'Torq', value: null, unit: 'LB-IN', units: ['LB-IN', 'N-M', 'KG M'], isInput: true },
    { id: 'angle', name: 'Angle', shortName: 'Angle', value: null, unit: 'DMS', units: ['DMS', '°'], isInput: true },
  ]);
  const [convValue] = useState<number>(100);
  const [convFromUnit] = useState('KTS');
  const [convToUnit] = useState('MPH');
  const [convResult, setConvResult] = useState<number>(115.08);

  // Auto-Solve actively whenever inputs change
  const solveActiveEquation = useCallback(() => {
    if (mode === 'CONV' || (mode === 'FLT' && activeFltEq === 'unit_conv')) {
      const cat = activeConvCat || 'speed';
      const res = math.convertUnits(convValue, convFromUnit, convToUnit, cat);
      setConvResult(Math.round(res * 100) / 100);
    } else if (mode === 'FLT') {
      if (activeFltEq === 'wind_corr') {
        const getVal = (id: string) => {
          const f = windCorrFields.find(field => field.id === id);
          if (!f || f.value === null || f.value === undefined || f.value === '') return null;
          if (f.lineStatus !== 'entered') return null;
          const parsed = parseFloat(f.value as any);
          return isNaN(parsed) ? null : parsed;
        };

        const res = math.solveWindCorrection({
          gs: getVal('gs'),
          tas: getVal('tas'),
          tc: getVal('tc'),
          th: getVal('th'),
          ws: getVal('ws'),
          wd: getVal('wd'),
          gsUnit: windCorrFields.find(f => f.id === 'gs')?.unit,
          tasUnit: windCorrFields.find(f => f.id === 'tas')?.unit,
          wsUnit: windCorrFields.find(f => f.id === 'ws')?.unit,
        });

        setWindCorrFields(prev => prev.map(f => {
          if (f.lineStatus === 'entered') return f;
          if (res && res.solvedFields && res.solvedFields.includes(f.id as any)) {
            const solvedVal = (res as any)[f.id];
            return { ...f, value: solvedVal, lineStatus: 'calculated' as const };
          }
          return { ...f, value: null, lineStatus: undefined };
        }));
      } else if (activeFltEq === 'altitude') {
        const ialt = parseFloat(altitudeFields.find(f => f.id === 'ialt')?.value as any);
        const baro = parseFloat(altitudeFields.find(f => f.id === 'baro')?.value as any);
        const oat = parseFloat(altitudeFields.find(f => f.id === 'oat')?.value as any);
        const ialtUnit = altitudeFields.find(f => f.id === 'ialt')?.unit as any;
        const baroUnit = altitudeFields.find(f => f.id === 'baro')?.unit as any;
        const paltUnit = altitudeFields.find(f => f.id === 'palt')?.unit as any;
        const oatUnit = altitudeFields.find(f => f.id === 'oat')?.unit as any;
        const daltUnit = altitudeFields.find(f => f.id === 'dalt')?.unit as any;
        const res = (!isNaN(ialt) && !isNaN(baro))
          ? math.solveAltitude({ ialt, baro, oat: isNaN(oat) ? null : oat, ialtUnit, baroUnit, paltUnit, oatUnit, daltUnit })
          : null;
        if (res) {
          setAltitudeFields(prev => prev.map(f => {
            if (f.id === 'palt') return { ...f, value: res.palt };
            if (f.id === 'dalt') return { ...f, value: res.dalt };
            return f;
          }));
        } else {
          setAltitudeFields(prev => prev.map(f => !f.isInput ? { ...f, value: null } : f));
        }
      } else if (activeFltEq === 'airspeed') {
        const getVal = (id: string) => {
          const f = airspeedFields.find(field => field.id === id);
          if (!f || f.value === null || f.value === undefined || f.value === '') return null;
          // Only use values that were entered by the user
          if (f.lineStatus !== 'entered') return null;
          const num = parseFloat(f.value as any);
          return isNaN(num) ? null : num;
        };

        const res = math.solveAirspeed({
          tas: getVal('tas'),
          oat: getVal('oat'),
          mach: getVal('mach'),
          tat: getVal('tat'),
          cas: getVal('cas'),
          palt: getVal('palt'),
          tasUnit: airspeedFields.find(f => f.id === 'tas')?.unit,
          oatUnit: airspeedFields.find(f => f.id === 'oat')?.unit,
          tatUnit: airspeedFields.find(f => f.id === 'tat')?.unit,
          casUnit: airspeedFields.find(f => f.id === 'cas')?.unit,
          paltUnit: airspeedFields.find(f => f.id === 'palt')?.unit,
        });

        setAirspeedFields(prev => prev.map(f => {
          if (f.lineStatus === 'entered') return f;
          if (res && res.solvedFields && res.solvedFields.includes(f.id as any)) {
            return { ...f, value: (res as any)[f.id], lineStatus: 'calculated' };
          }
          return { ...f, value: null, lineStatus: undefined };
        }));
      } else if (activeFltEq === 'groundspeed') {
        const getVal = (id: string) => {
          const f = groundSpeedFields.find(field => field.id === id);
          if (!f || f.value === null || f.value === undefined || f.value === '') return null;
          if (f.lineStatus !== 'entered') return null;
          if (id === 'dur' && typeof f.value === 'string' && f.value.includes(':')) {
            return f.value;
          }
          const parsed = parseFloat(f.value as any);
          return isNaN(parsed) ? null : parsed;
        };

        const res = math.solveGroundSpeed({
          dist: getVal('dist') as number | null,
          dur: getVal('dur'),
          gs: getVal('gs') as number | null,
          distUnit: groundSpeedFields.find(f => f.id === 'dist')?.unit,
          durUnit: groundSpeedFields.find(f => f.id === 'dur')?.unit,
          gsUnit: groundSpeedFields.find(f => f.id === 'gs')?.unit,
        });

        setGroundSpeedFields(prev => prev.map(f => {
          if (f.lineStatus === 'entered') return f;
          if (res && res.solvedFields && res.solvedFields.includes(f.id as any)) {
            return { ...f, value: (res as any)[f.id], lineStatus: 'calculated' };
          }
          return { ...f, value: null, lineStatus: undefined };
        }));
      } else if (activeFltEq === 'fuel') {
        const getVal = (id: string) => {
          const f = fuelFields.find(field => field.id === id);
          if (!f || f.value === null || f.value === undefined || f.value === '') return null;
          if (f.lineStatus !== 'entered') return null;
          if (id === 'dur' && typeof f.value === 'string' && f.value.includes(':')) {
            return f.value;
          }
          const parsed = parseFloat(f.value as any);
          return isNaN(parsed) ? null : parsed;
        };

        const res = math.solveFuel({
          vol: getVal('vol') as number | null,
          dur: getVal('dur'),
          rateVol: getVal('rate_vol') as number | null,
          wt: getVal('wt') as number | null,
          rateWt: getVal('rate_wt') as number | null,
          fuelType: (fuelFields.find(f => f.id === 'type')?.value as string) || 'Av Gas',
          volUnit: fuelFields.find(f => f.id === 'vol')?.unit,
          durUnit: fuelFields.find(f => f.id === 'dur')?.unit,
          rateVolUnit: fuelFields.find(f => f.id === 'rate_vol')?.unit,
          wtUnit: fuelFields.find(f => f.id === 'wt')?.unit,
          rateWtUnit: fuelFields.find(f => f.id === 'rate_wt')?.unit,
        });

        setFuelFields(prev => prev.map(f => {
          if (f.id === 'type') return f;
          if (f.lineStatus === 'entered') return f;
          if (res && res.solvedFields && res.solvedFields.includes(f.id as any)) {
            return { ...f, value: (res as any)[f.id], lineStatus: 'calculated' };
          }
          return { ...f, value: null, lineStatus: undefined };
        }));
      } else if (activeFltEq === 'compass') {
        const thField = compassFields.find(f => f.id === 'th');
        const varField = compassFields.find(f => f.id === 'var');
        const devField = compassFields.find(f => f.id === 'dev');
        const chField = compassFields.find(f => f.id === 'ch');

        const getVal = (f?: CX3Field) => {
          if (!f || f.value === null || f.value === undefined || f.value === '') return null;
          const parsed = parseFloat(f.value as any);
          return isNaN(parsed) ? null : parsed;
        };

        const thVal = getVal(thField);
        const varVal = getVal(varField);
        const devVal = getVal(devField);
        const chVal = getVal(chField);

        const varUnit = varField?.unit || '°';
        const devUnit = devField?.unit || '°';

        let effectiveVar = varVal;
        if (varVal !== null) {
          if (varUnit === '°W') effectiveVar = Math.abs(varVal);
          else if (varUnit === '°E') effectiveVar = -Math.abs(varVal);
        }

        let effectiveDev = devVal;
        if (devVal !== null) {
          if (devUnit === '°W') effectiveDev = Math.abs(devVal);
          else if (devUnit === '°E') effectiveDev = -Math.abs(devVal);
        }

        const enteredFields: string[] = [];
        if (thField?.lineStatus === 'entered' && thVal !== null) enteredFields.push('th');
        if (varField?.lineStatus === 'entered' && varVal !== null) enteredFields.push('var');
        if (devField?.lineStatus === 'entered' && devVal !== null) enteredFields.push('dev');
        if (chField?.lineStatus === 'entered' && chVal !== null) enteredFields.push('ch');

        const res = math.solveCompassHeading({
          th: thVal,
          var: effectiveVar,
          dev: effectiveDev,
          ch: chVal,
          enteredFields,
        });

        if (res) {
          setCompassFields(prev => prev.map(f => {
            if (f.lineStatus === 'entered') return f;
            if (res.solvedFields && res.solvedFields.includes(f.id)) {
              let solvedVal = (res as any)[f.id];
              if (f.id === 'var' && solvedVal !== null) {
                if (f.unit === '°W') solvedVal = Math.abs(solvedVal);
                else if (f.unit === '°E') solvedVal = Math.abs(solvedVal);
              } else if (f.id === 'dev' && solvedVal !== null) {
                if (f.unit === '°W') solvedVal = Math.abs(solvedVal);
                else if (f.unit === '°E') solvedVal = Math.abs(solvedVal);
              }
              return { ...f, value: solvedVal, lineStatus: 'calculated' };
            }
            if (f.id === 'mh' && res.mh !== null) {
              return { ...f, value: res.mh, lineStatus: 'calculated' };
            }
            if (f.lineStatus === 'calculated') {
              return { ...f, value: null, lineStatus: undefined };
            }
            return f;
          }));
        }
      } else if (activeFltEq === 'wind_comp') {
        const getVal = (id: string) => {
          const f = windCompFields.find(field => field.id === id);
          if (!f || f.value === null || f.value === undefined || f.value === '') return null;
          const parsed = parseFloat(f.value as any);
          return isNaN(parsed) ? null : parsed;
        };

        const wsVal = getVal('ws');
        const wdVal = getVal('wd');
        const rwyVal = getVal('rwy');

        if (wsVal !== null && wdVal !== null && rwyVal !== null) {
          const wsUnit = windCompFields.find(f => f.id === 'ws')?.unit || 'KTS';
          const xwindUnit = windCompFields.find(f => f.id === 'xwind')?.unit || 'KTS';
          const hwindUnit = windCompFields.find(f => f.id === 'hwind')?.unit || 'KTS';

          const res = math.solveWindComponent({
            rwyHdg: rwyVal,
            wd: wdVal,
            ws: wsVal,
          });

          let xVal = res.crosswind;
          let hVal = res.headwind;
          if (wsUnit !== xwindUnit) {
            xVal = math.convertUnitFieldValue(xVal, wsUnit, xwindUnit, 'xwind') as number;
          }
          if (wsUnit !== hwindUnit) {
            hVal = math.convertUnitFieldValue(hVal, wsUnit, hwindUnit, 'hwind') as number;
          }

          setWindCompFields(prev => {
            const hasChanged = prev.some(f => {
              if (f.id === 'xwind') return f.value !== xVal || f.lineStatus !== 'calculated';
              if (f.id === 'hwind') return f.value !== hVal || f.lineStatus !== 'calculated';
              return false;
            });
            if (!hasChanged) return prev;
            return prev.map(f => {
              if (f.id === 'xwind') return { ...f, value: xVal, lineStatus: 'calculated' as const };
              if (f.id === 'hwind') return { ...f, value: hVal, lineStatus: 'calculated' as const };
              return f;
            });
          });
        } else {
          setWindCompFields(prev => {
            const needsReset = prev.some(f => (f.id === 'xwind' || f.id === 'hwind') && (f.value !== null || f.lineStatus !== undefined));
            if (!needsReset) return prev;
            return prev.map(f => {
              if (f.id === 'xwind' || f.id === 'hwind') {
                return { ...f, value: null, lineStatus: undefined };
              }
              return f;
            });
          });
        }
      } else if (activeFltEq === 'holding') {
        const turn = (holdingFields.find(f => f.id === 'turn')?.unit as any) || (holdingFields.find(f => f.id === 'turn')?.value as any) || 'Right';
        const getVal = (id: string) => {
          const f = holdingFields.find(field => field.id === id);
          if (!f || f.value === null || f.value === undefined || f.value === '') return null;
          if (f.lineStatus !== 'entered') return null;
          const parsed = parseFloat(f.value as any);
          return isNaN(parsed) ? null : parsed;
        };

        const res = math.solveHoldingPattern({
          turnDir: turn === 'Left' ? 'Left' : 'Right',
          head: getVal('head'),
          hold: getVal('hold'),
          inbound: getVal('inbound'),
        });

        setHoldingFields(prev => prev.map(f => {
          if (f.id === 'turn') {
            return { ...f, value: turn, unit: turn, lineStatus: 'entered' as const };
          }
          if (f.lineStatus === 'entered') return f;
          if (res && res.solvedFields && res.solvedFields.includes(f.id as any)) {
            const solvedVal = (res as any)[f.id];
            return { ...f, value: solvedVal, lineStatus: 'calculated' as const };
          }
          return { ...f, value: null, lineStatus: undefined };
        }));
      } else if (activeFltEq === 'descent') {
        const getVal = (id: string) => {
          const f = climbFields.find(field => field.id === id);
          if (!f || f.value === null || f.value === undefined || f.value === '') return null;
          if (f.lineStatus !== 'entered') return null;
          const parsed = parseFloat(f.value as any);
          return isNaN(parsed) ? null : parsed;
        };

        const res = math.solveClimbDescent({
          dist: getVal('dist'),
          desc: getVal('desc'),
          gs: getVal('gs'),
          roc: getVal('roc'),
          aoc: getVal('aoc'),
          rat: getVal('rat'),
          distUnit: climbFields.find(f => f.id === 'dist')?.unit,
          descUnit: climbFields.find(f => f.id === 'desc')?.unit,
          gsUnit: climbFields.find(f => f.id === 'gs')?.unit,
          rocUnit: climbFields.find(f => f.id === 'roc')?.unit,
          aocUnit: climbFields.find(f => f.id === 'aoc')?.unit,
        });

        setClimbFields(prev => prev.map(f => {
          if (f.lineStatus === 'entered') return f;
          if (res && res.solvedFields && res.solvedFields.includes(f.id as any)) {
            return { ...f, value: (res as any)[f.id], lineStatus: 'calculated' };
          }
          return { ...f, value: null, lineStatus: undefined };
        }));
      } else if (activeFltEq === 'glide') {
        const getVal = (id: string) => {
          const f = glideFields.find(field => field.id === id);
          if (!f || f.value === null || f.value === undefined || f.value === '') return null;
          if (f.lineStatus !== 'entered') return null;
          const parsed = parseFloat(f.value as any);
          return isNaN(parsed) ? null : parsed;
        };

        const res = math.solveGlide({
          rat: getVal('rat'),
          desc: getVal('desc'),
          dist: getVal('dist'),
          descUnit: glideFields.find(f => f.id === 'desc')?.unit,
          distUnit: glideFields.find(f => f.id === 'dist')?.unit,
        });

        setGlideFields(prev => prev.map(f => {
          if (f.lineStatus === 'entered') return f;
          if (res && res.solvedFields && res.solvedFields.includes(f.id as any)) {
            return { ...f, value: (res as any)[f.id], lineStatus: 'calculated' };
          }
          return { ...f, value: null, lineStatus: undefined };
        }));
      } else if (activeFltEq === 'cloud_base') {
        const oatVal = cloudBaseFields.find(f => f.id === 'oat')?.value;
        const dewpVal = cloudBaseFields.find(f => f.id === 'dewp')?.value;
        const aglVal = cloudBaseFields.find(f => f.id === 'agl')?.value;

        const oat = (oatVal !== null && oatVal !== undefined && oatVal !== '') ? parseFloat(oatVal as any) : null;
        const dewp = (dewpVal !== null && dewpVal !== undefined && dewpVal !== '') ? parseFloat(dewpVal as any) : null;
        const agl = (aglVal !== null && aglVal !== undefined && aglVal !== '') ? parseFloat(aglVal as any) : null;

        const oatUnit = cloudBaseFields.find(f => f.id === 'oat')?.unit;
        const dewpUnit = cloudBaseFields.find(f => f.id === 'dewp')?.unit;
        const aglUnit = cloudBaseFields.find(f => f.id === 'agl')?.unit;

        const res = math.solveCloudBase({
          oat: (oat !== null && !isNaN(oat)) ? oat : null,
          dewp: (dewp !== null && !isNaN(dewp)) ? dewp : null,
          agl: (agl !== null && !isNaN(agl)) ? agl : null,
          oatUnit,
          dewpUnit,
          aglUnit,
        });

        if (res && res.solvedField) {
          setCloudBaseFields(prev => prev.map(f => {
            if (f.id === res.solvedField) return { ...f, value: res[res.solvedField!], lineStatus: 'calculated' };
            return f;
          }));
        } else {
          setCloudBaseFields(prev => prev.map(f => {
            if (f.lineStatus === 'calculated') return { ...f, value: null, lineStatus: undefined };
            return f;
          }));
        }
      } else if (activeFltEq === 'std_atm') {
        const enteredField = stdAtmFields.find(f => f.lineStatus === 'entered');
        if (enteredField && enteredField.value !== null && enteredField.value !== '') {
          const num = parseFloat(enteredField.value as any);
          if (!isNaN(num)) {
            const altUnit = stdAtmFields.find(f => f.id === 'alt')?.unit;
            const baroUnit = stdAtmFields.find(f => f.id === 'baro')?.unit;
            const oatUnit = stdAtmFields.find(f => f.id === 'oat')?.unit;

            const res = math.solveStdAtmosphere({
              alt: enteredField.id === 'alt' ? num : null,
              baro: enteredField.id === 'baro' ? num : null,
              oat: enteredField.id === 'oat' ? num : null,
              altUnit,
              baroUnit,
              oatUnit,
            });

            if (res && res.solvedFields && res.solvedFields.length > 0) {
              setStdAtmFields(prev => prev.map(f => {
                if (f.id === enteredField.id) return f;
                if (res.solvedFields!.includes(f.id as any)) {
                  return { ...f, value: (res as any)[f.id], lineStatus: 'calculated' };
                }
                return f;
              }));
              return;
            }
          }
        }
        setStdAtmFields(prev => prev.map(f => {
          if (f.lineStatus === 'calculated') return { ...f, value: null, lineStatus: undefined };
          return f;
        }));
      } else if (activeFltEq === 'eta') {
        const depart = etaFields.find(f => f.id === 'depart')?.value as string;
        const dur = etaFields.find(f => f.id === 'dur')?.value as string;
        const departSec = math.parseTimeToSeconds(depart || '00:00:00');
        const durSec = math.parseTimeToSeconds(dur || '00:00:00');
        const etaSec = (departSec + durSec) % (24 * 3600);
        setEtaFields(prev => prev.map(f => {
          if (f.id === 'eta') return { ...f, value: math.formatTimeHMS(etaSec) };
          return f;
        }));
      } else if (activeFltEq === 'to_from') {
        const fromField = toFromFields.find(f => f.id === 'from');
        const toField = toFromFields.find(f => f.id === 'to');
        if (fromField?.lineStatus === 'entered' && fromField.value !== null && fromField.value !== '') {
          const fromVal = parseFloat(fromField.value as any);
          if (!isNaN(fromVal)) {
            const opp = ((fromVal + 180) % 360);
            const oppVal = Math.round(opp * 10) / 10;
            setToFromFields(prev => [
              { ...prev[0], lineStatus: 'entered' },
              { ...prev[1], value: oppVal, lineStatus: 'calculated' },
            ]);
          }
        } else if (toField?.lineStatus === 'entered' && toField.value !== null && toField.value !== '') {
          const toVal = parseFloat(toField.value as any);
          if (!isNaN(toVal)) {
            const opp = ((toVal + 180) % 360);
            const oppVal = Math.round(opp * 10) / 10;
            setToFromFields(prev => [
              { ...prev[0], value: oppVal, lineStatus: 'calculated' },
              { ...prev[1], lineStatus: 'entered' },
            ]);
          }
        }
      } else if (activeFltEq === 'rhumb_line') {
        const getVal = (id: string) => {
          const f = rhumbLineFields.find(field => field.id === id);
          if (!f || f.value === null || f.value === undefined || f.value === '') return null;
          if (f.lineStatus !== 'entered') return null;
          if (f.unit === 'DMS' && typeof f.value === 'string' && f.value.includes(':')) {
            return math.parseDms(f.value);
          }
          const parsed = parseFloat(f.value as any);
          return isNaN(parsed) ? null : parsed;
        };

        const res = math.solveRhumbLine({
          lat1: getVal('lat_a'),
          lon1: getVal('lon_a'),
          lat2: getVal('lat_b'),
          lon2: getVal('lon_b'),
          tc: getVal('tc'),
          dist: getVal('dist'),
          distUnit: rhumbLineFields.find(f => f.id === 'dist')?.unit || 'NM',
        });

        setRhumbLineFields(prev => prev.map(f => {
          if (f.lineStatus === 'entered') return f;
          if (res && res.solvedFields && res.solvedFields.includes(f.id as any)) {
            let solvedVal = (res as any)[f.id];
            if (f.unit === 'DMS' && typeof solvedVal === 'number') {
              solvedVal = math.formatDms(solvedVal);
            }
            return { ...f, value: solvedVal, lineStatus: 'calculated' as const };
          }
          return { ...f, value: null, lineStatus: undefined };
        }));
      }
    } else if (mode === 'WB') {
      const res = math.solveWeightBalance(wbStations);
      setWbTotalWeight(res.totalWeight);
      setWbTotalMoment(res.totalMoment);
      setWbCG(res.cg);
    }
  }, [
    mode, activeFltEq, activeConvCat, wbStations, convValue, convFromUnit, convToUnit,
    windCorrFields, altitudeFields, airspeedFields, groundSpeedFields, fuelFields,
    compassFields, windCompFields, holdingFields, climbFields, glideFields,
    cloudBaseFields, stdAtmFields, etaFields, toFromFields, rhumbLineFields
  ]);

  // Ref to latest solveActiveEquation to decouple mode-change effect from function reference changes
  const solveActiveEquationRef = useRef(solveActiveEquation);
  useEffect(() => {
    solveActiveEquationRef.current = solveActiveEquation;
  });

  // Run solve on initial or mode change
  useEffect(() => {
    solveActiveEquationRef.current();
  }, [mode, activeFltEq]);

  // Current active fields list
  const getActiveFields = useCallback((): CX3Field[] => {
    if (mode === 'CONV' || (mode === 'FLT' && activeFltEq === 'unit_conv')) {
      return unitConvFields;
    }
    if (mode !== 'FLT' || !activeFltEq) return [];
    switch (activeFltEq) {
      case 'wind_corr': return windCorrFields;
      case 'altitude': return altitudeFields;
      case 'airspeed': return airspeedFields;
      case 'groundspeed': return groundSpeedFields;
      case 'fuel': return fuelFields;
      case 'compass': return compassFields;
      case 'wind_comp': return windCompFields;
      case 'holding': return holdingFields;
      case 'descent': return climbFields;
      case 'glide': return glideFields;
      case 'cloud_base': return cloudBaseFields;
      case 'std_atm': return stdAtmFields;
      case 'eta': return etaFields;
      case 'to_from': return toFromFields;
      case 'rhumb_line': return rhumbLineFields;
      default: return [];
    }
  }, [
    mode, activeFltEq, unitConvFields, windCorrFields, altitudeFields, airspeedFields,
    groundSpeedFields, fuelFields, compassFields, windCompFields,
    holdingFields, climbFields, glideFields, cloudBaseFields,
    stdAtmFields, etaFields, toFromFields, rhumbLineFields
  ]);

  // Update active fields setter
  const updateActiveField = useCallback((fieldId: string, newValue: any) => {
    const updater = (prev: CX3Field[]) => prev.map(f => f.id === fieldId ? { ...f, value: newValue } : f);
    if (mode === 'CONV' || (mode === 'FLT' && activeFltEq === 'unit_conv')) {
      setUnitConvFields(updater);
      return;
    }
    if (!activeFltEq) return;
    switch (activeFltEq) {
      case 'wind_corr': setWindCorrFields(updater); break;
      case 'altitude': setAltitudeFields(updater); break;
      case 'airspeed': setAirspeedFields(updater); break;
      case 'groundspeed': setGroundSpeedFields(updater); break;
      case 'fuel': setFuelFields(updater); break;
      case 'compass': setCompassFields(updater); break;
      case 'wind_comp': setWindCompFields(updater); break;
      case 'holding': setHoldingFields(updater); break;
      case 'descent': setClimbFields(updater); break;
      case 'glide': setGlideFields(updater); break;
      case 'cloud_base': setCloudBaseFields(updater); break;
      case 'std_atm': setStdAtmFields(updater); break;
      case 'eta': setEtaFields(updater); break;
      case 'to_from': setToFromFields(updater); break;
      case 'rhumb_line': setRhumbLineFields(updater); break;
    }
  }, [mode, activeFltEq]);

  // Safe arithmetic evaluator without eval or Function constructor (strictly CSP-compliant)
  const safeEvaluateMath = (expr: string): number => {
    const cleaned = expr.replace(/×/g, '*').replace(/÷/g, '/');
    const tokens = cleaned.match(/(\d+\.?\d*|[+\-*/()])/g);
    if (!tokens || tokens.length === 0) throw new Error('Empty expression');

    let pos = 0;

    const parsePrimary = (): number => {
      if (pos >= tokens.length) throw new Error('Unexpected end of expression');
      const token = tokens[pos++];
      if (token === '(') {
        const val = parseAddSub();
        if (pos >= tokens.length || tokens[pos++] !== ')') throw new Error('Mismatched parenthesis');
        return val;
      }
      if (token === '-') return -parsePrimary();
      if (token === '+') return parsePrimary();
      const num = parseFloat(token);
      if (isNaN(num)) throw new Error(`Invalid token: ${token}`);
      return num;
    };

    const parseMulDiv = (): number => {
      let left = parsePrimary();
      while (pos < tokens.length) {
        const op = tokens[pos];
        if (op === '*' || op === '/') {
          pos++;
          const right = parsePrimary();
          left = op === '*' ? left * right : left / (right !== 0 ? right : 1);
        } else {
          break;
        }
      }
      return left;
    };

    const parseAddSub = (): number => {
      let left = parseMulDiv();
      while (pos < tokens.length) {
        const op = tokens[pos];
        if (op === '+' || op === '-') {
          pos++;
          const right = parseMulDiv();
          left = op === '+' ? left + right : left - right;
        } else {
          break;
        }
      }
      return left;
    };

    const result = parseAddSub();
    return result;
  };

  // Standard Calculator Expression solver
  const handleCalcOperation = useCallback((op: string) => {
    const curVal = parseFloat(calcDisplay);
    if (op === 'sqrt') {
      if (curVal >= 0) {
        const res = Math.sqrt(curVal);
        setCalcDisplay(res.toString());
        setCalcHistory(prev => [{ expr: `√(${curVal})`, result: res.toString() }, ...prev.slice(0, 4)]);
      }
      return;
    }
    if (op === '=') {
      try {
        const fullExpr = calcFormula + calcDisplay;
        const evaluated = safeEvaluateMath(fullExpr);
        const resStr = Math.round(evaluated * 10000) / 10000;
        setCalcDisplay(resStr.toString());
        setCalcHistory(prev => [{ expr: fullExpr, result: resStr.toString() }, ...prev.slice(0, 4)]);
        setCalcFormula('');
      } catch {
        setCalcDisplay('Error');
      }
      return;
    }
    // Operator (+, -, *, /)
    setCalcFormula(prev => prev + calcDisplay + ' ' + op + ' ');
    setCalcDisplay('0');
  }, [calcDisplay, calcFormula]);

  // Commit typed input buffer to active field
  const commitCurrentInput = useCallback(() => {
    if (!isEditing || inputBuffer === '') return;

    if (mode === 'CONV' || (mode === 'FLT' && activeFltEq === 'unit_conv')) {
      const current = unitConvFields[selectedRowIndex];
      if (current) {
        if (current.id === 'dur') {
          if (current.unit === 'HMS') {
            const hms = inputBuffer.includes(':') ? inputBuffer : math.formatTimeHMS((parseFloat(inputBuffer) || 0) * 3600);
            updateActiveField(current.id, hms);
          } else {
            const num = parseFloat(inputBuffer);
            updateActiveField(current.id, isNaN(num) ? inputBuffer : num);
          }
        } else if (current.id === 'angle') {
          if (current.unit === 'DMS') {
            const dms = inputBuffer.includes(':') ? inputBuffer : math.formatDms(parseFloat(inputBuffer) || 0);
            updateActiveField(current.id, dms);
          } else {
            const num = parseFloat(inputBuffer);
            updateActiveField(current.id, isNaN(num) ? null : num);
          }
        } else {
          const num = parseFloat(inputBuffer);
          if (!isNaN(num)) {
            updateActiveField(current.id, num);
          }
        }
      }
    } else if (mode === 'FLT' && activeFltEq === 'cloud_base') {
      const num = parseFloat(inputBuffer);
      if (!isNaN(num)) {
        const current = cloudBaseFields[selectedRowIndex];
        if (current) {
          const updatedWithInput = cloudBaseFields.map((f, idx) => {
            if (idx === selectedRowIndex) {
              return { ...f, value: num, lineStatus: 'entered' as const };
            }
            return f;
          });
          const oatVal = updatedWithInput.find(f => f.id === 'oat')?.value;
          const dewpVal = updatedWithInput.find(f => f.id === 'dewp')?.value;
          const aglVal = updatedWithInput.find(f => f.id === 'agl')?.value;

          const oat = (oatVal !== null && oatVal !== undefined && oatVal !== '') ? parseFloat(oatVal as any) : null;
          const dewp = (dewpVal !== null && dewpVal !== undefined && dewpVal !== '') ? parseFloat(dewpVal as any) : null;
          const agl = (aglVal !== null && aglVal !== undefined && aglVal !== '') ? parseFloat(aglVal as any) : null;

          const oatUnit = updatedWithInput.find(f => f.id === 'oat')?.unit;
          const dewpUnit = updatedWithInput.find(f => f.id === 'dewp')?.unit;
          const aglUnit = updatedWithInput.find(f => f.id === 'agl')?.unit;

          const res = math.solveCloudBase({
            oat: (oat !== null && !isNaN(oat)) ? oat : null,
            dewp: (dewp !== null && !isNaN(dewp)) ? dewp : null,
            agl: (agl !== null && !isNaN(agl)) ? agl : null,
            oatUnit,
            dewpUnit,
            aglUnit,
          });

          const finalFields = updatedWithInput.map(f => {
            if (res && res.solvedField === f.id) {
              return { ...f, value: res[res.solvedField], lineStatus: 'calculated' as const };
            }
            if (!res && f.lineStatus === 'calculated') {
              return { ...f, value: null, lineStatus: undefined };
            }
            return f;
          });

          setCloudBaseFields(finalFields);
        }
      }
    } else if (mode === 'FLT' && activeFltEq === 'std_atm') {
      const num = parseFloat(inputBuffer);
      if (!isNaN(num)) {
        const current = stdAtmFields[selectedRowIndex];
        if (current) {
          const altUnit = stdAtmFields.find(f => f.id === 'alt')?.unit;
          const baroUnit = stdAtmFields.find(f => f.id === 'baro')?.unit;
          const oatUnit = stdAtmFields.find(f => f.id === 'oat')?.unit;

          const res = math.solveStdAtmosphere({
            alt: current.id === 'alt' ? num : null,
            baro: current.id === 'baro' ? num : null,
            oat: current.id === 'oat' ? num : null,
            altUnit,
            baroUnit,
            oatUnit,
          });

          const finalFields = stdAtmFields.map(f => {
            if (f.id === current.id) {
              return { ...f, value: num, lineStatus: 'entered' as const };
            }
            if (res && res.solvedFields && res.solvedFields.includes(f.id as any)) {
              return { ...f, value: (res as any)[f.id], lineStatus: 'calculated' as const };
            }
            return { ...f, value: null, lineStatus: undefined };
          });

          setStdAtmFields(finalFields);
        }
      }
    } else if (mode === 'FLT' && activeFltEq === 'airspeed') {
      const num = parseFloat(inputBuffer);
      if (!isNaN(num)) {
        const current = airspeedFields[selectedRowIndex];
        if (current) {
          const updatedWithInput = airspeedFields.map((f, idx) => {
            if (idx === selectedRowIndex) {
              return { ...f, value: num, lineStatus: 'entered' as const };
            }
            return f;
          });

          const getVal = (id: string) => {
            const f = updatedWithInput.find(field => field.id === id);
            if (!f || f.value === null || f.value === undefined || f.value === '') return null;
            if (f.lineStatus !== 'entered') return null;
            const parsed = parseFloat(f.value as any);
            return isNaN(parsed) ? null : parsed;
          };

          const res = math.solveAirspeed({
            tas: getVal('tas'),
            oat: getVal('oat'),
            mach: getVal('mach'),
            tat: getVal('tat'),
            cas: getVal('cas'),
            palt: getVal('palt'),
            tasUnit: updatedWithInput.find(f => f.id === 'tas')?.unit,
            oatUnit: updatedWithInput.find(f => f.id === 'oat')?.unit,
            tatUnit: updatedWithInput.find(f => f.id === 'tat')?.unit,
            casUnit: updatedWithInput.find(f => f.id === 'cas')?.unit,
            paltUnit: updatedWithInput.find(f => f.id === 'palt')?.unit,
          });

          const finalFields = updatedWithInput.map(f => {
            if (f.id === current.id) {
              return { ...f, value: num, lineStatus: 'entered' as const };
            }
            if (f.lineStatus === 'entered' && f.value !== null) {
              return f;
            }
            if (res && res.solvedFields && res.solvedFields.includes(f.id as any)) {
              return { ...f, value: (res as any)[f.id], lineStatus: 'calculated' as const };
            }
            return { ...f, value: null, lineStatus: undefined };
          });

          setAirspeedFields(finalFields);
        }
      }
    } else if (mode === 'FLT' && activeFltEq === 'fuel') {
      const current = fuelFields[selectedRowIndex];
      if (current) {
        let valToStore: any = null;
        if (current.id === 'type') {
          valToStore = inputBuffer || current.value;
        } else if (current.type === 'time' && inputBuffer.includes(':')) {
          valToStore = inputBuffer;
        } else {
          const num = parseFloat(inputBuffer);
          if (!isNaN(num)) valToStore = num;
          else valToStore = inputBuffer;
        }

        if (valToStore !== null) {
          const updatedWithInput = fuelFields.map((f, idx) => {
            if (idx === selectedRowIndex) {
              return { ...f, value: valToStore, lineStatus: 'entered' as const };
            }
            if (f.lineStatus === 'calculated') {
              return { ...f, value: null, lineStatus: undefined };
            }
            return f;
          });

          const getVal = (id: string) => {
            const f = updatedWithInput.find(field => field.id === id);
            if (!f || f.value === null || f.value === undefined || f.value === '') return null;
            if (f.lineStatus !== 'entered') return null;
            if (id === 'dur' && typeof f.value === 'string' && f.value.includes(':')) {
              return f.value;
            }
            const parsed = parseFloat(f.value as any);
            return isNaN(parsed) ? null : parsed;
          };

          const res = math.solveFuel({
            vol: getVal('vol') as any,
            dur: getVal('dur'),
            rateVol: getVal('rate_vol') as any,
            wt: getVal('wt') as any,
            rateWt: getVal('rate_wt') as any,
            fuelType: (updatedWithInput.find(f => f.id === 'type')?.value as string) || 'Av Gas',
            volUnit: updatedWithInput.find(f => f.id === 'vol')?.unit,
            durUnit: updatedWithInput.find(f => f.id === 'dur')?.unit,
            rateVolUnit: updatedWithInput.find(f => f.id === 'rate_vol')?.unit,
            wtUnit: updatedWithInput.find(f => f.id === 'wt')?.unit,
            rateWtUnit: updatedWithInput.find(f => f.id === 'rate_wt')?.unit,
          });

          const finalFields = updatedWithInput.map(f => {
            if (f.id === current.id) {
              return { ...f, value: valToStore, lineStatus: 'entered' as const };
            }
            if (f.id === 'type') {
              return f;
            }
            if (f.lineStatus === 'entered' && f.value !== null) {
              return f;
            }
            if (res && res.solvedFields && res.solvedFields.includes(f.id as any)) {
              return { ...f, value: (res as any)[f.id], lineStatus: 'calculated' as const };
            }
            return { ...f, value: null, lineStatus: undefined };
          });

          setFuelFields(finalFields);
        }
      }
    } else if (mode === 'FLT' && activeFltEq === 'groundspeed') {
      const current = groundSpeedFields[selectedRowIndex];
      if (current) {
        let valToStore: any = null;
        if (current.type === 'time' && inputBuffer.includes(':')) {
          valToStore = inputBuffer;
        } else {
          const num = parseFloat(inputBuffer);
          if (!isNaN(num)) valToStore = num;
          else valToStore = inputBuffer;
        }

        if (valToStore !== null) {
          const updatedWithInput = groundSpeedFields.map((f, idx) => {
            if (idx === selectedRowIndex) {
              return { ...f, value: valToStore, lineStatus: 'entered' as const };
            }
            if (f.lineStatus === 'calculated') {
              return { ...f, value: null, lineStatus: undefined };
            }
            return f;
          });

          const getVal = (id: string) => {
            const f = updatedWithInput.find(field => field.id === id);
            if (!f || f.value === null || f.value === undefined || f.value === '') return null;
            if (f.lineStatus !== 'entered') return null;
            if (id === 'dur' && typeof f.value === 'string' && f.value.includes(':')) {
              return f.value;
            }
            const parsed = parseFloat(f.value as any);
            return isNaN(parsed) ? null : parsed;
          };

          const res = math.solveGroundSpeed({
            dist: getVal('dist') as any,
            dur: getVal('dur'),
            gs: getVal('gs') as any,
            distUnit: updatedWithInput.find(f => f.id === 'dist')?.unit,
            durUnit: updatedWithInput.find(f => f.id === 'dur')?.unit,
            gsUnit: updatedWithInput.find(f => f.id === 'gs')?.unit,
          });

          const finalFields = updatedWithInput.map(f => {
            if (f.id === current.id) {
              return { ...f, value: valToStore, lineStatus: 'entered' as const };
            }
            if (f.lineStatus === 'entered' && f.value !== null) {
              return f;
            }
            if (res && res.solvedFields && res.solvedFields.includes(f.id as any)) {
              return { ...f, value: (res as any)[f.id], lineStatus: 'calculated' as const };
            }
            return { ...f, value: null, lineStatus: undefined };
          });

          setGroundSpeedFields(finalFields);
        }
      }
    } else if (mode === 'FLT' && activeFltEq === 'glide') {
      const current = glideFields[selectedRowIndex];
      if (current) {
        const num = parseFloat(inputBuffer);
        if (!isNaN(num)) {
          const updatedWithInput = glideFields.map((f, idx) => {
            if (idx === selectedRowIndex) {
              return { ...f, value: num, lineStatus: 'entered' as const };
            }
            if (f.lineStatus === 'calculated') {
              return { ...f, value: null, lineStatus: undefined };
            }
            return f;
          });

          const getVal = (id: string) => {
            const f = updatedWithInput.find(field => field.id === id);
            if (!f || f.value === null || f.value === undefined || f.value === '') return null;
            if (f.lineStatus !== 'entered') return null;
            const parsed = parseFloat(f.value as any);
            return isNaN(parsed) ? null : parsed;
          };

          const res = math.solveGlide({
            rat: getVal('rat'),
            desc: getVal('desc'),
            dist: getVal('dist'),
            descUnit: updatedWithInput.find(f => f.id === 'desc')?.unit,
            distUnit: updatedWithInput.find(f => f.id === 'dist')?.unit,
          });

          const finalFields = updatedWithInput.map(f => {
            if (f.id === current.id) {
              return { ...f, value: num, lineStatus: 'entered' as const };
            }
            if (f.lineStatus === 'entered' && f.value !== null) {
              return f;
            }
            if (res && res.solvedFields && res.solvedFields.includes(f.id as any)) {
              return { ...f, value: (res as any)[f.id], lineStatus: 'calculated' as const };
            }
            return { ...f, value: null, lineStatus: undefined };
          });

          setGlideFields(finalFields);
        }
      }
    } else if (mode === 'FLT' && activeFltEq === 'descent') {
      const current = climbFields[selectedRowIndex];
      if (current) {
        const num = parseFloat(inputBuffer);
        if (!isNaN(num)) {
          const updatedWithInput = climbFields.map((f, idx) => {
            if (idx === selectedRowIndex) {
              return { ...f, value: num, lineStatus: 'entered' as const };
            }
            if (f.lineStatus === 'calculated') {
              return { ...f, value: null, lineStatus: undefined };
            }
            return f;
          });

          const getVal = (id: string) => {
            const f = updatedWithInput.find(field => field.id === id);
            if (!f || f.value === null || f.value === undefined || f.value === '') return null;
            if (f.lineStatus !== 'entered') return null;
            const parsed = parseFloat(f.value as any);
            return isNaN(parsed) ? null : parsed;
          };

          const res = math.solveClimbDescent({
            dist: getVal('dist'),
            desc: getVal('desc'),
            gs: getVal('gs'),
            roc: getVal('roc'),
            aoc: getVal('aoc'),
            rat: getVal('rat'),
            distUnit: updatedWithInput.find(f => f.id === 'dist')?.unit,
            descUnit: updatedWithInput.find(f => f.id === 'desc')?.unit,
            gsUnit: updatedWithInput.find(f => f.id === 'gs')?.unit,
            rocUnit: updatedWithInput.find(f => f.id === 'roc')?.unit,
            aocUnit: updatedWithInput.find(f => f.id === 'aoc')?.unit,
          });

          const finalFields = updatedWithInput.map(f => {
            if (f.id === current.id) {
              return { ...f, value: num, lineStatus: 'entered' as const };
            }
            if (f.lineStatus === 'entered' && f.value !== null) {
              return f;
            }
            if (res && res.solvedFields && res.solvedFields.includes(f.id as any)) {
              return { ...f, value: (res as any)[f.id], lineStatus: 'calculated' as const };
            }
            return { ...f, value: null, lineStatus: undefined };
          });

          setClimbFields(finalFields);
        }
      }
    } else if (mode === 'FLT' && activeFltEq === 'wind_comp') {
        const current = windCompFields[selectedRowIndex];
        if (!current || current.isOutput || current.isInput === false) return;

        const num = parseFloat(inputBuffer);
        if (isNaN(num)) return;

        const updatedWithInput = windCompFields.map((f, idx) => {
          if (idx === selectedRowIndex) {
            return { ...f, value: num, lineStatus: 'entered' as const };
          }
          return f;
        });

        const getVal = (id: string) => {
          const f = updatedWithInput.find(field => field.id === id);
          if (!f || f.value === null || f.value === undefined || f.value === '') return null;
          const parsed = parseFloat(f.value as any);
          return isNaN(parsed) ? null : parsed;
        };

        const wsVal = getVal('ws');
        const wdVal = getVal('wd');
        const rwyVal = getVal('rwy');

        if (wsVal !== null && wdVal !== null && rwyVal !== null) {
          const wsUnit = updatedWithInput.find(f => f.id === 'ws')?.unit || 'KTS';
          const xwindUnit = updatedWithInput.find(f => f.id === 'xwind')?.unit || 'KTS';
          const hwindUnit = updatedWithInput.find(f => f.id === 'hwind')?.unit || 'KTS';

          const res = math.solveWindComponent({
            rwyHdg: rwyVal,
            wd: wdVal,
            ws: wsVal,
          });

          let xVal = res.crosswind;
          let hVal = res.headwind;
          if (wsUnit !== xwindUnit) {
            xVal = math.convertUnitFieldValue(xVal, wsUnit, xwindUnit, 'xwind') as number;
          }
          if (wsUnit !== hwindUnit) {
            hVal = math.convertUnitFieldValue(hVal, wsUnit, hwindUnit, 'hwind') as number;
          }

          setWindCompFields(updatedWithInput.map(f => {
            if (f.id === 'xwind') return { ...f, value: xVal, lineStatus: 'calculated' as const };
            if (f.id === 'hwind') return { ...f, value: hVal, lineStatus: 'calculated' as const };
            return f;
          }));
        } else {
          setWindCompFields(updatedWithInput.map(f => {
            if (f.id === 'xwind' || f.id === 'hwind') {
              return { ...f, value: null, lineStatus: undefined };
            }
            return f;
          }));
        }
      } else if (mode === 'FLT' && activeFltEq === 'compass') {
        const current = compassFields[selectedRowIndex];
        if (current && current.id !== 'mh' && !current.isOutput && current.isInput !== false) {
          const num = parseFloat(inputBuffer);
          if (!isNaN(num)) {
            const updatedWithInput = compassFields.map((f, idx) => {
              if (idx === selectedRowIndex) {
                return { ...f, value: num, lineStatus: 'entered' as const };
              }
              return f;
            });

            const thField = updatedWithInput.find(f => f.id === 'th');
            const varField = updatedWithInput.find(f => f.id === 'var');
            const devField = updatedWithInput.find(f => f.id === 'dev');
            const chField = updatedWithInput.find(f => f.id === 'ch');

            const getVal = (f?: CX3Field) => {
              if (!f || f.value === null || f.value === undefined || f.value === '') return null;
              const parsed = parseFloat(f.value as any);
              return isNaN(parsed) ? null : parsed;
            };

            const thVal = getVal(thField);
            const varVal = getVal(varField);
            const devVal = getVal(devField);
            const chVal = getVal(chField);

            const varUnit = varField?.unit || '°';
            const devUnit = devField?.unit || '°';

            let effectiveVar = varVal;
            if (varVal !== null) {
              if (varUnit === '°W') effectiveVar = Math.abs(varVal);
              else if (varUnit === '°E') effectiveVar = -Math.abs(varVal);
            }

            let effectiveDev = devVal;
            if (devVal !== null) {
              if (devUnit === '°W') effectiveDev = Math.abs(devVal);
              else if (devUnit === '°E') effectiveDev = -Math.abs(devVal);
            }

            const enteredFields: string[] = [];
            if (thField?.lineStatus === 'entered' && thVal !== null) enteredFields.push('th');
            if (varField?.lineStatus === 'entered' && varVal !== null) enteredFields.push('var');
            if (devField?.lineStatus === 'entered' && devVal !== null) enteredFields.push('dev');
            if (chField?.lineStatus === 'entered' && chVal !== null) enteredFields.push('ch');

            const res = math.solveCompassHeading({
              th: thVal,
              var: effectiveVar,
              dev: effectiveDev,
              ch: chVal,
              enteredFields,
            });

            const finalFields = updatedWithInput.map(f => {
              if (f.lineStatus === 'entered') return f;
              if (res && res.solvedFields && res.solvedFields.includes(f.id)) {
                let solvedVal = (res as any)[f.id];
                if (f.id === 'var' && solvedVal !== null) {
                  if (f.unit === '°W') solvedVal = Math.abs(solvedVal);
                  else if (f.unit === '°E') solvedVal = Math.abs(solvedVal);
                } else if (f.id === 'dev' && solvedVal !== null) {
                  if (f.unit === '°W') solvedVal = Math.abs(solvedVal);
                  else if (f.unit === '°E') solvedVal = Math.abs(solvedVal);
                }
                return { ...f, value: solvedVal, lineStatus: 'calculated' as const };
              }
              if (f.id === 'mh' && res && res.mh !== null) {
                return { ...f, value: res.mh, lineStatus: 'calculated' as const };
              }
              if (f.lineStatus === 'calculated') {
                return { ...f, value: null, lineStatus: undefined };
              }
              return f;
            });

            setCompassFields(finalFields);
          }
        }
      } else if (mode === 'FLT' && activeFltEq === 'wind_corr') {
        const current = windCorrFields[selectedRowIndex];
        if (current && !current.isOutput && current.isInput !== false && !current.readOnly) {
          const num = parseFloat(inputBuffer);
          if (!isNaN(num)) {
            const updatedWithInput = windCorrFields.map((f, idx) => {
              if (idx === selectedRowIndex) {
                return { ...f, value: num, lineStatus: 'entered' as const };
              }
              return f;
            });

            const getVal = (id: string) => {
              const f = updatedWithInput.find(field => field.id === id);
              if (!f || f.value === null || f.value === undefined || f.value === '') return null;
              if (f.lineStatus !== 'entered') return null;
              const parsed = parseFloat(f.value as any);
              return isNaN(parsed) ? null : parsed;
            };

            const res = math.solveWindCorrection({
              gs: getVal('gs'),
              tas: getVal('tas'),
              tc: getVal('tc'),
              th: getVal('th'),
              ws: getVal('ws'),
              wd: getVal('wd'),
              gsUnit: updatedWithInput.find(f => f.id === 'gs')?.unit,
              tasUnit: updatedWithInput.find(f => f.id === 'tas')?.unit,
              wsUnit: updatedWithInput.find(f => f.id === 'ws')?.unit,
            });

            const finalFields = updatedWithInput.map(f => {
              if (f.lineStatus === 'entered') return f;
              if (res && res.solvedFields && res.solvedFields.includes(f.id as any)) {
                const solvedVal = (res as any)[f.id];
                return { ...f, value: solvedVal, lineStatus: 'calculated' as const };
              }
              return { ...f, value: null, lineStatus: undefined };
            });

            setWindCorrFields(finalFields);
          }
        }
      } else if (mode === 'FLT' && activeFltEq === 'to_from') {
        const num = parseFloat(inputBuffer);
        if (!isNaN(num)) {
          const val = ((num % 360) + 360) % 360;
          const currentField = toFromFields[selectedRowIndex];
          if (currentField) {
            const opp = ((val + 180) % 360);
            const oppVal = Math.round(opp * 10) / 10;
            if (currentField.id === 'from') {
              setToFromFields([
                { ...toFromFields[0], value: val, lineStatus: 'entered' },
                { ...toFromFields[1], value: oppVal, lineStatus: 'calculated' },
              ]);
            } else if (currentField.id === 'to') {
              setToFromFields([
                { ...toFromFields[0], value: oppVal, lineStatus: 'calculated' },
                { ...toFromFields[1], value: val, lineStatus: 'entered' },
              ]);
            }
          }
        }
      } else if (mode === 'FLT' && activeFltEq === 'holding') {
        const current = holdingFields[selectedRowIndex];
        if (current && current.id === 'turn') {
          // Toggle Turn Dir on Enter
          const nextTurn = current.unit === 'Left' ? 'Right' : 'Left';
          setHoldingFields(prev => {
            const updated = prev.map((f, idx) => idx === 0 ? { ...f, value: nextTurn, unit: nextTurn, lineStatus: 'entered' as const } : f);
            const getVal = (id: string) => {
              const f = updated.find(field => field.id === id);
              if (!f || f.value === null || f.value === undefined || f.value === '') return null;
              if (f.lineStatus !== 'entered') return null;
              const parsed = parseFloat(f.value as any);
              return isNaN(parsed) ? null : parsed;
            };
            const res = math.solveHoldingPattern({
              turnDir: nextTurn,
              head: getVal('head'),
              hold: getVal('hold'),
              inbound: getVal('inbound'),
            });
            return updated.map(f => {
              if (f.id === 'turn' || f.lineStatus === 'entered') return f;
              if (res && res.solvedFields && res.solvedFields.includes(f.id as any)) {
                return { ...f, value: (res as any)[f.id], lineStatus: 'calculated' as const };
              }
              return { ...f, value: null, lineStatus: undefined };
            });
          });
        } else if (current && !current.isOutput && current.isInput !== false && !current.readOnly && current.type !== 'select') {
          const rawNum = parseFloat(inputBuffer);
          if (!isNaN(rawNum)) {
            const num = ((rawNum % 360) + 360) % 360;
            const updatedWithInput = holdingFields.map((f, idx) => {
              if (idx === selectedRowIndex) {
                return { ...f, value: num, lineStatus: 'entered' as const };
              }
              // If entering hold, reciprocal inbound becomes calculated
              if (current.id === 'hold' && f.id === 'inbound') {
                return { ...f, lineStatus: 'calculated' as const };
              }
              // If entering inbound, reciprocal hold becomes calculated
              if (current.id === 'inbound' && f.id === 'hold') {
                return { ...f, lineStatus: 'calculated' as const };
              }
              return f;
            });

            const turnVal = (updatedWithInput.find(f => f.id === 'turn')?.unit as any) || 'Right';
            const getVal = (id: string) => {
              const f = updatedWithInput.find(field => field.id === id);
              if (!f || f.value === null || f.value === undefined || f.value === '') return null;
              if (f.lineStatus !== 'entered') return null;
              const parsed = parseFloat(f.value as any);
              return isNaN(parsed) ? null : parsed;
            };

            const res = math.solveHoldingPattern({
              turnDir: turnVal === 'Left' ? 'Left' : 'Right',
              head: getVal('head'),
              hold: getVal('hold'),
              inbound: getVal('inbound'),
            });

            const finalFields = updatedWithInput.map(f => {
              if (f.id === 'turn') return f;
              if (f.lineStatus === 'entered') return f;
              if (res && res.solvedFields && res.solvedFields.includes(f.id as any)) {
                const solvedVal = (res as any)[f.id];
                return { ...f, value: solvedVal, lineStatus: 'calculated' as const };
              }
              return { ...f, value: null, lineStatus: undefined };
            });
            setHoldingFields(finalFields);
          }
        }
      } else if (mode === 'FLT' && activeFltEq === 'rhumb_line') {
        const current = rhumbLineFields[selectedRowIndex];
        if (current && !current.isOutput && current.isInput !== false && !current.readOnly) {
          let num: number | null = null;
          if (current.unit === 'DMS' && inputBuffer.includes(':')) {
            num = math.parseDms(inputBuffer);
          } else {
            const parsed = parseFloat(inputBuffer);
            if (!isNaN(parsed)) num = parsed;
          }

          if (num !== null) {
            const updatedWithInput = rhumbLineFields.map((f, idx) => {
              if (idx === selectedRowIndex) {
                const displayVal = f.unit === 'DMS' ? math.formatDms(num!) : num!;
                return { ...f, value: displayVal, lineStatus: 'entered' as const };
              }
              // If entering tc or dist, clear lat_b/lon_b if they were calculated
              if ((current.id === 'tc' || current.id === 'dist') && (f.id === 'lat_b' || f.id === 'lon_b') && f.lineStatus === 'calculated') {
                return { ...f, value: null, lineStatus: undefined };
              }
              // If entering lat_b or lon_b, clear tc/dist if they were calculated
              if ((current.id === 'lat_b' || current.id === 'lon_b') && (f.id === 'tc' || f.id === 'dist') && f.lineStatus === 'calculated') {
                return { ...f, value: null, lineStatus: undefined };
              }
              return f;
            });

            const getVal = (id: string) => {
              const f = updatedWithInput.find(field => field.id === id);
              if (!f || f.value === null || f.value === undefined || f.value === '') return null;
              if (f.lineStatus !== 'entered') return null;
              if (f.unit === 'DMS' && typeof f.value === 'string' && f.value.includes(':')) {
                return math.parseDms(f.value);
              }
              const parsed = parseFloat(f.value as any);
              return isNaN(parsed) ? null : parsed;
            };

            const res = math.solveRhumbLine({
              lat1: getVal('lat_a'),
              lon1: getVal('lon_a'),
              lat2: getVal('lat_b'),
              lon2: getVal('lon_b'),
              tc: getVal('tc'),
              dist: getVal('dist'),
              distUnit: updatedWithInput.find(f => f.id === 'dist')?.unit || 'NM',
            });

            const finalFields = updatedWithInput.map(f => {
              if (f.lineStatus === 'entered') return f;
              if (res && res.solvedFields && res.solvedFields.includes(f.id as any)) {
                let solvedVal = (res as any)[f.id];
                if (f.unit === 'DMS' && typeof solvedVal === 'number') {
                  solvedVal = math.formatDms(solvedVal);
                }
                return { ...f, value: solvedVal, lineStatus: 'calculated' as const };
              }
              return { ...f, value: null, lineStatus: undefined };
            });
            setRhumbLineFields(finalFields);
          }
        }
      } else if (mode === 'FLT' && activeFltEq) {
      const fields = getActiveFields();
      const current = fields[selectedRowIndex];
      if (current && !current.isOutput && current.isInput !== false) {
        if (current.type === 'time') {
          updateActiveField(current.id, inputBuffer);
        } else {
          const num = parseFloat(inputBuffer);
          if (!isNaN(num)) {
            updateActiveField(current.id, num);
          }
        }
      }
    } else if (mode === 'WB') {
      const num = parseFloat(inputBuffer);
      if (!isNaN(num)) {
        setWbStations(prev => prev.map((s, idx) => {
          if (idx === selectedRowIndex) {
            return { ...s, weight: num, moment: num * s.arm };
          }
          return s;
        }));
      }
    }

    setInputBuffer('');
    setIsEditing(false);
    solveActiveEquation();
  }, [isEditing, inputBuffer, mode, activeFltEq, selectedRowIndex, unitConvFields, cloudBaseFields, stdAtmFields, airspeedFields, fuelFields, groundSpeedFields, glideFields, climbFields, windCompFields, compassFields, windCorrFields, toFromFields, holdingFields, rhumbLineFields, getActiveFields, updateActiveField, solveActiveEquation]);

  // Cycle units and auto-convert value for selected or specific row
  const cycleRowUnit = useCallback((rowIndex?: number) => {
    const targetIdx = rowIndex !== undefined ? rowIndex : selectedRowIndex;
    if (mode === 'CONV' || (mode === 'FLT' && activeFltEq === 'unit_conv')) {
      setUnitConvFields(prev => prev.map((f, idx) => {
        if (idx === targetIdx) {
          const curVal = (isEditing && inputBuffer !== '' && targetIdx === selectedRowIndex)
            ? (parseFloat(inputBuffer) || inputBuffer)
            : f.value;
          const curIdx = f.units.indexOf(f.unit);
          const nextUnit = f.units[(curIdx + 1) % f.units.length];
          const converted = math.convertUnitFieldValue(curVal, f.unit, nextUnit, f.id);
          return { ...f, unit: nextUnit, value: converted };
        }
        return f;
      }));
      if (isEditing) {
        setInputBuffer('');
        setIsEditing(false);
      }
      return;
    }
    if (mode === 'FLT' && activeFltEq) {
      const fields = getActiveFields();
      const currentField = fields[targetIdx];
      if (currentField && currentField.units && currentField.units.length > 1) {
        const curIdx = currentField.units.indexOf(currentField.unit);
        const nextUnit = currentField.units[(curIdx + 1) % currentField.units.length];
        const curVal = (isEditing && inputBuffer !== '' && targetIdx === selectedRowIndex)
          ? (parseFloat(inputBuffer) || inputBuffer)
          : currentField.value;
        const converted = math.convertUnitFieldValue(curVal, currentField.unit, nextUnit, currentField.id);

        if (activeFltEq === 'altitude') {
          setAltitudeFields(prev => {
            const updated = prev.map((f, idx) => {
              if (idx === targetIdx) {
                return { ...f, unit: nextUnit, value: converted };
              }
              return f;
            });
            const ialt = parseFloat(updated.find(f => f.id === 'ialt')?.value as any);
            const baro = parseFloat(updated.find(f => f.id === 'baro')?.value as any);
            const oat = parseFloat(updated.find(f => f.id === 'oat')?.value as any);
            const ialtUnit = updated.find(f => f.id === 'ialt')?.unit as any;
            const baroUnit = updated.find(f => f.id === 'baro')?.unit as any;
            const paltUnit = updated.find(f => f.id === 'palt')?.unit as any;
            const oatUnit = updated.find(f => f.id === 'oat')?.unit as any;
            const daltUnit = updated.find(f => f.id === 'dalt')?.unit as any;
            const res = (!isNaN(ialt) && !isNaN(baro))
              ? math.solveAltitude({ ialt, baro, oat: isNaN(oat) ? null : oat, ialtUnit, baroUnit, paltUnit, oatUnit, daltUnit })
              : null;
            return updated.map(f => {
              if (!f.isInput) {
                if (res) {
                  if (f.id === 'palt') return { ...f, value: res.palt };
                  if (f.id === 'dalt') return { ...f, value: res.dalt };
                }
                return { ...f, value: null };
              }
              return f;
            });
          });
        } else if (activeFltEq === 'cloud_base') {
          setCloudBaseFields(prev => {
            const updated = prev.map((f, idx) => {
              if (idx === targetIdx) {
                return { ...f, unit: nextUnit, value: converted };
              }
              return f;
            });
            const oatVal = updated.find(f => f.id === 'oat')?.value;
            const dewpVal = updated.find(f => f.id === 'dewp')?.value;
            const aglVal = updated.find(f => f.id === 'agl')?.value;

            const oat = (oatVal !== null && oatVal !== undefined && oatVal !== '') ? parseFloat(oatVal as any) : null;
            const dewp = (dewpVal !== null && dewpVal !== undefined && dewpVal !== '') ? parseFloat(dewpVal as any) : null;
            const agl = (aglVal !== null && aglVal !== undefined && aglVal !== '') ? parseFloat(aglVal as any) : null;

            const oatUnit = updated.find(f => f.id === 'oat')?.unit;
            const dewpUnit = updated.find(f => f.id === 'dewp')?.unit;
            const aglUnit = updated.find(f => f.id === 'agl')?.unit;

            const res = math.solveCloudBase({
              oat: (oat !== null && !isNaN(oat)) ? oat : null,
              dewp: (dewp !== null && !isNaN(dewp)) ? dewp : null,
              agl: (agl !== null && !isNaN(agl)) ? agl : null,
              oatUnit,
              dewpUnit,
              aglUnit,
            });

            return updated.map(f => {
              if (res && res.solvedField === f.id) {
                return { ...f, value: res[res.solvedField], lineStatus: 'calculated' };
              }
              return f;
            });
          });
        } else if (activeFltEq === 'std_atm') {
          setStdAtmFields(prev => {
            const updated = prev.map((f, idx) => {
              if (idx === targetIdx) {
                return { ...f, unit: nextUnit, value: converted };
              }
              return f;
            });
            const altVal = updated.find(f => f.id === 'alt')?.value;
            const baroVal = updated.find(f => f.id === 'baro')?.value;
            const oatVal = updated.find(f => f.id === 'oat')?.value;

            const alt = (altVal !== null && altVal !== undefined && altVal !== '') ? parseFloat(altVal as any) : null;
            const baro = (baroVal !== null && baroVal !== undefined && baroVal !== '') ? parseFloat(baroVal as any) : null;
            const oat = (oatVal !== null && oatVal !== undefined && oatVal !== '') ? parseFloat(oatVal as any) : null;

            const altUnit = updated.find(f => f.id === 'alt')?.unit;
            const baroUnit = updated.find(f => f.id === 'baro')?.unit;
            const oatUnit = updated.find(f => f.id === 'oat')?.unit;

            const res = math.solveStdAtmosphere({
              alt: (alt !== null && !isNaN(alt)) ? alt : null,
              baro: (baro !== null && !isNaN(baro)) ? baro : null,
              oat: (oat !== null && !isNaN(oat)) ? oat : null,
              altUnit,
              baroUnit,
              oatUnit,
            });

            return updated.map(f => {
              if (res && res.solvedFields && res.solvedFields.includes(f.id as any)) {
                return { ...f, value: (res as any)[f.id], lineStatus: 'calculated' };
              }
              return f;
            });
          });
        } else if (activeFltEq === 'airspeed') {
          setAirspeedFields(prev => {
            const updated = prev.map((f, idx) => {
              if (idx === targetIdx) {
                return { ...f, unit: nextUnit, value: converted };
              }
              return f;
            });

            const getVal = (id: string) => {
              const f = updated.find(field => field.id === id);
              if (!f || f.value === null || f.value === undefined || f.value === '') return null;
              if (f.lineStatus !== 'entered') return null;
              const parsed = parseFloat(f.value as any);
              return isNaN(parsed) ? null : parsed;
            };

            const res = math.solveAirspeed({
              tas: getVal('tas'),
              oat: getVal('oat'),
              mach: getVal('mach'),
              tat: getVal('tat'),
              cas: getVal('cas'),
              palt: getVal('palt'),
              tasUnit: updated.find(f => f.id === 'tas')?.unit,
              oatUnit: updated.find(f => f.id === 'oat')?.unit,
              tatUnit: updated.find(f => f.id === 'tat')?.unit,
              casUnit: updated.find(f => f.id === 'cas')?.unit,
              paltUnit: updated.find(f => f.id === 'palt')?.unit,
            });

            return updated.map(f => {
              if (f.lineStatus === 'entered') return f;
              if (res && res.solvedFields && res.solvedFields.includes(f.id as any)) {
                return { ...f, value: (res as any)[f.id], lineStatus: 'calculated' };
              }
              return { ...f, value: null, lineStatus: undefined };
            });
          });
        } else if (activeFltEq === 'fuel') {
          setFuelFields(prev => {
            const current = prev[targetIdx];
            let updated: CX3Field[];
            if (current && current.id === 'type') {
              const types = ['Av Gas', 'Jet A'];
              const curIdx = types.indexOf(String(current.value));
              const nextType = types[(curIdx + 1) % types.length];
              updated = prev.map((f, idx) => idx === targetIdx ? { ...f, value: nextType } : f);
            } else {
              updated = prev.map((f, idx) => {
                if (idx === targetIdx) {
                  return { ...f, unit: nextUnit, value: converted };
                }
                return f;
              });
            }

            const getVal = (id: string) => {
              const f = updated.find(field => field.id === id);
              if (!f || f.value === null || f.value === undefined || f.value === '') return null;
              if (f.lineStatus !== 'entered') return null;
              if (id === 'dur' && typeof f.value === 'string' && f.value.includes(':')) {
                return f.value;
              }
              const parsed = parseFloat(f.value as any);
              return isNaN(parsed) ? null : parsed;
            };

            const res = math.solveFuel({
              vol: getVal('vol') as number | null,
              dur: getVal('dur'),
              rateVol: getVal('rate_vol') as number | null,
              wt: getVal('wt') as number | null,
              rateWt: getVal('rate_wt') as number | null,
              fuelType: (updated.find(f => f.id === 'type')?.value as string) || 'Av Gas',
              volUnit: updated.find(f => f.id === 'vol')?.unit,
              durUnit: updated.find(f => f.id === 'dur')?.unit,
              rateVolUnit: updated.find(f => f.id === 'rate_vol')?.unit,
              wtUnit: updated.find(f => f.id === 'wt')?.unit,
              rateWtUnit: updated.find(f => f.id === 'rate_wt')?.unit,
            });

            return updated.map(f => {
              if (f.id === 'type') return f;
              if (f.lineStatus === 'entered') return f;
              if (res && res.solvedFields && res.solvedFields.includes(f.id as any)) {
                return { ...f, value: (res as any)[f.id], lineStatus: 'calculated' };
              }
              return { ...f, value: null, lineStatus: undefined };
            });
          });
        } else if (activeFltEq === 'groundspeed') {
          setGroundSpeedFields(prev => {
            const updated = prev.map((f, idx) => {
              if (idx === targetIdx) {
                return { ...f, unit: nextUnit, value: converted };
              }
              return f;
            });

            const getVal = (id: string) => {
              const f = updated.find(field => field.id === id);
              if (!f || f.value === null || f.value === undefined || f.value === '') return null;
              if (f.lineStatus !== 'entered') return null;
              if (id === 'dur' && typeof f.value === 'string' && f.value.includes(':')) {
                return f.value;
              }
              const parsed = parseFloat(f.value as any);
              return isNaN(parsed) ? null : parsed;
            };

            const res = math.solveGroundSpeed({
              dist: getVal('dist') as number | null,
              dur: getVal('dur'),
              gs: getVal('gs') as number | null,
              distUnit: updated.find(f => f.id === 'dist')?.unit,
              durUnit: updated.find(f => f.id === 'dur')?.unit,
              gsUnit: updated.find(f => f.id === 'gs')?.unit,
            });

            return updated.map(f => {
              if (f.lineStatus === 'entered') return f;
              if (res && res.solvedFields && res.solvedFields.includes(f.id as any)) {
                return { ...f, value: (res as any)[f.id], lineStatus: 'calculated' };
              }
              return { ...f, value: null, lineStatus: undefined };
            });
          });
        } else if (activeFltEq === 'glide') {
          setGlideFields(prev => {
            const updated = prev.map((f, idx) => {
              if (idx === targetIdx) {
                return { ...f, unit: nextUnit, value: converted };
              }
              return f;
            });

            const getVal = (id: string) => {
              const f = updated.find(field => field.id === id);
              if (!f || f.value === null || f.value === undefined || f.value === '') return null;
              if (f.lineStatus !== 'entered') return null;
              const parsed = parseFloat(f.value as any);
              return isNaN(parsed) ? null : parsed;
            };

            const res = math.solveGlide({
              rat: getVal('rat'),
              desc: getVal('desc'),
              dist: getVal('dist'),
              descUnit: updated.find(f => f.id === 'desc')?.unit,
              distUnit: updated.find(f => f.id === 'dist')?.unit,
            });

            return updated.map(f => {
              if (f.lineStatus === 'entered') return f;
              if (res && res.solvedFields && res.solvedFields.includes(f.id as any)) {
                return { ...f, value: (res as any)[f.id], lineStatus: 'calculated' };
              }
              return { ...f, value: null, lineStatus: undefined };
            });
          });
        } else if (activeFltEq === 'descent') {
          setClimbFields(prev => {
            const updated = prev.map((f, idx) => {
              if (idx === targetIdx) {
                return { ...f, unit: nextUnit, value: converted };
              }
              return f;
            });

            const getVal = (id: string) => {
              const f = updated.find(field => field.id === id);
              if (!f || f.value === null || f.value === undefined || f.value === '') return null;
              if (f.lineStatus !== 'entered') return null;
              const parsed = parseFloat(f.value as any);
              return isNaN(parsed) ? null : parsed;
            };

            const res = math.solveClimbDescent({
              dist: getVal('dist'),
              desc: getVal('desc'),
              gs: getVal('gs'),
              roc: getVal('roc'),
              aoc: getVal('aoc'),
              rat: getVal('rat'),
              distUnit: updated.find(f => f.id === 'dist')?.unit,
              descUnit: updated.find(f => f.id === 'desc')?.unit,
              gsUnit: updated.find(f => f.id === 'gs')?.unit,
              rocUnit: updated.find(f => f.id === 'roc')?.unit,
              aocUnit: updated.find(f => f.id === 'aoc')?.unit,
            });

            return updated.map(f => {
              if (f.lineStatus === 'entered') return f;
              if (res && res.solvedFields && res.solvedFields.includes(f.id as any)) {
                return { ...f, value: (res as any)[f.id], lineStatus: 'calculated' };
              }
              return { ...f, value: null, lineStatus: undefined };
            });
          });
        } else if (activeFltEq === 'holding') {
          if (targetIdx === 0) {
            const nextTurn = currentField.unit === 'Left' ? 'Right' : 'Left';
            setHoldingFields(prev => {
              const updated = prev.map((f, idx) => idx === 0 ? { ...f, unit: nextTurn, value: nextTurn, lineStatus: 'entered' as const } : f);
              const getVal = (id: string) => {
                const f = updated.find(field => field.id === id);
                if (!f || f.value === null || f.value === undefined || f.value === '') return null;
                if (f.lineStatus !== 'entered') return null;
                const parsed = parseFloat(f.value as any);
                return isNaN(parsed) ? null : parsed;
              };
              const res = math.solveHoldingPattern({
                turnDir: nextTurn,
                head: getVal('head'),
                hold: getVal('hold'),
                inbound: getVal('inbound'),
              });
              return updated.map(f => {
                if (f.id === 'turn' || f.lineStatus === 'entered') return f;
                if (res && res.solvedFields && res.solvedFields.includes(f.id as any)) {
                  return { ...f, value: (res as any)[f.id], lineStatus: 'calculated' as const };
                }
                return { ...f, value: null, lineStatus: undefined };
              });
            });
            return;
          }
        } else if (activeFltEq === 'rhumb_line') {
          setRhumbLineFields(prev => {
            const updated = prev.map((f, idx) => {
              if (idx === targetIdx) {
                let convertedVal = converted;
                if (nextUnit === 'DMS' && typeof convertedVal === 'number') {
                  convertedVal = math.formatDms(convertedVal);
                }
                return { ...f, unit: nextUnit, value: convertedVal };
              }
              return f;
            });
            const getVal = (id: string) => {
              const f = updated.find(field => field.id === id);
              if (!f || f.value === null || f.value === undefined || f.value === '') return null;
              if (f.lineStatus !== 'entered') return null;
              if (f.unit === 'DMS' && typeof f.value === 'string' && f.value.includes(':')) {
                return math.parseDms(f.value);
              }
              const parsed = parseFloat(f.value as any);
              return isNaN(parsed) ? null : parsed;
            };
            const res = math.solveRhumbLine({
              lat1: getVal('lat_a'),
              lon1: getVal('lon_a'),
              lat2: getVal('lat_b'),
              lon2: getVal('lon_b'),
              tc: getVal('tc'),
              dist: getVal('dist'),
              distUnit: updated.find(f => f.id === 'dist')?.unit || 'NM',
            });
            return updated.map(f => {
              if (f.lineStatus === 'entered') return f;
              if (res && res.solvedFields && res.solvedFields.includes(f.id as any)) {
                let solvedVal = (res as any)[f.id];
                if (f.unit === 'DMS' && typeof solvedVal === 'number') {
                  solvedVal = math.formatDms(solvedVal);
                }
                return { ...f, value: solvedVal, lineStatus: 'calculated' as const };
              }
              return { ...f, value: null, lineStatus: undefined };
            });
          });
        } else {
          const updater = (prev: CX3Field[]) => prev.map((f, idx) => {
            if (idx === targetIdx) {
              return { ...f, unit: nextUnit, value: converted };
            }
            return f;
          });
          switch (activeFltEq as any) {
            case 'wind_corr': setWindCorrFields(updater); break;
            case 'airspeed': setAirspeedFields(updater); break;
            case 'groundspeed': setGroundSpeedFields(updater); break;
            case 'fuel': setFuelFields(updater); break;
            case 'compass': setCompassFields(updater); break;
            case 'wind_comp': setWindCompFields(updater); break;
            case 'holding': setHoldingFields(updater); break;
            case 'descent': setClimbFields(updater); break;
            case 'glide': setGlideFields(updater); break;
            case 'cloud_base': setCloudBaseFields(updater); break;
            case 'std_atm': setStdAtmFields(updater); break;
            case 'rhumb_line': setRhumbLineFields(updater); break;
          }
          solveActiveEquation();
        }

        if (isEditing) {
          setInputBuffer('');
          setIsEditing(false);
        }
      }
    }
  }, [mode, activeFltEq, selectedRowIndex, isEditing, inputBuffer, getActiveFields, solveActiveEquation]);

  // ----------------------------------------------------
  // Keypad Actions
  // ----------------------------------------------------
  const handleKeypadPress = useCallback((key: string) => {
    playClick();

    // 1. Mode buttons
    if (key === 'FLT') {
      setMode('FLT');
      if (mode === 'FLT') {
        // Toggle between menu and equation
        setActiveFltEq(prev => prev ? null : 'wind_corr');
      }
      setSelectedRowIndex(0);
      setInputBuffer('');
      setIsEditing(false);
      return;
    }
    if (key === 'PLAN') {
      setMode('PLAN');
      setSelectedRowIndex(0);
      return;
    }
    if (key === 'TIMER') {
      setMode('TIMER');
      return;
    }
    if (key === 'CALC') {
      setMode('CALC');
      return;
    }
    if (key === 'WB') {
      setMode('WB');
      setSelectedRowIndex(0);
      return;
    }
    if (key === 'CONV') {
      if (mode === 'FLT' && !activeFltEq) {
        setActiveFltEq('unit_conv');
        setSelectedRowIndex(0);
        setInputBuffer('');
        setIsEditing(false);
        return;
      }
      cycleRowUnit();
      return;
    }
    if (key === 'SET') {
      setMode('SET');
      return;
    }

    // 2. BACK button
    if (key === 'BACK') {
      if (isEditing) {
        setInputBuffer('');
        setIsEditing(false);
        return;
      }
      if (mode === 'CONV') {
        setMode('FLT');
        setActiveFltEq(null);
        setSelectedRowIndex(0);
        return;
      }
      if (mode === 'FLT' && activeFltEq) {
        setActiveFltEq(null);
        setSelectedRowIndex(0);
        return;
      }
      if (mode !== 'FLT') {
        setMode('FLT');
        setActiveFltEq(null);
        setSelectedRowIndex(0);
        return;
      }
    }

    // 2b. FAV (Star) button
    if (key === 'FAV') {
      setMode('FLT');
      const favList: FlightEquationId[] = [
        'unit_conv', 'altitude', 'cloud_base', 'std_atm', 'airspeed', 'fuel',
        'groundspeed', 'glide', 'descent', 'wind_comp', 'eta', 'to_from',
        'compass', 'wind_corr', 'rhumb_line', 'holding'
      ];
      const curIdx = activeFltEq ? favList.indexOf(activeFltEq) : -1;
      const nextEq = favList[(curIdx + 1) % favList.length];
      setActiveFltEq(nextEq);
      setSelectedRowIndex(0);
      setInputBuffer('');
      setIsEditing(false);
      return;
    }

    // 3. Arrow Navigation
    if (key === 'UP') {
      if (isEditing) {
        commitCurrentInput();
      }
      setSelectedRowIndex(prev => Math.max(0, prev - 1));
      setInputBuffer('');
      setIsEditing(false);
      return;
    }
    if (key === 'DOWN') {
      if (isEditing) {
        commitCurrentInput();
      }
      const maxRows = (mode === 'CONV' || (mode === 'FLT' && activeFltEq === 'unit_conv'))
        ? unitConvFields.length - 1
        : mode === 'FLT'
        ? (activeFltEq ? getActiveFields().length - 1 : 15)
        : 13;
      setSelectedRowIndex(prev => Math.min(maxRows, prev + 1));
      setInputBuffer('');
      setIsEditing(false);
      return;
    }

    // 4. UNIT Button - Toggle units on current field
    if (key === 'UNIT') {
      cycleRowUnit();
      return;
    }

    // 5. ENTER / SQUARE button
    if (key === 'ENTER' || key === '=') {
      if (mode === 'CALC') {
        handleCalcOperation('=');
        return;
      }
      if (mode === 'CONV' || (mode === 'FLT' && activeFltEq === 'unit_conv')) {
        commitCurrentInput();
        const nextIdx = (selectedRowIndex + 1) % unitConvFields.length;
        setSelectedRowIndex(nextIdx);
        return;
      }
      if (mode === 'FLT') {
        if (!activeFltEq) {
          // Select equation from menu in exact user-requested order
          const eqIds: FlightEquationId[] = [
            'unit_conv',
            'altitude',
            'cloud_base',
            'std_atm',
            'airspeed',
            'fuel',
            'groundspeed',
            'glide',
            'descent',
            'wind_comp',
            'eta',
            'to_from',
            'compass',
            'wind_corr',
            'rhumb_line',
            'holding',
          ];
          const chosen = eqIds[selectedRowIndex] || 'unit_conv';
          setActiveFltEq(chosen);
          setSelectedRowIndex(0);
          setInputBuffer('');
          setIsEditing(false);
          return;
        } else {
          // In equation screen: if on fuel type row and not editing, cycle type
          if (activeFltEq === 'fuel' && selectedRowIndex === 5 && !isEditing) {
            cycleRowUnit(5);
            return;
          }
          // If on holding Turn Dir row and not editing, toggle turn direction
          if (activeFltEq === 'holding' && selectedRowIndex === 0 && !isEditing) {
            cycleRowUnit(0);
            return;
          }
          // Commit and advance
          commitCurrentInput();
          const fields = getActiveFields();
          const nextIdx = (selectedRowIndex + 1) % fields.length;
          setSelectedRowIndex(nextIdx);
          solveActiveEquation();
        }
      } else if (mode === 'WB') {
        commitCurrentInput();
        const nextIdx = (selectedRowIndex + 1) % wbStations.length;
        setSelectedRowIndex(nextIdx);
        solveActiveEquation();
      } else if (mode === 'TIMER') {
        setStopwatchRunning(prev => !prev);
      }
      return;
    }

    // 6. CLEAR (C) - Clears filled values or resets the selected option
    if (key === 'C') {
      setInputBuffer('');
      setIsEditing(false);

      if (mode === 'CALC') {
        setCalcDisplay('0');
        setCalcFormula('');
        return;
      }

      if (mode === 'TIMER') {
        setStopwatchRunning(false);
        setStopwatchTime(0);
        return;
      }

      if (mode === 'WB') {
        setWbStations(prev => {
          const updated = prev.map((st, idx) => {
            if (idx === selectedRowIndex) {
              return { ...st, weight: 0, moment: 0 };
            }
            return st;
          });
          const totWt = updated.reduce((s, x) => s + (x.weight || 0), 0);
          const totMom = updated.reduce((s, x) => s + (x.moment || 0), 0);
          setWbTotalWeight(totWt);
          setWbTotalMoment(totMom);
          setWbCG(totWt > 0 ? totMom / totWt : 0);
          return updated;
        });
        return;
      }

      if (mode === 'SET') {
        if (selectedRowIndex === 0) {
          setTheme('standard');
        } else if (selectedRowIndex === 2) {
          setSoundEnabled(true);
        }
        return;
      }

      if (mode === 'CONV' || (mode === 'FLT' && activeFltEq === 'unit_conv')) {
        setUnitConvFields(prev => prev.map((f, idx) => idx === selectedRowIndex ? { ...f, value: null } : f));
        return;
      }

      if (mode === 'FLT') {
        if (!activeFltEq) {
          setSelectedRowIndex(0);
          return;
        }

        // On an active flight equation: clear the field where the white selector is
        const fields = getActiveFields();
        const targetField = fields[selectedRowIndex];
        if (!targetField) return;

        const fieldId = targetField.id;

        switch (activeFltEq) {
          case 'wind_corr':
            setWindCorrFields(prev => {
              const updated = prev.map(f => f.id === fieldId ? { ...f, value: null, lineStatus: undefined } : f);
              const getVal = (id: string) => {
                const f = updated.find(field => field.id === id);
                if (!f || f.value === null || f.value === undefined || f.value === '') return null;
                if (f.lineStatus !== 'entered') return null;
                const parsed = parseFloat(f.value as any);
                return isNaN(parsed) ? null : parsed;
              };
              const res = math.solveWindCorrection({
                gs: getVal('gs'),
                tas: getVal('tas'),
                tc: getVal('tc'),
                th: getVal('th'),
                ws: getVal('ws'),
                wd: getVal('wd'),
                gsUnit: updated.find(f => f.id === 'gs')?.unit,
                tasUnit: updated.find(f => f.id === 'tas')?.unit,
                wsUnit: updated.find(f => f.id === 'ws')?.unit,
              });
              return updated.map(f => {
                if (f.lineStatus === 'entered') return f;
                if (res && res.solvedFields && res.solvedFields.includes(f.id as any)) {
                  const solvedVal = (res as any)[f.id];
                  return { ...f, value: solvedVal, lineStatus: 'calculated' as const };
                }
                return { ...f, value: null, lineStatus: undefined };
              });
            });
            break;

          case 'altitude':
            setAltitudeFields(prev => {
              const updated = prev.map(f => f.id === fieldId ? { ...f, value: null } : f);
              const ialt = parseFloat(updated.find(f => f.id === 'ialt')?.value as any);
              const baro = parseFloat(updated.find(f => f.id === 'baro')?.value as any);
              const oat = parseFloat(updated.find(f => f.id === 'oat')?.value as any);
              const ialtUnit = updated.find(f => f.id === 'ialt')?.unit as any;
              const baroUnit = updated.find(f => f.id === 'baro')?.unit as any;
              const paltUnit = updated.find(f => f.id === 'palt')?.unit as any;
              const oatUnit = updated.find(f => f.id === 'oat')?.unit as any;
              const daltUnit = updated.find(f => f.id === 'dalt')?.unit as any;
              const res = (!isNaN(ialt) && !isNaN(baro))
                ? math.solveAltitude({ ialt, baro, oat: isNaN(oat) ? null : oat, ialtUnit, baroUnit, paltUnit, oatUnit, daltUnit })
                : null;
              return updated.map(f => {
                if (!f.isInput) {
                  if (res) {
                    if (f.id === 'palt') return { ...f, value: res.palt };
                    if (f.id === 'dalt') return { ...f, value: res.dalt };
                  }
                  return { ...f, value: null };
                }
                return f;
              });
            });
            break;

          case 'airspeed':
            setAirspeedFields(prev => {
              const current = prev[selectedRowIndex];
              const updated = prev.map(f => {
                if (f.id === current?.id || f.id === fieldId) {
                  return { ...f, value: null, lineStatus: undefined };
                }
                if (f.lineStatus === 'calculated') {
                  return { ...f, value: null, lineStatus: undefined };
                }
                return f;
              });

              const getVal = (id: string) => {
                const f = updated.find(field => field.id === id);
                if (!f || f.value === null || f.value === undefined || f.value === '') return null;
                if (f.lineStatus !== 'entered') return null;
                const parsed = parseFloat(f.value as any);
                return isNaN(parsed) ? null : parsed;
              };

              const res = math.solveAirspeed({
                tas: getVal('tas'),
                oat: getVal('oat'),
                mach: getVal('mach'),
                tat: getVal('tat'),
                cas: getVal('cas'),
                palt: getVal('palt'),
                tasUnit: updated.find(f => f.id === 'tas')?.unit,
                oatUnit: updated.find(f => f.id === 'oat')?.unit,
                tatUnit: updated.find(f => f.id === 'tat')?.unit,
                casUnit: updated.find(f => f.id === 'cas')?.unit,
                paltUnit: updated.find(f => f.id === 'palt')?.unit,
              });

              if (res && res.solvedFields && res.solvedFields.length > 0) {
                return updated.map(f => {
                  if (f.lineStatus === 'entered') return f;
                  if (res.solvedFields.includes(f.id as any)) {
                    return { ...f, value: (res as any)[f.id], lineStatus: 'calculated' };
                  }
                  return f;
                });
              }
              return updated;
            });
            break;

          case 'groundspeed':
            setGroundSpeedFields(prev => {
              const current = prev[selectedRowIndex];
              const updated = prev.map(f => {
                if (f.id === current?.id || f.id === fieldId) {
                  return { ...f, value: null, lineStatus: undefined };
                }
                if (f.lineStatus === 'calculated') {
                  return { ...f, value: null, lineStatus: undefined };
                }
                return f;
              });

              const getVal = (id: string) => {
                const f = updated.find(field => field.id === id);
                if (!f || f.value === null || f.value === undefined || f.value === '') return null;
                if (f.lineStatus !== 'entered') return null;
                if (id === 'dur' && typeof f.value === 'string' && f.value.includes(':')) {
                  return f.value;
                }
                const parsed = parseFloat(f.value as any);
                return isNaN(parsed) ? null : parsed;
              };

              const res = math.solveGroundSpeed({
                dist: getVal('dist') as number | null,
                dur: getVal('dur'),
                gs: getVal('gs') as number | null,
                distUnit: updated.find(f => f.id === 'dist')?.unit,
                durUnit: updated.find(f => f.id === 'dur')?.unit,
                gsUnit: updated.find(f => f.id === 'gs')?.unit,
              });

              if (res && res.solvedFields && res.solvedFields.length > 0) {
                return updated.map(f => {
                  if (f.lineStatus === 'entered') return f;
                  if (res.solvedFields.includes(f.id as any)) {
                    return { ...f, value: (res as any)[f.id], lineStatus: 'calculated' };
                  }
                  return f;
                });
              }
              return updated;
            });
            break;

          case 'fuel':
            setFuelFields(prev => {
              const current = prev[selectedRowIndex];
              const updated = prev.map(f => {
                if (f.id === current?.id || f.id === fieldId) {
                  if (f.id === 'type') {
                    return { ...f, value: 'Av Gas', lineStatus: 'entered' as const };
                  }
                  return { ...f, value: null, lineStatus: undefined };
                }
                if (f.lineStatus === 'calculated') {
                  return { ...f, value: null, lineStatus: undefined };
                }
                return f;
              });

              const getVal = (id: string) => {
                const f = updated.find(field => field.id === id);
                if (!f || f.value === null || f.value === undefined || f.value === '') return null;
                if (f.lineStatus !== 'entered') return null;
                if (id === 'dur' && typeof f.value === 'string' && f.value.includes(':')) {
                  return f.value;
                }
                const parsed = parseFloat(f.value as any);
                return isNaN(parsed) ? null : parsed;
              };

              const res = math.solveFuel({
                vol: getVal('vol') as number | null,
                dur: getVal('dur'),
                rateVol: getVal('rate_vol') as number | null,
                wt: getVal('wt') as number | null,
                rateWt: getVal('rate_wt') as number | null,
                fuelType: (updated.find(f => f.id === 'type')?.value as string) || 'Av Gas',
                volUnit: updated.find(f => f.id === 'vol')?.unit,
                durUnit: updated.find(f => f.id === 'dur')?.unit,
                rateVolUnit: updated.find(f => f.id === 'rate_vol')?.unit,
                wtUnit: updated.find(f => f.id === 'wt')?.unit,
                rateWtUnit: updated.find(f => f.id === 'rate_wt')?.unit,
              });

              if (res && res.solvedFields && res.solvedFields.length > 0) {
                return updated.map(f => {
                  if (f.id === 'type') return f;
                  if (f.lineStatus === 'entered') return f;
                  if (res.solvedFields.includes(f.id as any)) {
                    return { ...f, value: (res as any)[f.id], lineStatus: 'calculated' };
                  }
                  return f;
                });
              }
              return updated;
            });
            break;

          case 'compass':
            setCompassFields(prev => {
              const updated = prev.map(f => {
                if (f.id === fieldId) {
                  return { ...f, value: null, lineStatus: undefined };
                }
                if (f.lineStatus === 'calculated') {
                  return { ...f, value: null, lineStatus: undefined };
                }
                return f;
              });

              const thField = updated.find(f => f.id === 'th');
              const varField = updated.find(f => f.id === 'var');
              const devField = updated.find(f => f.id === 'dev');
              const chField = updated.find(f => f.id === 'ch');

              const getVal = (f?: CX3Field) => {
                if (!f || f.value === null || f.value === undefined || f.value === '') return null;
                const parsed = parseFloat(f.value as any);
                return isNaN(parsed) ? null : parsed;
              };

              const thVal = getVal(thField);
              const varVal = getVal(varField);
              const devVal = getVal(devField);
              const chVal = getVal(chField);

              const varUnit = varField?.unit || '°';
              const devUnit = devField?.unit || '°';

              let effectiveVar = varVal;
              if (varVal !== null) {
                if (varUnit === '°W') effectiveVar = Math.abs(varVal);
                else if (varUnit === '°E') effectiveVar = -Math.abs(varVal);
              }

              let effectiveDev = devVal;
              if (devVal !== null) {
                if (devUnit === '°W') effectiveDev = Math.abs(devVal);
                else if (devUnit === '°E') effectiveDev = -Math.abs(devVal);
              }

              const enteredFields: string[] = [];
              if (thField?.lineStatus === 'entered' && thVal !== null) enteredFields.push('th');
              if (varField?.lineStatus === 'entered' && varVal !== null) enteredFields.push('var');
              if (devField?.lineStatus === 'entered' && devVal !== null) enteredFields.push('dev');
              if (chField?.lineStatus === 'entered' && chVal !== null) enteredFields.push('ch');

              const res = (enteredFields.length >= 2) ? math.solveCompassHeading({
                th: thVal,
                var: effectiveVar,
                dev: effectiveDev,
                ch: chVal,
                enteredFields,
              }) : null;

              return updated.map(f => {
                if (f.lineStatus === 'entered') return f;
                if (res && res.solvedFields && res.solvedFields.includes(f.id)) {
                  let solvedVal = (res as any)[f.id];
                  if (f.id === 'var' && solvedVal !== null) {
                    if (f.unit === '°W') solvedVal = Math.abs(solvedVal);
                    else if (f.unit === '°E') solvedVal = Math.abs(solvedVal);
                  } else if (f.id === 'dev' && solvedVal !== null) {
                    if (f.unit === '°W') solvedVal = Math.abs(solvedVal);
                    else if (f.unit === '°E') solvedVal = Math.abs(solvedVal);
                  }
                  return { ...f, value: solvedVal, lineStatus: 'calculated' as const };
                }
                if (f.id === 'mh' && res && res.mh !== null) {
                  return { ...f, value: res.mh, lineStatus: 'calculated' as const };
                }
                return { ...f, value: null, lineStatus: undefined };
              });
            });
            break;

          case 'wind_comp':
            setWindCompFields(prev => {
              const target = prev.find(f => f.id === fieldId);
              if (target && (target.isOutput || target.isInput === false)) {
                return prev;
              }
              const updated = prev.map(f => f.id === fieldId ? { ...f, value: null, lineStatus: undefined } : f);
              const wsVal = parseFloat(updated.find(f => f.id === 'ws')?.value as any);
              const wdVal = parseFloat(updated.find(f => f.id === 'wd')?.value as any);
              const rwyVal = parseFloat(updated.find(f => f.id === 'rwy')?.value as any);
              const res = (!isNaN(rwyVal) && !isNaN(wdVal) && !isNaN(wsVal))
                ? math.solveWindComponent({ rwyHdg: rwyVal, wd: wdVal, ws: wsVal })
                : null;
              return updated.map(f => {
                if (f.id === 'xwind') return { ...f, value: res ? res.crosswind : null, lineStatus: res ? ('calculated' as const) : undefined };
                if (f.id === 'hwind') return { ...f, value: res ? res.headwind : null, lineStatus: res ? ('calculated' as const) : undefined };
                return f;
              });
            });
            break;

          case 'holding':
            setHoldingFields(prev => {
              const current = prev[selectedRowIndex];
              const updated = prev.map(f => {
                if (f.id === current?.id || f.id === fieldId) {
                  if (f.id === 'turn') {
                    return { ...f, value: 'Right', unit: 'Right', lineStatus: 'entered' as const };
                  }
                  return { ...f, value: null, lineStatus: undefined };
                }
                // If clearing hold, clear calculated inbound
                if ((current?.id === 'hold' || fieldId === 'hold') && f.id === 'inbound' && f.lineStatus === 'calculated') {
                  return { ...f, value: null, lineStatus: undefined };
                }
                // If clearing inbound, clear calculated hold
                if ((current?.id === 'inbound' || fieldId === 'inbound') && f.id === 'hold' && f.lineStatus === 'calculated') {
                  return { ...f, value: null, lineStatus: undefined };
                }
                // Clear entry if either head or hold/inbound is cleared
                if (f.id === 'entry') {
                  return { ...f, value: null, lineStatus: undefined };
                }
                return f;
              });

              const turn = (updated.find(f => f.id === 'turn')?.unit as any) || 'Right';
              const getVal = (id: string) => {
                const f = updated.find(field => field.id === id);
                if (!f || f.value === null || f.value === undefined || f.value === '') return null;
                if (f.lineStatus !== 'entered') return null;
                const parsed = parseFloat(f.value as any);
                return isNaN(parsed) ? null : parsed;
              };

              const res = math.solveHoldingPattern({
                turnDir: turn === 'Left' ? 'Left' : 'Right',
                head: getVal('head'),
                hold: getVal('hold'),
                inbound: getVal('inbound'),
              });

              return updated.map(f => {
                if (f.id === 'turn' || f.lineStatus === 'entered') return f;
                if (res && res.solvedFields && res.solvedFields.includes(f.id as any)) {
                  return { ...f, value: (res as any)[f.id], lineStatus: 'calculated' as const };
                }
                return { ...f, value: null, lineStatus: undefined };
              });
            });
            break;

          case 'descent':
            setClimbFields(prev => {
              const current = prev[selectedRowIndex];
              const updated = prev.map(f => {
                if (f.id === current?.id || f.id === fieldId) {
                  return { ...f, value: null, lineStatus: undefined };
                }
                if (f.lineStatus === 'calculated') {
                  return { ...f, value: null, lineStatus: undefined };
                }
                return f;
              });

              const getVal = (id: string) => {
                const f = updated.find(field => field.id === id);
                if (!f || f.value === null || f.value === undefined || f.value === '') return null;
                if (f.lineStatus !== 'entered') return null;
                const parsed = parseFloat(f.value as any);
                return isNaN(parsed) ? null : parsed;
              };

              const res = math.solveClimbDescent({
                dist: getVal('dist'),
                desc: getVal('desc'),
                gs: getVal('gs'),
                roc: getVal('roc'),
                aoc: getVal('aoc'),
                rat: getVal('rat'),
                distUnit: updated.find(f => f.id === 'dist')?.unit,
                descUnit: updated.find(f => f.id === 'desc')?.unit,
                gsUnit: updated.find(f => f.id === 'gs')?.unit,
                rocUnit: updated.find(f => f.id === 'roc')?.unit,
                aocUnit: updated.find(f => f.id === 'aoc')?.unit,
              });

              if (res && res.solvedFields && res.solvedFields.length > 0) {
                return updated.map(f => {
                  if (f.lineStatus === 'entered') return f;
                  if (res.solvedFields.includes(f.id as any)) {
                    return { ...f, value: (res as any)[f.id], lineStatus: 'calculated' };
                  }
                  return f;
                });
              }
              return updated;
            });
            break;

          case 'glide':
            setGlideFields(prev => {
              const current = prev[selectedRowIndex];
              const updated = prev.map(f => {
                if (f.id === current?.id || f.id === fieldId) {
                  return { ...f, value: null, lineStatus: undefined };
                }
                if (f.lineStatus === 'calculated') {
                  return { ...f, value: null, lineStatus: undefined };
                }
                return f;
              });

              const getVal = (id: string) => {
                const f = updated.find(field => field.id === id);
                if (!f || f.value === null || f.value === undefined || f.value === '') return null;
                if (f.lineStatus !== 'entered') return null;
                const parsed = parseFloat(f.value as any);
                return isNaN(parsed) ? null : parsed;
              };

              const res = math.solveGlide({
                rat: getVal('rat'),
                desc: getVal('desc'),
                dist: getVal('dist'),
                descUnit: updated.find(f => f.id === 'desc')?.unit,
                distUnit: updated.find(f => f.id === 'dist')?.unit,
              });

              if (res && res.solvedFields && res.solvedFields.length > 0) {
                return updated.map(f => {
                  if (f.lineStatus === 'entered') return f;
                  if (res.solvedFields.includes(f.id as any)) {
                    return { ...f, value: (res as any)[f.id], lineStatus: 'calculated' };
                  }
                  return f;
                });
              }
              return updated;
            });
            break;

          case 'cloud_base':
            setCloudBaseFields(prev => {
              const updated = prev.map(f => f.id === fieldId ? { ...f, value: null, lineStatus: undefined } : f);
              const oatVal = updated.find(f => f.id === 'oat')?.value;
              const dewpVal = updated.find(f => f.id === 'dewp')?.value;
              const aglVal = updated.find(f => f.id === 'agl')?.value;

              const oat = (oatVal !== null && oatVal !== undefined && oatVal !== '') ? parseFloat(oatVal as any) : null;
              const dewp = (dewpVal !== null && dewpVal !== undefined && dewpVal !== '') ? parseFloat(dewpVal as any) : null;
              const agl = (aglVal !== null && aglVal !== undefined && aglVal !== '') ? parseFloat(aglVal as any) : null;

              const oatUnit = updated.find(f => f.id === 'oat')?.unit;
              const dewpUnit = updated.find(f => f.id === 'dewp')?.unit;
              const aglUnit = updated.find(f => f.id === 'agl')?.unit;

              const res = math.solveCloudBase({
                oat: (oat !== null && !isNaN(oat)) ? oat : null,
                dewp: (dewp !== null && !isNaN(dewp)) ? dewp : null,
                agl: (agl !== null && !isNaN(agl)) ? agl : null,
                oatUnit,
                dewpUnit,
                aglUnit,
              });

              return updated.map(f => {
                if (res && res.solvedField === f.id) {
                  return { ...f, value: res[res.solvedField], lineStatus: 'calculated' };
                }
                if (!res && f.lineStatus === 'calculated') {
                  return { ...f, value: null, lineStatus: undefined };
                }
                return f;
              });
            });
            break;

          case 'std_atm':
            setStdAtmFields(prev => prev.map(f => ({ ...f, value: null, lineStatus: undefined })));
            break;

          case 'eta':
            setEtaFields(prev => {
              const updated = prev.map(f => f.id === fieldId ? { ...f, value: null } : f);
              const depart = updated.find(f => f.id === 'depart')?.value as string;
              const dur = updated.find(f => f.id === 'dur')?.value as string;
              const departSec = depart ? math.parseTimeToSeconds(depart) : NaN;
              const durSec = dur ? math.parseTimeToSeconds(dur) : NaN;
              const etaSec = (!isNaN(departSec) && !isNaN(durSec)) ? (departSec + durSec) % (24 * 3600) : null;
              return updated.map(f => {
                if (!f.isInput) {
                  if (etaSec != null) return { ...f, value: math.formatTimeHMS(etaSec) };
                  return { ...f, value: null };
                }
                return f;
              });
            });
            break;

          case 'to_from':
            setToFromFields([
              { id: 'from', name: 'From', shortName: 'From', value: null, unit: '°', units: ['°'], isInput: true, lineStatus: undefined },
              { id: 'to', name: 'To', shortName: 'To', value: null, unit: '°', units: ['°'], isInput: true, lineStatus: undefined },
            ]);
            break;

          case 'rhumb_line':
            setRhumbLineFields(prev => {
              const current = prev[selectedRowIndex];
              const updated = prev.map(f => {
                if (f.id === current?.id || f.id === fieldId) {
                  return { ...f, value: null, lineStatus: undefined };
                }
                if (f.lineStatus === 'calculated') {
                  return { ...f, value: null, lineStatus: undefined };
                }
                return f;
              });

              const getVal = (id: string) => {
                const f = updated.find(field => field.id === id);
                if (!f || f.value === null || f.value === undefined || f.value === '') return null;
                if (f.lineStatus !== 'entered') return null;
                if (f.unit === 'DMS' && typeof f.value === 'string' && f.value.includes(':')) {
                  return math.parseDms(f.value);
                }
                const parsed = parseFloat(f.value as any);
                return isNaN(parsed) ? null : parsed;
              };

              const res = math.solveRhumbLine({
                lat1: getVal('lat_a'),
                lon1: getVal('lon_a'),
                lat2: getVal('lat_b'),
                lon2: getVal('lon_b'),
                tc: getVal('tc'),
                dist: getVal('dist'),
                distUnit: updated.find(f => f.id === 'dist')?.unit || 'NM',
              });

              return updated.map(f => {
                if (f.lineStatus === 'entered') return f;
                if (res && res.solvedFields && res.solvedFields.includes(f.id as any)) {
                  let solvedVal = (res as any)[f.id];
                  if (f.unit === 'DMS' && typeof solvedVal === 'number') {
                    solvedVal = math.formatDms(solvedVal);
                  }
                  return { ...f, value: solvedVal, lineStatus: 'calculated' as const };
                }
                return { ...f, value: null, lineStatus: undefined };
              });
            });
            break;
        }
        return;
      }
    }

    // 7. BACKSPACE (BKSP)
    if (key === 'BKSP') {
      if (mode === 'CALC') {
        setCalcDisplay(prev => prev.length > 1 ? prev.slice(0, -1) : '0');
        return;
      }
      if (isEditing && inputBuffer.length > 0) {
        setInputBuffer(prev => prev.slice(0, -1));
      }
      return;
    }

    // 8. Sign change (+/-)
    if (key === '+/-') {
      if (mode === 'CALC') {
        setCalcDisplay(prev => prev.startsWith('-') ? prev.slice(1) : '-' + prev);
        return;
      }
      const fields = getActiveFields();
      const cur = fields[selectedRowIndex];
      if (cur && (cur.isOutput || cur.isInput === false)) {
        return;
      }
      if (isEditing) {
        setInputBuffer(prev => prev.startsWith('-') ? prev.slice(1) : '-' + prev);
      } else {
        if (cur && typeof cur.value === 'number') {
          const toggled = -cur.value;
          updateActiveField(cur.id, toggled);
          solveActiveEquation();
        }
      }
      return;
    }

    // 9. Math Operators in CALC mode (+, -, *, /, sqrt)
    if (mode === 'CALC' && ['+', '-', '*', '/', 'sqrt'].includes(key)) {
      handleCalcOperation(key);
      return;
    }

    // 10. Memory button (M)
    if (key === 'M') {
      if (mode === 'CALC') {
        const val = parseFloat(calcDisplay);
        if (!isNaN(val)) {
          if (calcMemory === null) {
            setCalcMemory(val);
          } else {
            // Recall
            setCalcDisplay(calcMemory.toString());
          }
        }
      }
      return;
    }

    // 11. Numeric and decimal typing (0-9, ., :)
    if (/^[0-9.:]$/.test(key)) {
      if (mode === 'CALC') {
        setCalcDisplay(prev => prev === '0' && key !== '.' ? key : prev + key);
        return;
      }
      const fields = getActiveFields();
      const current = fields[selectedRowIndex];
      if (current && (current.isOutput || current.isInput === false || current.readOnly || current.type === 'select')) {
        return;
      }
      if (!isEditing) {
        setIsEditing(true);
        setInputBuffer(key);
      } else {
        setInputBuffer(prev => prev + key);
      }
    }
  }, [
    mode, activeFltEq, selectedRowIndex, isEditing, inputBuffer,
    calcDisplay, calcMemory, unitConvFields,
    wbStations, getActiveFields, playClick, commitCurrentInput,
    cycleRowUnit, handleCalcOperation, solveActiveEquation, updateActiveField
  ]);

  // Keyboard shortcut listener
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Don't intercept if typing in standard HTML inputs outside CX-3
      if (['INPUT', 'TEXTAREA'].includes((e.target as HTMLElement)?.tagName)) {
        return;
      }
      if (e.key >= '0' && e.key <= '9') {
        handleKeypadPress(e.key);
      } else if (e.key === '.') {
        handleKeypadPress('.');
      } else if (e.key === 'Enter') {
        e.preventDefault();
        handleKeypadPress('ENTER');
      } else if (e.key === 'Backspace') {
        handleKeypadPress('BKSP');
      } else if (e.key === 'Escape') {
        handleKeypadPress('BACK');
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        handleKeypadPress('UP');
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        handleKeypadPress('DOWN');
      } else if (e.key === '+') {
        handleKeypadPress('+');
      } else if (e.key === '-') {
        handleKeypadPress('-');
      } else if (e.key === '*') {
        handleKeypadPress('*');
      } else if (e.key === '/') {
        e.preventDefault();
        handleKeypadPress('/');
      } else if (e.key.toLowerCase() === 'u') {
        handleKeypadPress('UNIT');
      } else if (e.key.toLowerCase() === 'c' || e.key === 'Delete') {
        handleKeypadPress('C');
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleKeypadPress]);

  return {
    mode,
    setMode,
    theme,
    setTheme,
    soundEnabled,
    setSoundEnabled,
    activeFltEq,
    setActiveFltEq,
    activeWbEq,
    setActiveWbEq,
    activeConvCat,
    setActiveConvCat,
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
    countdownInitial,
    currentTime,
    wbStations,
    wbTotalWeight,
    wbTotalMoment,
    wbCG,
    convValue,
    convFromUnit,
    convToUnit,
    convResult,
    unitConvFields,
    cycleRowUnit,
    getActiveFields,
    handleKeypadPress,
  };
}
