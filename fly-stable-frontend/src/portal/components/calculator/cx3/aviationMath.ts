// ASA CX-3 High-Precision Aviation Mathematics Engine
// Fixed release: inverse-wind 180-deg bug, true compressibility correction,
// descent support, MM:SS parsing option, explicit fuel-density units, ISA guards.

export const CONSTANTS = {
  g: 9.80665,
  StdPressure_inHg: 29.9213,
  StdPressure_hPa: 1013.25,
  StdTemp_C: 15.0,
  LapseRate_C_per_1000ft: 1.98,
  FtPerNM: 6076.1155,
  AvGas_lb_per_gal: 6.0,
  JetA_lb_per_gal: 6.7,
  Liter_per_USGal: 3.78541,
  Kg_per_Lb: 0.453592,
  StdSpeedOfSound_kts: 661.4788, // sea level, 15 C
  Tropopause_ft: 36089, // ISA troposphere ceiling for the lapse-rate formulas
};

export function degToRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function radToDeg(rad: number): number {
  return (rad * 180) / Math.PI;
}

export function normalizeHeading(deg: number): number {
  let val = deg % 360;
  if (val < 0) val += 360;
  return Math.round(val * 10) / 10;
}

export function formatTimeHMS(totalSeconds: number): string {
  if (isNaN(totalSeconds) || totalSeconds < 0) return '00:00:00';
  const hrs = Math.floor(totalSeconds / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  const secs = Math.floor(totalSeconds % 60);
  return `${hrs.toString().padStart(2, '0')}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
}

// Parses "HH:MM:SS" or "HH:MM" by default.
// Pass twoPartIsMinSec = true if a two-part value means "MM:SS" instead of "HH:MM".
export function parseTimeToSeconds(hms: string, twoPartIsMinSec: boolean = false): number {
  const parts = hms.split(':').map(p => parseFloat(p.trim()) || 0);
  if (parts.length === 3) {
    return parts[0] * 3600 + parts[1] * 60 + parts[2];
  } else if (parts.length === 2) {
    return twoPartIsMinSec
      ? parts[0] * 60 + parts[1]
      : parts[0] * 3600 + parts[1] * 60;
  } else if (parts.length === 1) {
    return parts[0] * 3600; // if entered as decimal hours
  }
  return 0;
}

// 1. Wind Correction (Wind Triangle) - ASA CX-3 Equations
export function solveWindCorrection(params: {
  tc?: number | null; // True Course (deg)
  tas?: number | null; // True Airspeed (kts)
  wd?: number | null; // Wind Direction (deg, FROM)
  ws?: number | null; // Wind Speed (kts)
  th?: number | null; // True Heading (deg)
  gs?: number | null; // Ground Speed (kts)
  gsUnit?: string;
  tasUnit?: string;
  wsUnit?: string;
}) {
  const normAngleRad = (angle: number): number => {
    let tmp = angle % (2 * Math.PI);
    if (tmp < 0) tmp += 2 * Math.PI;
    return tmp;
  };

  const lawOfCosinesSideC = (a: number, b: number, gamma: number): number => {
    const tmp = (a * a) + (b * b) - (2 * a * b * Math.cos(gamma));
    return tmp >= 0 ? Math.sqrt(tmp) : 0;
  };

  const lawOfSinesAngle = (a: number, A: number, b: number): number => {
    let tmp = (Math.sin(A) * b) / a;
    if (tmp > 1) tmp = 1;
    if (tmp < -1) tmp = -1;
    return 2 * Math.atan2(tmp, (1 + Math.sqrt(1 - tmp * tmp)));
  };

  const round1 = (n: number) => Math.round(n * 10) / 10;

  // Convert speed inputs to base unit (KTS)
  const gsKts = (params.gs !== null && params.gs !== undefined && !isNaN(params.gs))
    ? convertUnits(params.gs, params.gsUnit || 'KTS', 'KTS', 'speed')
    : null;
  const tasKts = (params.tas !== null && params.tas !== undefined && !isNaN(params.tas))
    ? convertUnits(params.tas, params.tasUnit || 'KTS', 'KTS', 'speed')
    : null;
  const wsKts = (params.ws !== null && params.ws !== undefined && !isNaN(params.ws))
    ? convertUnits(params.ws, params.wsUnit || 'KTS', 'KTS', 'speed')
    : null;
  const tc = (params.tc !== null && params.tc !== undefined && !isNaN(params.tc)) ? params.tc : null;
  const th = (params.th !== null && params.th !== undefined && !isNaN(params.th)) ? params.th : null;
  const wd = (params.wd !== null && params.wd !== undefined && !isNaN(params.wd)) ? params.wd : null;

  const vals: Record<string, number> = {};
  if (gsKts !== null) vals.gs = gsKts;
  if (tasKts !== null) vals.tas = tasKts;
  if (tc !== null) vals.tc = tc;
  if (th !== null) vals.th = th;
  if (wsKts !== null) vals.ws = wsKts;
  if (wd !== null) vals.wd = wd;

  const solvedFields: string[] = [];

  // Iteratively evaluate equations up to 5 passes
  for (let pass = 0; pass < 5; pass++) {
    let changed = false;

    // 1. computeWindSpd: Inputs: GS, TAS, TC, TH -> Output: WS
    if (vals.ws === undefined && vals.gs !== undefined && vals.tas !== undefined && vals.tc !== undefined && vals.th !== undefined) {
      const gamma = degToRad(vals.th - vals.tc);
      vals.ws = lawOfCosinesSideC(vals.gs, vals.tas, gamma);
      if (!solvedFields.includes('ws')) solvedFields.push('ws');
      changed = true;
    }

    // 2. computeTAS: Inputs: GS, WS, WD, TC -> Output: TAS
    if (vals.tas === undefined && vals.gs !== undefined && vals.ws !== undefined && vals.wd !== undefined && vals.tc !== undefined) {
      const corWind = degToRad(vals.wd + 180);
      const gamma = degToRad(vals.tc) - corWind;
      vals.tas = lawOfCosinesSideC(vals.gs, vals.ws, gamma);
      if (!solvedFields.includes('tas')) solvedFields.push('tas');
      changed = true;
    }

    // 3. computeGndSpeed: Inputs: TAS, WS, WD, TH -> Output: GS
    if (vals.gs === undefined && vals.tas !== undefined && vals.ws !== undefined && vals.wd !== undefined && vals.th !== undefined) {
      const gamma = degToRad(vals.th - vals.wd);
      vals.gs = lawOfCosinesSideC(vals.tas, vals.ws, gamma);
      if (!solvedFields.includes('gs')) solvedFields.push('gs');
      changed = true;
    }

    // 4. computeTH: Inputs: TC, WD, WS, TAS -> Output: TH
    if (vals.th === undefined && vals.tc !== undefined && vals.wd !== undefined && vals.ws !== undefined && vals.tas !== undefined && vals.tas > 0) {
      const tcRad = degToRad(vals.tc);
      const wdRad = degToRad(vals.wd);
      let tmp: number;
      if (vals.ws > Math.sqrt(2.0) * vals.tas) {
        tmp = lawOfSinesAngle(vals.tas, tcRad - wdRad, vals.ws) + Math.PI;
      } else {
        tmp = lawOfSinesAngle(vals.tas, wdRad - tcRad, vals.ws);
      }
      vals.th = radToDeg(normAngleRad(tmp + tcRad));
      if (!solvedFields.includes('th')) solvedFields.push('th');
      changed = true;
    }

    // 5. computeTC: Inputs: TH, WD, WS, GS -> Output: TC
    if (vals.tc === undefined && vals.th !== undefined && vals.wd !== undefined && vals.ws !== undefined && vals.gs !== undefined && vals.gs > 0) {
      const thRad = degToRad(vals.th);
      const wdRad = degToRad(vals.wd);
      let tmp: number;
      if (vals.ws > Math.sqrt(2.0) * vals.gs) {
        tmp = lawOfSinesAngle(vals.gs, thRad - wdRad, vals.ws) + Math.PI;
      } else {
        tmp = lawOfSinesAngle(vals.gs, wdRad - thRad, vals.ws);
      }
      vals.tc = radToDeg(normAngleRad(thRad - tmp));
      if (!solvedFields.includes('tc')) solvedFields.push('tc');
      changed = true;
    }

    // 6. computeWindDir: Inputs: TC, TAS, TH, GS -> Output: WD
    if (vals.wd === undefined && vals.tc !== undefined && vals.tas !== undefined && vals.th !== undefined && vals.gs !== undefined) {
      const tcRad = degToRad(vals.tc);
      const thRad = degToRad(vals.th);
      const x = (vals.tas * Math.cos(thRad - tcRad)) - vals.gs;
      const y = vals.tas * Math.sin(thRad - tcRad);
      vals.wd = radToDeg(normAngleRad(tcRad + Math.atan2(y, x)));
      if (!solvedFields.includes('wd')) solvedFields.push('wd');
      changed = true;
    }

    // 7. computeWCA: Inputs: TH, TC -> Output: WCA
    if (vals.wca === undefined && vals.th !== undefined && vals.tc !== undefined) {
      let diff = (vals.th - vals.tc) % 360;
      if (diff > 180) diff -= 360;
      else if (diff < -180) diff += 360;
      vals.wca = diff;
      if (!solvedFields.includes('wca')) solvedFields.push('wca');
      changed = true;
    }

    if (!changed) break;
  }

  // Convert speeds from KTS back to specified output units
  const finalGS = vals.gs !== undefined
    ? round1(convertUnits(vals.gs, 'KTS', params.gsUnit || 'KTS', 'speed'))
    : null;
  const finalTAS = vals.tas !== undefined
    ? round1(convertUnits(vals.tas, 'KTS', params.tasUnit || 'KTS', 'speed'))
    : null;
  const finalWS = vals.ws !== undefined
    ? round1(convertUnits(vals.ws, 'KTS', params.wsUnit || 'KTS', 'speed'))
    : null;
  const finalTC = vals.tc !== undefined ? round1(((vals.tc % 360) + 360) % 360) : null;
  const finalTH = vals.th !== undefined ? round1(((vals.th % 360) + 360) % 360) : null;
  const finalWD = vals.wd !== undefined ? round1(((vals.wd % 360) + 360) % 360) : null;
  const finalWCA = vals.wca !== undefined ? round1(vals.wca) : null;

  return {
    gs: finalGS,
    tas: finalTAS,
    tc: finalTC,
    th: finalTH,
    ws: finalWS,
    wd: finalWD,
    wca: finalWCA,
    solvedFields,
  };
}

// 2. Altitude Calculations (Indicated, Pressure, Density)
export function solveAltitude(params: {
  ialt?: number | null; // Indicated Alt (ft or m)
  baro?: number | null; // Barometric Pressure (inHg, hPa, mb, mmHg)
  palt?: number | null; // Pressure Alt (ft or m)
  oat?: number | null; // Outside Air Temp (F or C)
  ialtUnit?: string;
  baroUnit?: string;
  paltUnit?: string;
  oatUnit?: string;
  daltUnit?: string;
}) {
  const { 
    ialt, baro, palt, oat, 
    ialtUnit = 'FT', 
    baroUnit = 'IN HG', 
    paltUnit = 'FT', 
    oatUnit = '°F', 
    daltUnit = 'FT' 
  } = params;

  let ialtFt = ialt;
  if (ialt != null && (ialtUnit || '').toUpperCase().trim() === 'M') {
    ialtFt = ialt / 0.3048;
  }

  let pressureAltFt = palt != null && (paltUnit || '').toUpperCase().trim() === 'M' ? palt / 0.3048 : palt;
  let baroInHg = baro;

  if (baro != null) {
    const bUnit = (baroUnit || '').toUpperCase().trim();
    if (bUnit === 'HPA' || bUnit === 'MB') {
      baroInHg = baro / 33.8639;
    } else if (bUnit === 'MM HG' || bUnit === 'MMHG') {
      baroInHg = baro / 25.4;
    } else {
      baroInHg = baro;
    }
  }

  if (ialtFt != null && baroInHg != null) {
    // PAlt = IAlt + (29.92 - Baro) * 1000
    pressureAltFt = ialtFt + (29.92 - baroInHg) * 1000;
  }

  if (pressureAltFt != null) {
    const isaTempC = 15 - 0.00198 * pressureAltFt;
    let densityAltFt = null;

    if (oat != null) {
      const oUnit = (oatUnit || '').toUpperCase().trim();
      const oatC = oUnit.includes('C') ? oat : (oat - 32) * (5 / 9);
      // Density Alt = Pressure Alt + 120 * (OAT_C - ISA_C)
      densityAltFt = pressureAltFt + 120 * (oatC - isaTempC);
    }

    const isPaltM = (paltUnit || '').toUpperCase().trim() === 'M';
    const isDaltM = (daltUnit || '').toUpperCase().trim() === 'M';

    return {
      ialt: ialt != null ? Math.round(ialt) : null,
      baro: baro != null ? Math.round(baro * 100) / 100 : null,
      palt: isPaltM ? Math.round(pressureAltFt * 0.3048) : Math.round(pressureAltFt),
      isaTemp: Math.round(isaTempC * 10) / 10,
      oat: oat != null ? Math.round(oat * 10) / 10 : null,
      dalt: densityAltFt != null ? (isDaltM ? Math.round(densityAltFt * 0.3048) : Math.round(densityAltFt)) : null,
    };
  }

  return null;
}

// 3. Airspeed Calculations (TAS, OAT, MACH, TAT, CAS, PAlt) — Subsonic Compressible ISA
// Supports multi-directional solving across any entered combination of parameters.
export interface SolveAirspeedParams {
  tas?: number | null;
  oat?: number | null;
  mach?: number | null;
  tat?: number | null;
  cas?: number | null;
  palt?: number | null;
  tasUnit?: string;
  oatUnit?: string;
  tatUnit?: string;
  casUnit?: string;
  paltUnit?: string;
}

export interface SolveAirspeedResult {
  tas: number | null;
  oat: number | null;
  mach: number | null;
  tat: number | null;
  cas: number | null;
  palt: number | null;
  soundSpeed?: number | null;
  solvedFields: Array<'tas' | 'oat' | 'mach' | 'tat' | 'cas' | 'palt'>;
  error?: string;
}

export function solveAirspeed(params: SolveAirspeedParams): SolveAirspeedResult | null {
  const speedToKts = (val: number | null | undefined, unit?: string): number | null => {
    if (val == null || isNaN(val)) return null;
    const u = (unit || '').toUpperCase().trim();
    if (u === 'MPH') return val * 0.86897624;
    if (u === 'KM/H' || u === 'KPH') return val * 0.5399568;
    if (u === 'M/S') return val * 1.943844;
    return val; // KTS
  };

  const ktsToUnit = (kts: number | null, unit?: string): number | null => {
    if (kts == null || isNaN(kts)) return null;
    const u = (unit || '').toUpperCase().trim();
    if (u === 'MPH') return kts / 0.86897624;
    if (u === 'KM/H' || u === 'KPH') return kts / 0.5399568;
    if (u === 'M/S') return kts / 1.943844;
    return kts;
  };

  const tempToC = (val: number | null | undefined, unit?: string): number | null => {
    if (val == null || isNaN(val)) return null;
    const u = (unit || '').toUpperCase().trim();
    if (u.includes('F')) return ((val - 32) * 5) / 9;
    return val;
  };

  const cToTempUnit = (c: number | null, unit?: string): number | null => {
    if (c == null || isNaN(c)) return null;
    const u = (unit || '').toUpperCase().trim();
    if (u.includes('F')) return (c * 9) / 5 + 32;
    return c;
  };

  const altToFt = (val: number | null | undefined, unit?: string): number | null => {
    if (val == null || isNaN(val)) return null;
    const u = (unit || '').toUpperCase().trim();
    if (u === 'M') return val / 0.3048;
    return val;
  };

  const ftToAltUnit = (ft: number | null, unit?: string): number | null => {
    if (ft == null || isNaN(ft)) return null;
    const u = (unit || '').toUpperCase().trim();
    if (u === 'M') return ft * 0.3048;
    return ft;
  };

  let tasKts = speedToKts(params.tas, params.tasUnit);
  let oatC = tempToC(params.oat, params.oatUnit);
  let mach = (params.mach != null && !isNaN(params.mach)) ? params.mach : null;
  let tatC = tempToC(params.tat, params.tatUnit);
  let casKts = speedToKts(params.cas, params.casUnit);
  let paltFt = altToFt(params.palt, params.paltUnit);

  const initialInputs = {
    hasTas: tasKts != null,
    hasOat: oatC != null,
    hasMach: mach != null,
    hasTat: tatC != null,
    hasCas: casKts != null,
    hasPalt: paltFt != null,
  };

  const inputCount = Object.values(initialInputs).filter(Boolean).length;
  if (inputCount < 2) {
    return null;
  }

  const paltToP = (hFt: number) => {
    if (hFt <= 36089.24) {
      return 1013.25 * Math.pow(Math.max(0, 1 - 0.0000068755856 * hFt), 5.2558797);
    } else {
      return 226.32 * Math.exp(-(hFt - 36089.24) / 20805.8);
    }
  };

  const pToPalt = (p: number) => {
    const delta = Math.max(0.00001, p / 1013.25);
    if (delta >= 0.22336) {
      return (1 - Math.pow(delta, 1 / 5.2558797)) / 0.0000068755856;
    } else {
      return 36089.24 - 20805.8 * Math.log(delta / 0.22336);
    }
  };

  const casToQc = (cas: number) => {
    return 1013.25 * (Math.pow(1 + 0.2 * Math.pow(cas / 661.4786, 2), 3.5) - 1);
  };

  const qcToCas = (qc: number) => {
    if (qc <= 0) return 0;
    const term = Math.pow(qc / 1013.25 + 1, 2 / 7) - 1;
    if (term <= 0) return 0;
    return 661.4786 * Math.sqrt(5 * term);
  };

  // Iterative solver passes to resolve interconnected aerodynamic/thermal relations
  for (let pass = 0; pass < 4; pass++) {
    // 1. OAT & Mach & TAS
    if (mach != null && oatC != null && tasKts == null) {
      const tempK = oatC + 273.15;
      if (tempK > 0) {
        const a = 38.967854 * Math.sqrt(tempK);
        tasKts = mach * a;
      }
    }
    if (tasKts != null && oatC != null && mach == null) {
      const tempK = oatC + 273.15;
      if (tempK > 0) {
        const a = 38.967854 * Math.sqrt(tempK);
        mach = tasKts / a;
      }
    }
    if (tasKts != null && mach != null && mach > 0 && oatC == null) {
      const a = tasKts / mach;
      const tempK = Math.pow(a / 38.967854, 2);
      oatC = tempK - 273.15;
    }

    // 2. Ram rise / TAT & OAT & TAS / Mach
    if (tasKts != null) {
      const ramRise = Math.pow(tasKts / 87.1347, 2);
      if (oatC != null && tatC == null) {
        tatC = oatC + ramRise;
      }
      if (tatC != null && oatC == null) {
        oatC = tatC - ramRise;
      }
    } else if (mach != null) {
      if (oatC != null && tatC == null) {
        const tempK = oatC + 273.15;
        tatC = tempK * (1 + 0.2 * mach * mach) - 273.15;
      }
      if (tatC != null && oatC == null) {
        const tatK = tatC + 273.15;
        const oatK = tatK / (1 + 0.2 * mach * mach);
        oatC = oatK - 273.15;
      }
    }

    // If we have OAT and TAT, deduce Mach
    if (oatC != null && tatC != null && mach == null) {
      const oatK = oatC + 273.15;
      const tatK = tatC + 273.15;
      if (tatK >= oatK && oatK > 0) {
        const ratio = tatK / oatK;
        mach = Math.sqrt(Math.max(0, 5 * (ratio - 1)));
      }
    }

    // 3. Compressibility: CAS & PAlt & Mach
    if (casKts != null && paltFt != null && mach == null) {
      const qc = casToQc(casKts);
      const p = paltToP(paltFt);
      if (p > 0) {
        const ratio = qc / p;
        mach = Math.sqrt(Math.max(0, 5 * (Math.pow(ratio + 1, 2 / 7) - 1)));
      }
    }
    if (mach != null && paltFt != null && casKts == null) {
      const p = paltToP(paltFt);
      const qc = p * (Math.pow(1 + 0.2 * mach * mach, 3.5) - 1);
      casKts = qcToCas(qc);
    }
    if (mach != null && mach > 0 && casKts != null && paltFt == null) {
      const qc = casToQc(casKts);
      const denom = Math.pow(1 + 0.2 * mach * mach, 3.5) - 1;
      if (denom > 0) {
        const p = qc / denom;
        paltFt = pToPalt(p);
      }
    }
  }

  const solvedFields: Array<'tas' | 'oat' | 'mach' | 'tat' | 'cas' | 'palt'> = [];

  const convertedTas = ktsToUnit(tasKts, params.tasUnit);
  const convertedOat = cToTempUnit(oatC, params.oatUnit);
  const convertedTat = cToTempUnit(tatC, params.tatUnit);
  const convertedCas = ktsToUnit(casKts, params.casUnit);
  const convertedPalt = ftToAltUnit(paltFt, params.paltUnit);

  if (!initialInputs.hasTas && convertedTas != null) solvedFields.push('tas');
  if (!initialInputs.hasOat && convertedOat != null) solvedFields.push('oat');
  if (!initialInputs.hasMach && mach != null) solvedFields.push('mach');
  if (!initialInputs.hasTat && convertedTat != null) solvedFields.push('tat');
  if (!initialInputs.hasCas && convertedCas != null) solvedFields.push('cas');
  if (!initialInputs.hasPalt && convertedPalt != null) solvedFields.push('palt');

  let soundSpeed: number | null = null;
  if (oatC != null) {
    soundSpeed = 38.967854 * Math.sqrt(oatC + 273.15);
  }

  return {
    tas: convertedTas != null ? Math.round(convertedTas * 10) / 10 : null,
    oat: convertedOat != null ? Math.round(convertedOat * 10) / 10 : null,
    mach: mach != null ? Math.round(mach * 1000) / 1000 : null,
    tat: convertedTat != null ? Math.round(convertedTat * 10) / 10 : null,
    cas: convertedCas != null ? Math.round(convertedCas * 10) / 10 : null,
    palt: convertedPalt != null ? Math.round(convertedPalt) : null,
    soundSpeed: soundSpeed != null ? Math.round(soundSpeed * 10) / 10 : null,
    solvedFields,
  };
}

// 4. Ground Speed & Time-Speed-Distance (ASA CX-3 Multi-Variable Equation)
// Fields: Dist (Distance), Dur (Duration), GS (Ground Speed)
export interface SolveGroundSpeedParams {
  dist?: number | null;
  dur?: number | string | null;
  timeSec?: number | null;
  gs?: number | null;
  distUnit?: string;
  durUnit?: string;
  gsUnit?: string;
}

export function solveGroundSpeed(params: SolveGroundSpeedParams) {
  const {
    dist,
    dur,
    timeSec,
    gs,
    distUnit = 'NM',
    durUnit = 'HR',
    gsUnit = 'KTS',
  } = params;

  const hasDist = dist != null && !isNaN(Number(dist));
  const hasGs = gs != null && !isNaN(Number(gs));

  let hasDur = false;
  let durHours: number | null = null;
  if (dur != null && dur !== '') {
    if (typeof dur === 'string' && dur.includes(':')) {
      durHours = parseTimeToSeconds(dur) / 3600;
      hasDur = !isNaN(durHours);
    } else {
      const numDur = Number(dur);
      if (!isNaN(numDur)) {
        hasDur = true;
        const du = (durUnit || 'HR').toUpperCase();
        if (du === 'HR' || du === 'HRS') durHours = numDur;
        else if (du === 'MIN') durHours = numDur / 60;
        else if (du === 'SEC') durHours = numDur / 3600;
        else if (du === 'HMS') durHours = numDur / 3600;
        else durHours = numDur;
      }
    }
  } else if (timeSec != null && !isNaN(Number(timeSec))) {
    durHours = Number(timeSec) / 3600;
    hasDur = true;
  }

  // Standard base units: Dist in NM, Dur in Hours, GS in KTS (NM/hr)
  let baseDist: number | null = null;
  if (hasDist) {
    const du = (distUnit || 'NM').toUpperCase();
    const dNum = Number(dist);
    if (du === 'NM') baseDist = dNum;
    else if (du === 'SM') baseDist = dNum * (1609.344 / 1852.0);
    else if (du === 'KM') baseDist = dNum * (1000.0 / 1852.0);
    else if (du === 'FT') baseDist = dNum * (0.3048 / 1852.0);
    else if (du === 'M') baseDist = dNum * (1.0 / 1852.0);
    else baseDist = dNum;
  }

  let baseGs: number | null = null;
  if (hasGs) {
    const gu = (gsUnit || 'KTS').toUpperCase();
    const gNum = Number(gs);
    if (gu === 'KTS') baseGs = gNum;
    else if (gu === 'MPH') baseGs = gNum * (1609.344 / 1852.0);
    else if (gu === 'KM/H' || gu === 'KPH') baseGs = gNum * (1000.0 / 1852.0);
    else if (gu === 'M/S') baseGs = gNum * (3600.0 / 1852.0);
    else if (gu === 'FT/S') baseGs = gNum * (0.3048 * 3600.0 / 1852.0);
    else baseGs = gNum;
  }

  let curDist = baseDist;
  let curDur = durHours;
  let curGs = baseGs;

  // Multi-variable solver: Dist = GS * Dur
  if (curGs != null && curDur != null && curDist == null) {
    curDist = curGs * curDur;
  } else if (curDist != null && curDur != null && curDur > 0 && curGs == null) {
    curGs = curDist / curDur;
  } else if (curDist != null && curGs != null && curGs > 0 && curDur == null) {
    curDur = curDist / curGs;
  }

  const solvedFields: Array<'dist' | 'dur' | 'gs'> = [];

  let outDist: number | null = null;
  if (curDist != null) {
    const du = (distUnit || 'NM').toUpperCase();
    let dOut = curDist;
    if (du === 'NM') dOut = curDist;
    else if (du === 'SM') dOut = curDist / (1609.344 / 1852.0);
    else if (du === 'KM') dOut = curDist / (1000.0 / 1852.0);
    else if (du === 'FT') dOut = curDist / (0.3048 / 1852.0);
    else if (du === 'M') dOut = curDist / (1.0 / 1852.0);

    if (du === 'FT' || du === 'M') {
      outDist = Math.round(dOut);
    } else {
      outDist = Math.round(dOut * 10) / 10;
    }
    if (!hasDist) solvedFields.push('dist');
  }

  let outDur: number | string | null = null;
  if (curDur != null) {
    const du = (durUnit || 'HR').toUpperCase();
    if (du === 'HMS') {
      outDur = formatTimeHMS(Math.round(curDur * 3600));
    } else if (du === 'MIN') {
      outDur = Math.round(curDur * 60 * 10) / 10;
    } else if (du === 'SEC') {
      outDur = Math.round(curDur * 3600);
    } else {
      outDur = Math.round(curDur * 100) / 100;
    }
    if (!hasDur) solvedFields.push('dur');
  }

  let outGs: number | null = null;
  if (curGs != null) {
    const gu = (gsUnit || 'KTS').toUpperCase();
    let gOut = curGs;
    if (gu === 'KTS') gOut = curGs;
    else if (gu === 'MPH') gOut = curGs / (1609.344 / 1852.0);
    else if (gu === 'KM/H' || gu === 'KPH') gOut = curGs / (1000.0 / 1852.0);
    else if (gu === 'M/S') gOut = curGs / (3600.0 / 1852.0);
    else if (gu === 'FT/S') gOut = curGs / (0.3048 * 3600.0 / 1852.0);
    outGs = Math.round(gOut * 10) / 10;
    if (!hasGs) solvedFields.push('gs');
  }

  return {
    dist: outDist,
    dur: outDur,
    timeSec: curDur != null ? Math.round(curDur * 3600) : null,
    gs: outGs,
    solvedFields,
  };
}

// 5. Fuel Consumption (ASA CX-3 Multi-Variable Equation)
// Fields: Vol (Volume), Dur (Duration), Rate (Volume Burn Rate), Wt (Weight), Rate (Weight Burn Rate), Type (Fuel Type)
export interface SolveFuelParams {
  vol?: number | null;
  dur?: number | string | null;
  rateVol?: number | null;
  wt?: number | null;
  rateWt?: number | null;
  fuelType?: string | null;
  volUnit?: string;
  durUnit?: string;
  rateVolUnit?: string;
  wtUnit?: string;
  rateWtUnit?: string;
}

export function solveFuel(params: SolveFuelParams) {
  const {
    vol,
    dur,
    rateVol,
    wt,
    rateWt,
    fuelType = 'Av Gas',
    volUnit = 'US GAL',
    durUnit = 'HR',
    rateVolUnit = 'US GPH',
    wtUnit = 'LBS',
    rateWtUnit = 'LBS/HR',
  } = params;

  // Determine density in lbs per US GAL
  // Av Gas: 6.0 lbs/gal, Jet A: 6.7 lbs/gal, Jet B: 6.5 lbs/gal, Oil: 7.5 lbs/gal
  const typeStr = (fuelType || 'Av Gas').toLowerCase();
  let densityLbsPerGal = 6.0;
  if (typeStr.includes('jet a')) {
    densityLbsPerGal = 6.7;
  } else if (typeStr.includes('jet b')) {
    densityLbsPerGal = 6.5;
  } else if (typeStr.includes('oil')) {
    densityLbsPerGal = 7.5;
  } else {
    densityLbsPerGal = 6.0;
  }

  // Convert inputs to standard base units:
  // Base: Vol in US GAL, Dur in Hours, RateVol in US GPH, Wt in LBS, RateWt in LBS/HR
  const hasVol = vol != null && !isNaN(Number(vol));
  const hasRateVol = rateVol != null && !isNaN(Number(rateVol));
  const hasWt = wt != null && !isNaN(Number(wt));
  const hasRateWt = rateWt != null && !isNaN(Number(rateWt));

  let hasDur = false;
  let durHours: number | null = null;
  if (dur != null && dur !== '') {
    if (typeof dur === 'string' && dur.includes(':')) {
      durHours = parseTimeToSeconds(dur) / 3600;
      hasDur = !isNaN(durHours);
    } else {
      const numDur = Number(dur);
      if (!isNaN(numDur)) {
        hasDur = true;
        const du = (durUnit || 'HR').toUpperCase();
        if (du === 'HR' || du === 'HRS') {
          durHours = numDur;
        } else if (du === 'MIN') {
          durHours = numDur / 60;
        } else if (du === 'SEC') {
          durHours = numDur / 3600;
        } else if (du === 'HMS') {
          durHours = numDur / 3600;
        } else {
          durHours = numDur;
        }
      }
    }
  }

  let baseVol: number | null = null;
  if (hasVol) {
    const vu = (volUnit || 'US GAL').toUpperCase();
    const vNum = Number(vol);
    if (vu === 'US GAL') baseVol = vNum;
    else if (vu === 'IMP GAL') baseVol = vNum * 1.20095;
    else if (vu === 'L') baseVol = vNum / 3.7854118;
    else baseVol = vNum;
  }

  let baseRateVol: number | null = null;
  if (hasRateVol) {
    const rvu = (rateVolUnit || 'US GPH').toUpperCase();
    const rvNum = Number(rateVol);
    if (rvu === 'US GPH') baseRateVol = rvNum;
    else if (rvu === 'IMP GPH') baseRateVol = rvNum * 1.20095;
    else if (rvu === 'LPH') baseRateVol = rvNum / 3.7854118;
    else baseRateVol = rvNum;
  }

  let baseWt: number | null = null;
  if (hasWt) {
    const wtu = (wtUnit || 'LBS').toUpperCase();
    const wNum = Number(wt);
    if (wtu === 'LBS') baseWt = wNum;
    else if (wtu === 'KG') baseWt = wNum * 2.20462262;
    else baseWt = wNum;
  }

  let baseRateWt: number | null = null;
  if (hasRateWt) {
    const rwu = (rateWtUnit || 'LBS/HR').toUpperCase();
    const rwNum = Number(rateWt);
    if (rwu === 'LBS/HR') baseRateWt = rwNum;
    else if (rwu === 'KG/HR') baseRateWt = rwNum * 2.20462262;
    else baseRateWt = rwNum;
  }

  let curVol = baseVol;
  let curDur = durHours;
  let curRateVol = baseRateVol;
  let curWt = baseWt;
  let curRateWt = baseRateWt;

  // Multi-pass solver (interconnected Vol, Dur, RateVol, Wt, RateWt via density)
  for (let pass = 0; pass < 4; pass++) {
    // 1. Density relationships
    if (curVol != null && curWt == null) {
      curWt = curVol * densityLbsPerGal;
    }
    if (curWt != null && curVol == null && densityLbsPerGal > 0) {
      curVol = curWt / densityLbsPerGal;
    }
    if (curRateVol != null && curRateWt == null) {
      curRateWt = curRateVol * densityLbsPerGal;
    }
    if (curRateWt != null && curRateVol == null && densityLbsPerGal > 0) {
      curRateVol = curRateWt / densityLbsPerGal;
    }

    // 2. Volume = RateVol * Dur
    if (curRateVol != null && curDur != null && curVol == null) {
      curVol = curRateVol * curDur;
    }
    if (curVol != null && curDur != null && curDur > 0 && curRateVol == null) {
      curRateVol = curVol / curDur;
    }
    if (curVol != null && curRateVol != null && curRateVol > 0 && curDur == null) {
      curDur = curVol / curRateVol;
    }

    // 3. Weight = RateWt * Dur
    if (curRateWt != null && curDur != null && curWt == null) {
      curWt = curRateWt * curDur;
    }
    if (curWt != null && curDur != null && curDur > 0 && curRateWt == null) {
      curRateWt = curWt / curDur;
    }
    if (curWt != null && curRateWt != null && curRateWt > 0 && curDur == null) {
      curDur = curWt / curRateWt;
    }
  }

  const solvedFields: Array<'vol' | 'dur' | 'rate_vol' | 'wt' | 'rate_wt'> = [];

  let outVol: number | null = null;
  if (curVol != null) {
    const vu = (volUnit || 'US GAL').toUpperCase();
    let vOut = curVol;
    if (vu === 'US GAL') vOut = curVol;
    else if (vu === 'IMP GAL') vOut = curVol / 1.20095;
    else if (vu === 'L') vOut = curVol * 3.7854118;
    outVol = Math.round(vOut * 10) / 10;
    if (!hasVol) solvedFields.push('vol');
  }

  let outDur: number | string | null = null;
  if (curDur != null) {
    const du = (durUnit || 'HR').toUpperCase();
    if (du === 'HMS') {
      outDur = formatTimeHMS(Math.round(curDur * 3600));
    } else if (du === 'MIN') {
      outDur = Math.round(curDur * 60 * 10) / 10;
    } else if (du === 'SEC') {
      outDur = Math.round(curDur * 3600);
    } else {
      outDur = Math.round(curDur * 100) / 100;
    }
    if (!hasDur) solvedFields.push('dur');
  }

  let outRateVol: number | null = null;
  if (curRateVol != null) {
    const rvu = (rateVolUnit || 'US GPH').toUpperCase();
    let rvOut = curRateVol;
    if (rvu === 'US GPH') rvOut = curRateVol;
    else if (rvu === 'IMP GPH') rvOut = curRateVol / 1.20095;
    else if (rvu === 'LPH') rvOut = curRateVol * 3.7854118;
    outRateVol = Math.round(rvOut * 10) / 10;
    if (!hasRateVol) solvedFields.push('rate_vol');
  }

  let outWt: number | null = null;
  if (curWt != null) {
    const wtu = (wtUnit || 'LBS').toUpperCase();
    let wOut = curWt;
    if (wtu === 'LBS') wOut = curWt;
    else if (wtu === 'KG') wOut = curWt / 2.20462262;
    outWt = Math.round(wOut * 10) / 10;
    if (!hasWt) solvedFields.push('wt');
  }

  let outRateWt: number | null = null;
  if (curRateWt != null) {
    const rwu = (rateWtUnit || 'LBS/HR').toUpperCase();
    let rwOut = curRateWt;
    if (rwu === 'LBS/HR') rwOut = curRateWt;
    else if (rwu === 'KG/HR') rwOut = curRateWt / 2.20462262;
    outRateWt = Math.round(rwOut * 10) / 10;
    if (!hasRateWt) solvedFields.push('rate_wt');
  }

  return {
    vol: outVol,
    dur: outDur,
    rate_vol: outRateVol,
    wt: outWt,
    rate_wt: outRateWt,
    type: fuelType || 'Av Gas',
    solvedFields,
  };
}

// 6. Compass Heading
export function solveCompassHeading(params: {
  th?: number | null; // True Heading (0-360)
  var?: number | null; // Magnetic Variation (West positive, East negative)
  mh?: number | null; // Magnetic Heading (0-360)
  dev?: number | null; // Compass Deviation (West positive, East negative)
  ch?: number | null; // Compass Heading (0-360)
  enteredFields?: string[]; // IDs of user-entered fields
}) {
  let th = params.th != null && !isNaN(params.th) ? params.th : null;
  let v = params.var != null && !isNaN(params.var) ? params.var : null;
  let dev = params.dev != null && !isNaN(params.dev) ? params.dev : null;
  let ch = params.ch != null && !isNaN(params.ch) ? params.ch : null;
  let mh: number | null = null;

  const entered = new Set(params.enteredFields || []);
  const solved: string[] = [];

  // Helper normalize angle to 0..360
  const norm360 = (val: number) => {
    let a = val % 360;
    if (a < 0) a += 360;
    return Math.round(a * 10) / 10;
  };

  // Helper normalize angle to -180..+180
  const norm180 = (val: number) => {
    let a = val % 360;
    if (a > 180) a -= 360;
    if (a < -180) a += 360;
    return Math.round(a * 10) / 10;
  };

  // Authentic CX-3 multi-directional equations:
  // MHdg = THdg + Var (West is positive, East is negative)
  // CHdg = MHdg + Dev = THdg + Var + Dev
  // THdg = CHdg - Dev - Var
  // Dev = CHdg - Var - THdg
  // Var = CHdg - Dev - THdg

  // 1. Solve True Heading if CH, Var, Dev are known and TH is not entered
  if (!entered.has('th') && ch != null && v != null && dev != null) {
    th = norm360(ch - dev - v);
    solved.push('th');
  }

  // 2. Solve Deviation if TH, Var, CH are known and Dev is not entered
  if (!entered.has('dev') && th != null && v != null && ch != null) {
    dev = norm180(ch - v - th);
    solved.push('dev');
  }

  // 3. Solve Variation if TH, Dev, CH are known and Var is not entered
  if (!entered.has('var') && th != null && dev != null && ch != null) {
    v = norm180(ch - dev - th);
    solved.push('var');
  }

  // 4. Solve Compass Heading if TH, Var, Dev are known and CH is not entered
  if (!entered.has('ch') && th != null && v != null && dev != null) {
    ch = norm360(th + v + dev);
    solved.push('ch');
  }

  // 5. Magnetic Heading (MHdg) is calculated whenever TH & Var or CH & Dev are known
  if (th != null && v != null) {
    mh = norm360(th + v);
    solved.push('mh');
  } else if (ch != null && dev != null) {
    mh = norm360(ch - dev);
    solved.push('mh');
  }

  return {
    th: th != null ? norm360(th) : null,
    var: v != null ? norm180(v) : null,
    mh: mh != null ? norm360(mh) : null,
    dev: dev != null ? norm180(dev) : null,
    ch: ch != null ? norm360(ch) : null,
    solvedFields: solved,
  };
}

// 7. Wind Component (Runway / Crosswind / Headwind)
export function solveWindComponent(params: {
  rwyHdg: number; // Runway magnetic heading (deg) or runway number (01-36 or 001-360)
  wd: number; // Wind direction (deg, FROM)
  ws: number; // Wind speed (kts or active speed unit)
}) {
  let rwy = params.rwyHdg;
  if (rwy > 0 && rwy <= 36) {
    rwy = rwy * 10;
  }
  const angleDiff = degToRad(params.wd - rwy);
  // CX-3 convention:
  // Crosswind: negative indicates left crosswind, positive indicates right crosswind
  // Headwind: positive indicates headwind, negative indicates tailwind
  const crosswind = Math.round(Math.abs(params.ws * Math.sin(angleDiff)) * 10) / 10;
  const headwind = Math.round(params.ws * Math.cos(angleDiff) * 10) / 10;
  const side = Math.sin(angleDiff) > 0 ? 'Right' : 'Left';
  const headOrTail = headwind >= 0 ? 'Headwind' : 'Tailwind';

  return {
    crosswind,
    headwind,
    side,
    headOrTail,
  };
}

// 8. Climb & Descent (ASA CX-3 Multi-Variable Equation)
// Fields: Dist, Desc, GS, RoC/D, AoC/D, Rat
export interface SolveClimbDescentParams {
  dist?: number | null;
  desc?: number | null;
  gs?: number | null;
  roc?: number | null;
  aoc?: number | null;
  rat?: number | null;

  distUnit?: string;
  descUnit?: string;
  gsUnit?: string;
  rocUnit?: string;
  aocUnit?: string;
}

export function solveClimbDescent(params: SolveClimbDescentParams) {
  const distVal = params.dist;
  const descVal = params.desc;
  const gsVal = params.gs;
  const rocVal = params.roc;
  const aocVal = params.aoc;
  const ratVal = params.rat;

  const distUnit = (params.distUnit || 'NM').toUpperCase();
  const descUnit = (params.descUnit || 'FT').toUpperCase();
  const gsUnit = (params.gsUnit || 'KTS').toUpperCase();
  const rocUnit = (params.rocUnit || 'FPM').toUpperCase();
  const aocUnit = (params.aocUnit || 'FT/NM').toUpperCase();

  const hasDist = distVal != null && !isNaN(Number(distVal)) && Number(distVal) > 0;
  const hasDesc = descVal != null && !isNaN(Number(descVal)) && Number(descVal) > 0;
  const hasGs = gsVal != null && !isNaN(Number(gsVal)) && Number(gsVal) > 0;
  const hasRoc = rocVal != null && !isNaN(Number(rocVal)) && Number(rocVal) > 0;
  const hasAoc = aocVal != null && !isNaN(Number(aocVal)) && Number(aocVal) > 0;
  const hasRat = ratVal != null && !isNaN(Number(ratVal)) && Number(ratVal) > 0;

  // Convert inputs to SI base units:
  // D (meters), h (meters), Vg (m/s), Vz (m/s), slope (dimensionless), R (dimensionless)
  let dMeters: number | null = null;
  if (hasDist) {
    const d = Number(distVal);
    if (distUnit === 'NM') dMeters = d * 1852;
    else if (distUnit === 'SM') dMeters = d * 1609.344;
    else if (distUnit === 'KM') dMeters = d * 1000;
    else if (distUnit === 'M') dMeters = d;
    else if (distUnit === 'FT') dMeters = d * 0.3048;
    else dMeters = d * 1852;
  }

  let hMeters: number | null = null;
  if (hasDesc) {
    const h = Number(descVal);
    if (descUnit === 'FT') hMeters = h * 0.3048;
    else if (descUnit === 'M') hMeters = h;
    else hMeters = h * 0.3048;
  }

  let vgMs: number | null = null;
  if (hasGs) {
    const g = Number(gsVal);
    if (gsUnit === 'KTS') vgMs = g * (1852 / 3600);
    else if (gsUnit === 'MPH') vgMs = g * (1609.344 / 3600);
    else if (gsUnit === 'KM/H') vgMs = g * (1000 / 3600);
    else if (gsUnit === 'M/S') vgMs = g;
    else if (gsUnit === 'FT/S') vgMs = g * 0.3048;
    else vgMs = g * (1852 / 3600);
  }

  let vzMs: number | null = null;
  if (hasRoc) {
    const r = Number(rocVal);
    if (rocUnit === 'FPM') vzMs = r * (0.3048 / 60);
    else if (rocUnit === 'M/S') vzMs = r;
    else if (rocUnit === 'FT/S') vzMs = r * 0.3048;
    else if (rocUnit === 'M/M') vzMs = r / 60;
    else vzMs = r * (0.3048 / 60);
  }

  let slope: number | null = null;
  if (hasAoc) {
    const a = Number(aocVal);
    if (aocUnit === 'FT/NM') slope = a * (0.3048 / 1852);
    else if (aocUnit === 'M/KM') slope = a * (1 / 1000);
    else if (aocUnit === '%') slope = a / 100;
    else if (aocUnit === '°') slope = Math.tan((a * Math.PI) / 180);
    else slope = a * (0.3048 / 1852);
  }

  let ratio: number | null = null;
  if (hasRat) {
    ratio = Number(ratVal);
  }

  // Iterative deduction loop (up to 4 passes)
  for (let pass = 0; pass < 4; pass++) {
    // 1. slope <-> ratio
    if (slope != null && ratio == null && slope > 0) {
      ratio = 1 / slope;
    } else if (ratio != null && slope == null && ratio > 0) {
      slope = 1 / ratio;
    }

    // 2. triad (dMeters, hMeters, slope)
    if (dMeters != null && hMeters != null && slope == null && dMeters > 0) {
      slope = hMeters / dMeters;
      ratio = 1 / slope;
    } else if (hMeters != null && slope != null && dMeters == null && slope > 0) {
      dMeters = hMeters / slope;
    } else if (dMeters != null && slope != null && hMeters == null) {
      hMeters = dMeters * slope;
    }

    // 3. triad (vgMs, vzMs, slope)
    if (vzMs != null && vgMs != null && slope == null && vgMs > 0) {
      slope = vzMs / vgMs;
      ratio = 1 / slope;
    } else if (vzMs != null && slope != null && vgMs == null && slope > 0) {
      vgMs = vzMs / slope;
    } else if (vgMs != null && slope != null && vzMs == null) {
      vzMs = vgMs * slope;
    }

    // 4. time = dMeters / vgMs = hMeters / vzMs
    let timeSec: number | null = null;
    if (dMeters != null && vgMs != null && vgMs > 0) {
      timeSec = dMeters / vgMs;
    } else if (hMeters != null && vzMs != null && vzMs > 0) {
      timeSec = hMeters / vzMs;
    }

    if (timeSec != null && timeSec > 0) {
      if (hMeters == null && vzMs != null) {
        hMeters = vzMs * timeSec;
      }
      if (vzMs == null && hMeters != null) {
        vzMs = hMeters / timeSec;
      }
      if (dMeters == null && vgMs != null) {
        dMeters = vgMs * timeSec;
      }
      if (vgMs == null && dMeters != null) {
        vgMs = dMeters / timeSec;
      }
    }
  }

  const solvedFields: Array<'dist' | 'desc' | 'gs' | 'roc' | 'aoc' | 'rat'> = [];

  // Convert outputs back to target units
  let outDist: number | null = null;
  if (dMeters != null) {
    let d = dMeters;
    if (distUnit === 'NM') d = dMeters / 1852;
    else if (distUnit === 'SM') d = dMeters / 1609.344;
    else if (distUnit === 'KM') d = dMeters / 1000;
    else if (distUnit === 'M') d = dMeters;
    else if (distUnit === 'FT') d = dMeters / 0.3048;

    outDist = (distUnit === 'FT' || distUnit === 'M') ? Math.round(d) : Math.round(d * 10) / 10;
    if (!hasDist) solvedFields.push('dist');
  }

  let outDesc: number | null = null;
  if (hMeters != null) {
    let h = hMeters;
    if (descUnit === 'FT') h = hMeters / 0.3048;
    else if (descUnit === 'M') h = hMeters;

    outDesc = Math.round(h);
    if (!hasDesc) solvedFields.push('desc');
  }

  let outGs: number | null = null;
  if (vgMs != null) {
    let g = vgMs;
    if (gsUnit === 'KTS') g = vgMs / (1852 / 3600);
    else if (gsUnit === 'MPH') g = vgMs / (1609.344 / 3600);
    else if (gsUnit === 'KM/H') g = vgMs / (1000 / 3600);
    else if (gsUnit === 'M/S') g = vgMs;
    else if (gsUnit === 'FT/S') g = vgMs / 0.3048;

    outGs = Math.round(g);
    if (!hasGs) solvedFields.push('gs');
  }

  let outRoc: number | null = null;
  if (vzMs != null) {
    let r = vzMs;
    if (rocUnit === 'FPM') r = vzMs / (0.3048 / 60);
    else if (rocUnit === 'M/S') r = vzMs;
    else if (rocUnit === 'FT/S') r = vzMs / 0.3048;
    else if (rocUnit === 'M/M') r = vzMs * 60;

    outRoc = (rocUnit === 'FPM' || rocUnit === 'M/M') ? Math.round(r) : Math.round(r * 10) / 10;
    if (!hasRoc) solvedFields.push('roc');
  }

  let outAoc: number | null = null;
  if (slope != null) {
    let a = slope;
    if (aocUnit === 'FT/NM') a = slope / (0.3048 / 1852);
    else if (aocUnit === 'M/KM') a = slope * 1000;
    else if (aocUnit === '%') a = slope * 100;
    else if (aocUnit === '°') a = (Math.atan(slope) * 180) / Math.PI;

    outAoc = Math.round(a * 10) / 10;
    if (!hasAoc) solvedFields.push('aoc');
  }

  let outRat: number | null = null;
  if (ratio != null) {
    outRat = Math.round(ratio * 10) / 10;
    if (!hasRat) solvedFields.push('rat');
  }

  return {
    dist: outDist,
    desc: outDesc,
    gs: outGs,
    roc: outRoc,
    aoc: outAoc,
    rat: outRat,
    solvedFields,
  };
}

// 9. Glide Ratio (ASA CX-3 Multi-Variable Equation)
// Fields: Rat (Glide Ratio, e.g. 9:1), Desc (Descent/Altitude Lost), Dist (Glide Distance)
export interface SolveGlideParams {
  rat?: number | null;
  ratio?: number | null;
  desc?: number | null;
  altLost?: number | null;
  dist?: number | null;
  descUnit?: string;
  distUnit?: string;
}

export function solveGlide(params: SolveGlideParams) {
  const ratVal = params.rat != null ? params.rat : params.ratio;
  const descVal = params.desc != null ? params.desc : params.altLost;
  const distVal = params.dist;
  const descUnit = (params.descUnit || 'FT').toUpperCase();
  const distUnit = (params.distUnit || 'NM').toUpperCase();

  const hasRat = ratVal != null && !isNaN(Number(ratVal)) && Number(ratVal) > 0;
  const hasDesc = descVal != null && !isNaN(Number(descVal)) && Number(descVal) > 0;
  const hasDist = distVal != null && !isNaN(Number(distVal)) && Number(distVal) > 0;

  // Convert Desc to meters
  let descMeters: number | null = null;
  if (hasDesc) {
    const dNum = Number(descVal);
    if (descUnit === 'FT') descMeters = dNum * 0.3048;
    else if (descUnit === 'M') descMeters = dNum;
    else descMeters = dNum * 0.3048;
  }

  // Convert Dist to meters
  let distMeters: number | null = null;
  if (hasDist) {
    const dNum = Number(distVal);
    if (distUnit === 'NM') distMeters = dNum * 1852;
    else if (distUnit === 'SM') distMeters = dNum * 1609.344;
    else if (distUnit === 'KM') distMeters = dNum * 1000;
    else if (distUnit === 'M') distMeters = dNum;
    else if (distUnit === 'FT') distMeters = dNum * 0.3048;
    else distMeters = dNum * 1852;
  }

  let r = hasRat ? Number(ratVal) : null;
  let curDescM = descMeters;
  let curDistM = distMeters;

  // Solve missing variable
  if (r != null && curDescM != null && curDistM == null) {
    curDistM = curDescM * r;
  } else if (r != null && curDistM != null && curDescM == null) {
    curDescM = curDistM / r;
  } else if (curDescM != null && curDistM != null && r == null) {
    r = curDistM / curDescM;
  }

  const solvedFields: Array<'rat' | 'desc' | 'dist' | 'ratio' | 'altLost'> = [];

  let outRat: number | null = null;
  if (r != null) {
    outRat = Math.round(r * 10) / 10;
    if (!hasRat) {
      solvedFields.push('rat');
      solvedFields.push('ratio');
    }
  }

  let outDesc: number | null = null;
  if (curDescM != null) {
    let dOut = curDescM;
    if (descUnit === 'FT') dOut = curDescM / 0.3048;
    else if (descUnit === 'M') dOut = curDescM;
    outDesc = Math.round(dOut);
    if (!hasDesc) {
      solvedFields.push('desc');
      solvedFields.push('altLost');
    }
  }

  let outDist: number | null = null;
  if (curDistM != null) {
    let dOut = curDistM;
    if (distUnit === 'NM') dOut = curDistM / 1852;
    else if (distUnit === 'SM') dOut = curDistM / 1609.344;
    else if (distUnit === 'KM') dOut = curDistM / 1000;
    else if (distUnit === 'M') dOut = curDistM;
    else if (distUnit === 'FT') dOut = curDistM / 0.3048;

    if (distUnit === 'FT' || distUnit === 'M') {
      outDist = Math.round(dOut);
    } else {
      outDist = Math.round(dOut * 10) / 10;
    }
    if (!hasDist) {
      solvedFields.push('dist');
    }
  }

  return {
    rat: outRat,
    ratio: outRat,
    desc: outDesc,
    altLost: outDesc,
    dist: outDist,
    solvedFields,
  };
}

// 10. Cloud Base (OAT, Dewp, AGL)
export function solveCloudBase(params: {
  oat?: number | null;
  dewp?: number | null;
  agl?: number | null;
  oatUnit?: string;
  dewpUnit?: string;
  aglUnit?: string;
  temp?: number;
  dewPoint?: number;
}): {
  oat: number | null;
  dewp: number | null;
  agl: number | null;
  spread?: number;
  cloudBaseAGL?: number;
  solvedField?: 'agl' | 'dewp' | 'oat' | null;
} | null {
  const oatUnit = (params.oatUnit || '°F').trim();
  const dewpUnit = (params.dewpUnit || '°F').trim();
  const aglUnit = (params.aglUnit || 'FT').trim();

  const oat = params.oat !== undefined ? params.oat : (params.temp !== undefined ? params.temp : null);
  const dewp = params.dewp !== undefined ? params.dewp : (params.dewPoint !== undefined ? params.dewPoint : null);
  const agl = params.agl !== undefined ? params.agl : null;

  // Case 1: Solve AGL from OAT and Dewp
  if (oat !== null && dewp !== null) {
    if (oatUnit.includes('C') && dewpUnit.includes('C')) {
      const spreadC = oat - dewp;
      const aglFt = (spreadC / 2.5) * 1000;
      const computedAgl = aglUnit === 'M' ? Math.round(aglFt * 0.3048) : Math.round(aglFt);
      return {
        oat,
        dewp,
        agl: Math.max(0, computedAgl),
        spread: Math.round(spreadC * 10) / 10,
        cloudBaseAGL: Math.max(0, computedAgl),
        solvedField: 'agl',
      };
    } else {
      const oatF = oatUnit.includes('C') ? (oat * 9) / 5 + 32 : oat;
      const dewpF = dewpUnit.includes('C') ? (dewp * 9) / 5 + 32 : dewp;
      const spreadF = oatF - dewpF;
      const aglFt = (spreadF / 4.4) * 1000;
      const computedAgl = aglUnit === 'M' ? Math.round(aglFt * 0.3048) : Math.round(aglFt);
      return {
        oat,
        dewp,
        agl: Math.max(0, computedAgl),
        spread: Math.round(spreadF * 10) / 10,
        cloudBaseAGL: Math.max(0, computedAgl),
        solvedField: 'agl',
      };
    }
  }

  // Case 2: Solve Dewp from OAT and AGL
  if (oat !== null && agl !== null) {
    const aglFt = aglUnit === 'M' ? agl / 0.3048 : agl;
    if (oatUnit.includes('C')) {
      const dewpC = oat - (aglFt / 1000) * 2.5;
      const computedDewp = dewpUnit.includes('C')
        ? Math.round(dewpC * 10) / 10
        : Math.round(((dewpC * 9) / 5 + 32) * 10) / 10;
      return {
        oat,
        dewp: computedDewp,
        agl,
        solvedField: 'dewp',
      };
    } else {
      const dewpF = oat - (aglFt / 1000) * 4.4;
      const computedDewp = dewpUnit.includes('C')
        ? Math.round((((dewpF - 32) * 5) / 9) * 10) / 10
        : Math.round(dewpF * 10) / 10;
      return {
        oat,
        dewp: computedDewp,
        agl,
        solvedField: 'dewp',
      };
    }
  }

  // Case 3: Solve OAT from Dewp and AGL
  if (dewp !== null && agl !== null) {
    const aglFt = aglUnit === 'M' ? agl / 0.3048 : agl;
    if (dewpUnit.includes('C')) {
      const oatC = dewp + (aglFt / 1000) * 2.5;
      const computedOat = oatUnit.includes('C')
        ? Math.round(oatC * 10) / 10
        : Math.round(((oatC * 9) / 5 + 32) * 10) / 10;
      return {
        oat: computedOat,
        dewp,
        agl,
        solvedField: 'oat',
      };
    } else {
      const oatF = dewp + (aglFt / 1000) * 4.4;
      const computedOat = oatUnit.includes('C')
        ? Math.round((((oatF - 32) * 5) / 9) * 10) / 10
        : Math.round(oatF * 10) / 10;
      return {
        oat: computedOat,
        dewp,
        agl,
        solvedField: 'oat',
      };
    }
  }

  return null;
}

// 11. Standard Atmosphere (Alt, Baro, OAT)
export function solveStdAtmosphere(input: number | {
  alt?: number | null;
  baro?: number | null;
  oat?: number | null;
  altUnit?: string;
  baroUnit?: string;
  oatUnit?: string;
  altFt?: number;
}): {
  alt: number | null;
  baro: number | null;
  oat: number | null;
  altFt?: number;
  isaTemp?: number;
  isaPressHpa?: number;
  isaPressInHg?: number;
  densityRatio?: number;
  speedOfSoundKts?: number;
  solvedFields?: ('alt' | 'baro' | 'oat')[];
  warning?: string;
} | null {
  if (typeof input === 'number') {
    const altFt = input;
    const aboveTropo = altFt > CONSTANTS.Tropopause_ft;
    const isaTemp = 15 - 0.0019812 * altFt;
    const pressRatio = Math.pow(Math.max(0, 1 - 0.000006875585 * altFt), 5.25588);
    const isaPressHpa = 1013.25 * pressRatio;
    const isaPressInHg = 29.9213 * pressRatio;
    const tempK = isaTemp + 273.15;
    const densityRatio = pressRatio * (288.15 / Math.max(1, tempK));
    const speedOfSoundKts = 38.967 * Math.sqrt(Math.max(1, tempK));

    return {
      alt: altFt,
      baro: Math.round(isaPressInHg * 100) / 100,
      oat: Math.round(isaTemp * 10) / 10,
      altFt,
      isaTemp: Math.round(isaTemp * 10) / 10,
      isaPressHpa: Math.round(isaPressHpa * 10) / 10,
      isaPressInHg: Math.round(isaPressInHg * 100) / 100,
      densityRatio: Math.round(densityRatio * 1000) / 1000,
      speedOfSoundKts: Math.round(speedOfSoundKts * 10) / 10,
      solvedFields: ['baro', 'oat'],
      ...(aboveTropo ? { warning: `Values above ${CONSTANTS.Tropopause_ft.toLocaleString()} ft are extrapolated` } : {}),
    };
  }

  const altUnit = (input.altUnit || 'FT').trim().toUpperCase();
  const baroUnit = (input.baroUnit || 'IN HG').trim().toUpperCase();
  const oatUnit = (input.oatUnit || '°C').trim();

  const alt = input.alt !== undefined ? input.alt : (input.altFt !== undefined ? input.altFt : null);
  const baro = input.baro !== undefined ? input.baro : null;
  const oat = input.oat !== undefined ? input.oat : null;

  // Case 1: Alt provided -> calculate Baro and OAT
  if (alt !== null && !isNaN(alt)) {
    const altFt = altUnit === 'M' ? alt / 0.3048 : alt;
    let baroInHg: number;
    let tempC: number;

    if (altFt <= CONSTANTS.Tropopause_ft) {
      tempC = 15 - 0.0019812 * altFt;
      const pressRatio = Math.pow(Math.max(0, 1 - 0.000006875585 * altFt), 5.25588);
      baroInHg = 29.92126 * pressRatio;
    } else {
      tempC = -56.5;
      const pTropo = 6.6832;
      baroInHg = pTropo * Math.exp(-0.00004806 * (altFt - CONSTANTS.Tropopause_ft));
    }

    const computedBaro = (baroUnit === 'MB' || baroUnit === 'HPA')
      ? Math.round(baroInHg * 33.8638866667 * 10) / 10
      : Math.round(baroInHg * 100) / 100;

    const computedOat = oatUnit.includes('F')
      ? Math.round(((tempC * 9) / 5 + 32) * 10) / 10
      : Math.round(tempC * 10) / 10;

    return {
      alt,
      baro: computedBaro,
      oat: computedOat,
      altFt,
      isaTemp: Math.round(tempC * 10) / 10,
      isaPressInHg: Math.round(baroInHg * 100) / 100,
      solvedFields: ['baro', 'oat'],
    };
  }

  // Case 2: Baro provided -> calculate Alt and OAT
  if (baro !== null && !isNaN(baro)) {
    const baroInHg = (baroUnit === 'MB' || baroUnit === 'HPA') ? baro / 33.8638866667 : baro;
    let altFt: number;

    if (baroInHg >= 6.6832) {
      const pRatio = Math.max(0.0001, baroInHg / 29.92126);
      altFt = (1 - Math.pow(pRatio, 0.190263)) / 0.000006875585;
    } else {
      altFt = CONSTANTS.Tropopause_ft - Math.log(Math.max(0.00001, baroInHg) / 6.6832) / 0.00004806;
    }

    const computedAlt = altUnit === 'M' ? Math.round(altFt * 0.3048) : Math.round(altFt);
    const tempC = altFt <= CONSTANTS.Tropopause_ft ? 15 - 0.0019812 * altFt : -56.5;
    const computedOat = oatUnit.includes('F')
      ? Math.round(((tempC * 9) / 5 + 32) * 10) / 10
      : Math.round(tempC * 10) / 10;

    return {
      alt: computedAlt,
      baro,
      oat: computedOat,
      altFt,
      isaTemp: Math.round(tempC * 10) / 10,
      isaPressInHg: Math.round(baroInHg * 100) / 100,
      solvedFields: ['alt', 'oat'],
    };
  }

  // Case 3: OAT provided -> calculate Alt and Baro (within troposphere)
  if (oat !== null && !isNaN(oat)) {
    const tempC = oatUnit.includes('F') ? ((oat - 32) * 5) / 9 : oat;
    if (tempC > -56.5) {
      const altFt = Math.max(0, (15 - tempC) / 0.0019812);
      const computedAlt = altUnit === 'M' ? Math.round(altFt * 0.3048) : Math.round(altFt);
      const pressRatio = Math.pow(Math.max(0, 1 - 0.000006875585 * altFt), 5.25588);
      const baroInHg = 29.92126 * pressRatio;
      const computedBaro = (baroUnit === 'MB' || baroUnit === 'HPA')
        ? Math.round(baroInHg * 33.8638866667 * 10) / 10
        : Math.round(baroInHg * 100) / 100;

      return {
        alt: computedAlt,
        baro: computedBaro,
        oat,
        altFt,
        isaTemp: Math.round(tempC * 10) / 10,
        isaPressInHg: Math.round(baroInHg * 100) / 100,
        solvedFields: ['alt', 'baro'],
      };
    }
  }

  return null;
}

// 12. Holding Pattern Entry Resolver - ASA CX-3 Equations
export function solveHoldingPattern(params: {
  turnDir: 'Right' | 'Left';
  head?: number | null;
  hold?: number | null;
  inbound?: number | null;
}) {
  let hold = params.hold !== null && params.hold !== undefined && !isNaN(params.hold)
    ? ((params.hold % 360) + 360) % 360
    : null;
  let inbound = params.inbound !== null && params.inbound !== undefined && !isNaN(params.inbound)
    ? ((params.inbound % 360) + 360) % 360
    : null;
  const head = params.head !== null && params.head !== undefined && !isNaN(params.head)
    ? ((params.head % 360) + 360) % 360
    : null;

  const solvedFields: string[] = [];

  // Calculate reciprocal course (Opposite Course equation)
  if (hold !== null && inbound === null) {
    inbound = (hold + 180) % 360;
    solvedFields.push('inbound');
  } else if (inbound !== null && hold === null) {
    hold = (inbound + 180) % 360;
    solvedFields.push('hold');
  }

  // Calculate recommended entry pattern (ComputeEntryPattern)
  let entry: 'Direct' | 'Parallel' | 'Teardrop' | null = null;
  let sectorCode: 1 | 2 | 3 | null = null;
  let description: string | null = null;

  if (head !== null && hold !== null) {
    const tmp = ((hold - head) % 360 + 360) % 360;
    if (params.turnDir === 'Right') {
      if (tmp >= 70 && tmp <= 250) {
        entry = 'Direct';
        sectorCode = 3;
        description = 'Direct Entry';
      } else if (tmp > 250) {
        entry = 'Parallel';
        sectorCode = 1;
        description = 'Parallel Entry';
      } else {
        entry = 'Teardrop';
        sectorCode = 2;
        description = 'Teardrop Entry';
      }
    } else {
      if (tmp >= 110 && tmp <= 290) {
        entry = 'Direct';
        sectorCode = 3;
        description = 'Direct Entry';
      } else if (tmp < 110) {
        entry = 'Parallel';
        sectorCode = 1;
        description = 'Parallel Entry';
      } else {
        entry = 'Teardrop';
        sectorCode = 2;
        description = 'Teardrop Entry';
      }
    }
    solvedFields.push('entry');
  }

  return {
    hold: hold !== null ? Math.round(hold * 10) / 10 : null,
    inbound: inbound !== null ? Math.round(inbound * 10) / 10 : null,
    head: head !== null ? Math.round(head * 10) / 10 : null,
    turnDir: params.turnDir,
    entry,
    sectorCode,
    description,
    solvedFields,
  };
}

// 13. Weight and Balance
export function solveWeightBalance(stations: { name: string; weight: number; arm: number }[]) {
  let totalWeight = 0;
  let totalMoment = 0;

  stations.forEach(s => {
    totalWeight += s.weight || 0;
    totalMoment += (s.weight || 0) * (s.arm || 0);
  });

  const cg = totalWeight > 0 ? totalMoment / totalWeight : 0;

  return {
    totalWeight: Math.round(totalWeight * 10) / 10,
    totalMoment: Math.round(totalMoment * 10) / 10,
    cg: Math.round(cg * 100) / 100,
  };
}

// 14. Unit Conversions
export function convertUnits(val: number, fromUnit: string, toUnit: string, category: string): number {
  if (fromUnit === toUnit || isNaN(val)) return val;

  // Temperature
  if (category === 'temperature') {
    if (fromUnit === 'C' && toUnit === 'F') return (val * 9) / 5 + 32;
    if (fromUnit === 'F' && toUnit === 'C') return ((val - 32) * 5) / 9;
  }

  // Distance: normalize to Meters
  const distMeters: Record<string, number> = {
    'NM': 1852.0,
    'SM': 1609.344,
    'KM': 1000.0,
    'FT': 0.3048,
    'M': 1.0,
    'IN': 0.0254,
  };
  if (category === 'distance' && distMeters[fromUnit] && distMeters[toUnit]) {
    const inMeters = val * distMeters[fromUnit];
    return inMeters / distMeters[toUnit];
  }

  // Speed: normalize to KTS
  const speedKts: Record<string, number> = {
    'KTS': 1.0,
    'MPH': 0.868976,
    'KM/H': 0.539957,
    'M/S': 1.94384,
  };
  if (category === 'speed' && speedKts[fromUnit] && speedKts[toUnit]) {
    const inKts = val * speedKts[fromUnit];
    return inKts / speedKts[toUnit];
  }

  // Volume & Weight: normalize to Gallons. Fuel weights use the densities in
  // CONSTANTS; use AVGAS KG / JETA KG explicitly (plain 'KG' is a deprecated
  // alias that assumes AvGas density).
  const volGal: Record<string, number> = {
    'US GAL': 1.0,
    'IMP GAL': 1.20095,
    'L': 0.264172,
    'AVGAS LB': 1 / CONSTANTS.AvGas_lb_per_gal,
    'JETA LB': 1 / CONSTANTS.JetA_lb_per_gal,
    'AVGAS KG': 2.20462 / CONSTANTS.AvGas_lb_per_gal,
    'JETA KG': 2.20462 / CONSTANTS.JetA_lb_per_gal,
    'KG': 2.20462 / CONSTANTS.AvGas_lb_per_gal, // deprecated alias (AvGas)
  };
  if (category === 'volume_weight' && volGal[fromUnit] && volGal[toUnit]) {
    const inGal = val * volGal[fromUnit];
    return inGal / volGal[toUnit];
  }

  // Pressure: normalize to inHg
  const pressInHg: Record<string, number> = {
    'inHg': 1.0,
    'hPa': 1 / 33.8639,
    'mb': 1 / 33.8639,
    'PSI': 2.03602,
  };
  if (category === 'pressure' && pressInHg[fromUnit] && pressInHg[toUnit]) {
    const inInHg = val * pressInHg[fromUnit];
    return inInHg / pressInHg[toUnit];
  }

  // Climb rate: normalize to FPM
  const rocRate: Record<string, number> = {
    'FPM': 1.0,
    'M/S': 196.85,
    'KM/H': 54.6807,
  };
  if (category === 'climb_rate' && rocRate[fromUnit] && rocRate[toUnit]) {
    const inFpm = val * rocRate[fromUnit];
    return inFpm / rocRate[toUnit];
  }

  return val;
}

// DMS formatting & parsing for CX-3 Angle field
export function formatDms(deg: number): string {
  if (isNaN(deg)) return '00:00:00';
  const sign = deg < 0 ? '-' : '';
  const abs = Math.abs(deg);
  const d = Math.floor(abs);
  const mRemainder = (abs - d) * 60;
  const m = Math.floor(mRemainder);
  const s = Math.round((mRemainder - m) * 60);
  return `${sign}${d.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
}

export function parseDms(dms: string): number {
  if (!dms) return 0;
  const parts = dms.split(':').map(p => parseFloat(p.trim()) || 0);
  if (parts.length === 3) {
    return parts[0] + parts[1] / 60 + parts[2] / 3600;
  } else if (parts.length === 2) {
    return parts[0] + parts[1] / 60;
  } else if (parts.length === 1) {
    return parts[0];
  }
  return 0;
}

// Convert value between units for all CX-3 Unit Conversion variables and equation fields
export function convertUnitFieldValue(
  val: number | string | null,
  fromUnit: string,
  toUnit: string,
  fieldId?: string
): number | string | null {
  if (val === null || val === undefined || val === '') return null;
  const fU = (fromUnit || '').trim().toUpperCase();
  const tU = (toUnit || '').trim().toUpperCase();
  if (fU === tU) return val;

  // 1. Duration (dur)
  const isDuration = fieldId === 'dur' || fieldId === 'time' || fieldId === 'ete' ||
    (['HMS', 'HR', 'MIN', 'SEC'].includes(fU) && ['HMS', 'HR', 'MIN', 'SEC'].includes(tU));
  if (isDuration) {
    let seconds = 0;
    if (typeof val === 'string' && val.includes(':')) {
      seconds = parseTimeToSeconds(val);
    } else {
      const num = typeof val === 'number' ? val : parseFloat(val);
      if (isNaN(num)) return val;
      if (fU === 'HR') seconds = num * 3600;
      else if (fU === 'MIN') seconds = num * 60;
      else if (fU === 'SEC') seconds = num;
      else seconds = num;
    }

    if (tU === 'HMS') return formatTimeHMS(seconds);
    if (tU === 'HR') return Math.round((seconds / 3600) * 1000) / 1000;
    if (tU === 'MIN') return Math.round((seconds / 60) * 100) / 100;
    if (tU === 'SEC') return Math.round(seconds);
    return Math.round(seconds);
  }

  // 2. Angle (angle)
  const isAngle = fieldId === 'angle' || (['DMS', 'DEG', '°'].includes(fU) && ['DMS', 'DEG', '°'].includes(tU));
  if (isAngle) {
    let deg = 0;
    if (typeof val === 'string' && val.includes(':')) {
      deg = parseDms(val);
    } else {
      deg = typeof val === 'number' ? val : parseFloat(val);
      if (isNaN(deg)) return val;
    }

    if (tU === 'DMS') {
      return formatDms(deg);
    }
    return Math.round(deg * 1000) / 1000;
  }

  // 2b. Variation / Deviation directional angles (° / °E / °W)
  if (['°', '°E', '°W'].includes(fU) && ['°', '°E', '°W'].includes(tU)) {
    const num = typeof val === 'number' ? val : parseFloat(val);
    if (isNaN(num)) return val;
    let westDeg = num;
    if (fU === '°W') westDeg = Math.abs(num);
    else if (fU === '°E') westDeg = -Math.abs(num);

    if (tU === '°') return Math.round(westDeg * 10) / 10;
    if (tU === '°W') return Math.round(Math.abs(westDeg) * 10) / 10;
    if (tU === '°E') return Math.round(Math.abs(westDeg) * 10) / 10;
  }

  // Numerical value for other conversions
  const num = typeof val === 'number' ? val : parseFloat(val);
  if (isNaN(num)) return null;

  // 3. Temperature (temp, oat, dp, dewp, isa)
  const isTemp = fieldId === 'temp' || fieldId === 'oat' || fieldId === 'dp' || fieldId === 'dewp' || fieldId === 'isa' ||
    fU.includes('°F') || fU.includes('°C') || fU === 'F' || fU === 'C' ||
    tU.includes('°F') || tU.includes('°C') || tU === 'F' || tU === 'C';
  if (isTemp) {
    if ((fU.includes('F')) && (tU.includes('C'))) {
      return Math.round((((num - 32) * 5) / 9) * 10) / 10;
    }
    if ((fU.includes('C')) && (tU.includes('F'))) {
      return Math.round(((num * 9) / 5 + 32) * 10) / 10;
    }
    return num;
  }

  // 4. Distance & Altitude (FT, M, NM, SM, KM, IN, CM)
  const metersMap: Record<string, number> = {
    'NM': 1852.0,
    'SM': 1609.344,
    'KM': 1000.0,
    'M': 1.0,
    'FT': 0.3048,
    'IN': 0.0254,
    'CM': 0.01,
  };
  if (metersMap[fU] && metersMap[tU]) {
    const res = (num * metersMap[fU]) / metersMap[tU];
    if (tU === 'FT' || tU === 'M') {
      return Math.round(res);
    }
    return res >= 100 ? Math.round(res * 100) / 100 : Math.round(res * 1000) / 1000;
  }

  // 5. Speed (KTS, MPH, KPH, KM/H, M/S, FT/S)
  const ktsMap: Record<string, number> = {
    'KTS': 1.0,
    'MPH': 0.86897624,
    'KPH': 0.5399568,
    'KM/H': 0.5399568,
    'M/S': 1.943844,
    'FT/S': 0.5924838,
  };
  if (ktsMap[fU] && ktsMap[tU]) {
    const res = (num * ktsMap[fU]) / ktsMap[tU];
    return Math.round(res * 10) / 10;
  }

  // 6. Pressure (IN HG, MB, HPA, MM HG)
  const inHgMap: Record<string, number> = {
    'IN HG': 1.0,
    'INHG': 1.0,
    'MB': 1 / 33.8638866667,
    'HPA': 1 / 33.8638866667,
    'MM HG': 1 / 25.4,
    'MMHG': 1 / 25.4,
  };
  if (inHgMap[fU] && inHgMap[tU]) {
    const res = (num * inHgMap[fU]) / inHgMap[tU];
    return (tU === 'IN HG' || tU === 'INHG') ? Math.round(res * 100) / 100 : Math.round(res * 10) / 10;
  }

  // 7. Volume (US GAL, IMP GAL, L, US QT, IMP QT)
  const literMap: Record<string, number> = {
    'US GAL': 3.7854118,
    'IMP GAL': 4.54609,
    'L': 1.0,
    'US QT': 0.94635295,
    'IMP QT': 1.1365225,
  };
  if (literMap[fU] && literMap[tU]) {
    const res = (num * literMap[fU]) / literMap[tU];
    return Math.round(res * 100) / 100;
  }

  // 8. Rate (US GPH, IMP GPH, LPH)
  const lphMap: Record<string, number> = {
    'US GPH': 3.7854118,
    'IMP GPH': 4.54609,
    'LPH': 1.0,
  };
  if (lphMap[fU] && lphMap[tU]) {
    const res = (num * lphMap[fU]) / lphMap[tU];
    return Math.round(res * 100) / 100;
  }

  // 9. Weight (LBS, KG)
  const kgMap: Record<string, number> = {
    'LBS': 0.45359237,
    'KG': 1.0,
  };
  if (kgMap[fU] && kgMap[tU]) {
    const res = (num * kgMap[fU]) / kgMap[tU];
    return Math.round(res * 100) / 100;
  }

  // 9b. Weight Rate (LBS/HR, KG/HR)
  const wtRateMap: Record<string, number> = {
    'LBS/HR': 0.45359237,
    'KG/HR': 1.0,
  };
  if (wtRateMap[fU] && wtRateMap[tU]) {
    const res = (num * wtRateMap[fU]) / wtRateMap[tU];
    return Math.round(res * 100) / 100;
  }

  // 10. Climb Rate (FPM, M/S, FT/S, M/M)
  const fpmMap: Record<string, number> = {
    'FPM': 1.0,
    'M/S': 196.850394,
    'FT/S': 60.0,
    'M/M': 3.280839895,
  };
  if (fpmMap[fU] && fpmMap[tU]) {
    const res = (num * fpmMap[fU]) / fpmMap[tU];
    return (tU === 'FPM' || tU === 'M/M') ? Math.round(res) : Math.round(res * 10) / 10;
  }

  // 11. Climb Angle (FT/NM, FT/SM, M/NM, M/KM, %, °)
  const factorMap: Record<string, number> = {
    'FT/NM': 0.3048 / 1852.0,
    'FT/SM': 0.3048 / 1609.344,
    'M/NM': 1.0 / 1852.0,
    'M/KM': 1.0 / 1000.0,
    '%': 0.01,
  };

  const isAngleF = fU === '°' || fU === 'DEG';
  const isAngleT = tU === '°' || tU === 'DEG';

  if (isAngleF && factorMap[tU]) {
    const slope = Math.tan((num * Math.PI) / 180);
    const res = slope / factorMap[tU];
    return Math.round(res * 10) / 10;
  } else if (factorMap[fU] && isAngleT) {
    const slope = num * factorMap[fU];
    const deg = (Math.atan(slope) * 180) / Math.PI;
    return Math.round(deg * 10) / 10;
  } else if (factorMap[fU] && factorMap[tU]) {
    const res = (num * factorMap[fU]) / factorMap[tU];
    return Math.round(res * 10) / 10;
  }

  // 12. Torque (LB-IN, N-M, KG M)
  const nmMap: Record<string, number> = {
    'LB-IN': 0.112984829,
    'N-M': 1.0,
    'KG M': 9.80665,
  };
  if (nmMap[fU] && nmMap[tU]) {
    const res = (num * nmMap[fU]) / nmMap[tU];
    return Math.round(res * 100) / 100;
  }

  return num;
}

// 15. Rhumb Line (Loxodrome) Navigation - ASA CX-3 Equations
export function solveRhumbLine(params: {
  lat1?: number | null;
  lon1?: number | null;
  lat2?: number | null;
  lon2?: number | null;
  tc?: number | null;
  dist?: number | null;
  distUnit?: string;
}) {
  const round1 = (n: number) => Math.round(n * 10) / 10;
  const round4 = (n: number) => Math.round(n * 10000) / 10000;

  const lat1 = params.lat1 !== null && params.lat1 !== undefined && !isNaN(params.lat1) ? params.lat1 : null;
  const lon1 = params.lon1 !== null && params.lon1 !== undefined && !isNaN(params.lon1) ? params.lon1 : null;
  const lat2 = params.lat2 !== null && params.lat2 !== undefined && !isNaN(params.lat2) ? params.lat2 : null;
  const lon2 = params.lon2 !== null && params.lon2 !== undefined && !isNaN(params.lon2) ? params.lon2 : null;
  const tc = params.tc !== null && params.tc !== undefined && !isNaN(params.tc) ? ((params.tc % 360) + 360) % 360 : null;

  // Convert distance to NM
  const distNM = params.dist !== null && params.dist !== undefined && !isNaN(params.dist)
    ? convertUnits(params.dist, params.distUnit || 'NM', 'NM', 'distance')
    : null;

  const solvedFields: string[] = [];
  let solvedTC = tc;
  let solvedDistNM = distNM;
  let solvedLat1 = lat1;
  let solvedLon1 = lon1;
  let solvedLat2 = lat2;
  let solvedLon2 = lon2;

  // 1. Given Lat1, Lon1, Lat2, Lon2 -> compute TC and Dist
  if (lat1 !== null && lon1 !== null && lat2 !== null && lon2 !== null) {
    const phi1 = degToRad(lat1);
    const phi2 = degToRad(lat2);
    const dphi = phi2 - phi1;
    let dlon = degToRad(lon2 - lon1);
    if (dlon > Math.PI) dlon -= 2 * Math.PI;
    if (dlon < -Math.PI) dlon += 2 * Math.PI;

    const deltaPsi = Math.log(Math.tan(Math.PI / 4 + phi2 / 2) / Math.tan(Math.PI / 4 + phi1 / 2));
    const q = Math.abs(deltaPsi) > 1e-12 ? dphi / deltaPsi : Math.cos(phi1);

    const courseRad = Math.atan2(dlon, deltaPsi);
    const courseDeg = ((radToDeg(courseRad) % 360) + 360) % 360;
    const distRad = Math.sqrt(dphi * dphi + q * q * dlon * dlon);
    const calculatedDistNM = distRad * (180 * 60 / Math.PI);

    solvedTC = round1(courseDeg);
    solvedDistNM = calculatedDistNM;
    solvedFields.push('tc', 'dist');
  }
  // 2. Given Lat1, Lon1, TC, Dist -> compute Lat2, Lon2
  else if (lat1 !== null && lon1 !== null && tc !== null && distNM !== null) {
    const phi1 = degToRad(lat1);
    const courseRad = degToRad(tc);
    const distRad = distNM * Math.PI / (180 * 60);

    const phi2 = phi1 + distRad * Math.cos(courseRad);
    const dphi = phi2 - phi1;
    const deltaPsi = Math.log(Math.tan(Math.PI / 4 + phi2 / 2) / Math.tan(Math.PI / 4 + phi1 / 2));
    const q = Math.abs(deltaPsi) > 1e-12 ? dphi / deltaPsi : Math.cos(phi1);
    const dlon = (distRad * Math.sin(courseRad)) / q;

    let lon2Rad = degToRad(lon1) + dlon;
    if (lon2Rad > Math.PI) lon2Rad -= 2 * Math.PI;
    if (lon2Rad < -Math.PI) lon2Rad += 2 * Math.PI;

    solvedLat2 = round4(radToDeg(phi2));
    solvedLon2 = round4(radToDeg(lon2Rad));
    solvedFields.push('lat_b', 'lon_b');
  }
  // 3. Given Lat2, Lon2, TC, Dist -> compute Lat1, Lon1
  else if (lat2 !== null && lon2 !== null && tc !== null && distNM !== null) {
    const reverseCourse = (tc + 180) % 360;
    const phi2 = degToRad(lat2);
    const courseRad = degToRad(reverseCourse);
    const distRad = distNM * Math.PI / (180 * 60);

    const phi1 = phi2 + distRad * Math.cos(courseRad);
    const dphi = phi1 - phi2;
    const deltaPsi = Math.log(Math.tan(Math.PI / 4 + phi1 / 2) / Math.tan(Math.PI / 4 + phi2 / 2));
    const q = Math.abs(deltaPsi) > 1e-12 ? dphi / deltaPsi : Math.cos(phi2);
    const dlon = (distRad * Math.sin(courseRad)) / q;

    let lon1Rad = degToRad(lon2) + dlon;
    if (lon1Rad > Math.PI) lon1Rad -= 2 * Math.PI;
    if (lon1Rad < -Math.PI) lon1Rad += 2 * Math.PI;

    solvedLat1 = round4(radToDeg(phi1));
    solvedLon1 = round4(radToDeg(lon1Rad));
    solvedFields.push('lat_a', 'lon_a');
  }

  // Convert distance back to target unit
  const finalDist = solvedDistNM !== null
    ? round1(convertUnits(solvedDistNM, 'NM', params.distUnit || 'NM', 'distance'))
    : null;

  return {
    lat_a: solvedLat1,
    lon_a: solvedLon1,
    lat_b: solvedLat2,
    lon_b: solvedLon2,
    tc: solvedTC,
    dist: finalDist,
    solvedFields,
  };
}