import { useColorScheme } from 'react-native';

const light = {
  bg: '#F2F4F7',
  card: '#FFFFFF',
  cardAlt: '#F7F8FA',
  text: '#0F172A',
  muted: '#5B6778',
  border: '#E2E6EC',
  accent: '#0A72E8',
  accentText: '#FFFFFF',
  water: '#2E8FF0',
  waterSoft: '#D6E9FD',
  ok: '#15803D',
  okSoft: '#DCFCE7',
  warn: '#B45309',
  warnSoft: '#FEF3C7',
  danger: '#C62828',
  dangerSoft: '#FDE2E1',
  tabBar: '#FFFFFF',
  dark: false,
};

const dark: typeof light = {
  bg: '#0B0F14',
  card: '#151B23',
  cardAlt: '#1B232D',
  text: '#E8EDF3',
  muted: '#93A1B0',
  border: '#26313E',
  accent: '#4BA3FF',
  accentText: '#06121F',
  water: '#3D9BFF',
  waterSoft: '#14304F',
  ok: '#4ADE80',
  okSoft: '#123222',
  warn: '#FBBF24',
  warnSoft: '#3A2C0B',
  danger: '#FF6B6B',
  dangerSoft: '#3D1717',
  tabBar: '#11161D',
  dark: true,
};

export type Theme = typeof light;
export function useTheme(): Theme { return useColorScheme() === 'dark' ? dark : light; }

export const pad2 = (n: number) => String(n).padStart(2, '0');
export const clock = (t: number) => { const d = new Date(t); return `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`; };
export const fmtNum = (n: number, digits = 1) => n.toFixed(digits).replace('.', ',');
export const fmtDur = (s: number) => (s < 60 ? `${s} s` : s < 3600 ? `${Math.floor(s / 60)} phút ${s % 60} s` : `${Math.floor(s / 3600)} giờ ${Math.floor((s % 3600) / 60)} phút`);
