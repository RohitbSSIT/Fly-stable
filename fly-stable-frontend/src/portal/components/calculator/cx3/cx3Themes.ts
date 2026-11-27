import { CX3Theme } from './types';

export interface ThemeStyles {
  screenBg: string;
  screenBorder: string;
  statusBarBg: string;
  statusBarText: string;
  subTitleBg: string;
  subTitleText: string;
  textColor: string;
  mutedText: string;
  widgetBorder: string;
  activeRowBg: string;
  activeRowText: string;
  calcDisplayBg: string;
  calcDisplayText: string;
  tapeBg: string;
  themeClass: string;
}

export const CX3_THEMES: Record<CX3Theme, ThemeStyles> = {
  standard: {
    screenBg: 'bg-black',
    screenBorder: 'border-black',
    statusBarBg: 'bg-[#313131]',
    statusBarText: 'text-white',
    subTitleBg: 'bg-black',
    subTitleText: 'text-white font-medium border-b-2 border-[#313131]',
    textColor: 'text-white',
    mutedText: 'text-white/60',
    widgetBorder: 'border-[#999999]/50',
    activeRowBg: 'bg-white text-black font-semibold',
    activeRowText: 'text-black',
    calcDisplayBg: 'bg-black',
    calcDisplayText: 'text-white',
    tapeBg: 'bg-[#181818]',
    themeClass: 'theme-standard',
  },
  night: {
    screenBg: 'bg-black',
    screenBorder: 'border-black',
    statusBarBg: 'bg-[#313131]',
    statusBarText: 'text-white',
    subTitleBg: 'bg-black',
    subTitleText: 'text-[#99FF33] font-medium border-b-2 border-[#313131]',
    textColor: 'text-[#99FF33]',
    mutedText: 'text-[#99FF33]/60',
    widgetBorder: 'border-[#0099CC]/60',
    activeRowBg: 'bg-[#99FF33] text-black font-semibold',
    activeRowText: 'text-black',
    calcDisplayBg: 'bg-black',
    calcDisplayText: 'text-[#99FF33]',
    tapeBg: 'bg-[#0e1714]',
    themeClass: 'theme-night',
  },
  daylight: {
    screenBg: 'bg-white',
    screenBorder: 'border-white',
    statusBarBg: 'bg-black',
    statusBarText: 'text-white',
    subTitleBg: 'bg-white',
    subTitleText: 'text-black font-medium border-b-2 border-[#333333]',
    textColor: 'text-black',
    mutedText: 'text-black/60',
    widgetBorder: 'border-[#333333]/40',
    activeRowBg: 'bg-black text-white font-semibold',
    activeRowText: 'text-white',
    calcDisplayBg: 'bg-white',
    calcDisplayText: 'text-black',
    tapeBg: 'bg-[#f1f5f9]',
    themeClass: 'theme-daylight',
  },
};
