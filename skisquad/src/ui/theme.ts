import { useColorScheme } from 'react-native';
import { useApp } from '../state/app';
export const ICE = { white: '#FFFFFF', bg: '#F4FAFF', ice: '#C6E9FA', blue: '#30A9DF', primary: '#0066FF', navy: '#164E75', text: '#081C38' } as const;
const light = {
  dark: false as boolean, bg: ICE.bg as string, bg2: '#DDF1FC', text: ICE.text as string, soft: '#3E5A75', faint: '#6F8BA3', primary: ICE.primary as string, primaryTop: '#2B8BFF', accent: ICE.blue as string, navy: ICE.navy as string,
  card: ['rgba(255,255,255,0.94)', 'rgba(228,244,253,0.86)'] as [string, string], cardSolid: '#FFFFFF', border: 'rgba(255,255,255,0.95)', hair: 'rgba(22,78,117,0.12)', field: '#FFFFFF',
  chip: 'rgba(0,102,255,0.10)', me: ['#FFF7DF', '#FFEFC2'] as [string, string], green: '#18B31D', amber: '#C77700', red: '#E5322D', shadow: '#164E75', tab: 'rgba(250,253,255,0.97)', fade: ['rgba(244,250,255,0)', '#E3F3FC', ICE.bg] as [string, string, string], header: ['rgba(9,50,86,0.86)', 'rgba(20,78,120,0.30)', 'rgba(120,190,230,0)'] as [string, string, string],
};
export type Theme = typeof light;
const dark: Theme = {
  ...light, dark: true, bg: '#06182B', bg2: '#0B2743', text: '#EEF8FF', soft: '#B4D2E6', faint: '#85A8C0', primary: '#2B83FF', primaryTop: '#4FA0FF', navy: '#C6E9FA', card: ['rgba(30,72,108,0.90)', 'rgba(15,47,78,0.90)'], cardSolid: '#103050', border: 'rgba(198,233,250,0.20)', hair: 'rgba(198,233,250,0.14)', field: '#0D2C4A',
  chip: 'rgba(79,160,255,0.20)', me: ['rgba(255,202,87,0.24)', 'rgba(255,202,87,0.14)'], green: '#3DDC57', amber: '#FFB84D', red: '#FF6B63', shadow: '#000000', tab: 'rgba(8,29,51,0.97)', fade: ['rgba(6,24,43,0)', 'rgba(7,28,50,0.92)', '#06182B'], header: ['rgba(3,14,28,0.92)', 'rgba(5,26,48,0.62)', 'rgba(6,24,43,0.35)'],
};
export function useTheme(): Theme { const sys = useColorScheme(), t = useApp((s) => s.settings.theme); return (t === 'system' ? sys === 'dark' : t === 'dark') ? dark : light; }
export const F = { regular: 'Inter_400Regular', medium: 'Inter_500Medium', semi: 'Inter_600SemiBold', bold: 'Inter_700Bold', black: 'Inter_800ExtraBold', italic: 'Inter_800ExtraBold_Italic', serif: 'SourceSerif4_700Bold' };
export const R = { card: 20, small: 14, pill: 999 };
/** Kontrastowy zestaw podium. */
export const PODIUM = ['#F2A900', '#8FA6B8', '#C97B47'];
