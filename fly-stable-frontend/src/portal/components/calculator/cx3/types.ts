export type CX3Mode = 'FLT' | 'PLAN' | 'TIMER' | 'CALC' | 'WB' | 'CONV' | 'SET';

export type CX3Theme = 'standard' | 'daylight' | 'night';

export type FlightEquationId = 
  | 'unit_conv'
  | 'altitude'
  | 'cloud_base'
  | 'std_atm'
  | 'airspeed'
  | 'fuel'
  | 'groundspeed'
  | 'glide'
  | 'descent'
  | 'wind_comp'
  | 'eta'
  | 'to_from'
  | 'compass'
  | 'wind_corr'
  | 'rhumb_line'
  | 'holding';

export type WbEquationId = 'wb_profile' | 'wb_shift' | 'wb_mac';

export type ConvCategoryId = 
  | 'distance' 
  | 'speed' 
  | 'temperature' 
  | 'pressure' 
  | 'volume_weight' 
  | 'time' 
  | 'climb_rate' 
  | 'angle';

export interface CX3Field {
  id: string;
  name: string;
  shortName: string;
  value: number | string | null;
  unit: string;
  units: string[];
  isOutput?: boolean;
  isInput?: boolean;
  readOnly?: boolean;
  type?: 'number' | 'time' | 'select';
  options?: string[];
  helper?: string;
  lineStatus?: 'entered' | 'calculated' | 'unsolved' | 'global';
}

export interface MenuItem {
  id: string;
  title: string;
  subtitle?: string;
  category: CX3Mode;
}

export interface TripLeg {
  id: number;
  distance: number; // NM
  groundSpeed: number; // KTS
  fuelBurnRate: number; // GPH
  legTime: number; // minutes
  legFuel: number; // Gallons
}

export interface WBStation {
  id: string;
  name: string;
  weight: number; // lbs
  arm: number; // in
  moment: number; // lb-in
}
