import * as L from 'lucide-react-native';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
const map = {
  home: L.House, pin: L.MapPin, trophy: L.Trophy, user: L.User, bell: L.Bell, gauge: L.Gauge, mountain: L.Mountain, distance: L.MoveHorizontal, down: L.ChevronDown, right: L.ChevronRight, left: L.ChevronLeft, layers: L.Layers, nav: L.Navigation, users: L.Users, timer: L.Timer,
  pause: L.Pause, play: L.Play, stop: L.Square, calendar: L.Calendar, luggage: L.Luggage, settings: L.Settings, pencil: L.Pencil, plus: L.Plus, minus: L.Minus, close: L.X, check: L.Check, qr: L.QrCode, share: L.Share2, trash: L.Trash2, camera: L.Camera, image: L.Image, sun: L.Sun, 'cloud-sun': L.CloudSun, cloud: L.Cloud, fog: L.CloudFog, rain: L.CloudRain, snow: L.CloudSnow, storm: L.CloudLightning,
  wind: L.Wind, flake: L.Snowflake, wallet: L.Wallet, receipt: L.Receipt, ticket: L.Ticket, battery: L.BatteryLow, satellite: L.Satellite, lock: L.Lock, logout: L.LogOut, download: L.Download, flag: L.Flag, clock: L.Clock, copy: L.Copy, eye: L.Eye, eyeoff: L.EyeOff, walk: L.Footprints, car: L.Car, help: L.CircleQuestionMark, rest: L.Coffee, warn: L.TriangleAlert, medal: L.Medal, crown: L.Crown, refresh: L.RefreshCw, mail: L.Mail, route: L.Route, moon: L.Moon, drop: L.TrendingDown, history: L.History, shield: L.Shield, offline: L.CloudOff, flask: L.FlaskConical, info: L.Info, adduser: L.UserPlus, height: L.MountainSnow, map: L.Map, swap: L.ArrowLeftRight,
};
export type IconName = keyof typeof map | 'skier' | 'lift';
type P = { name: IconName; size?: number; color?: string; stroke?: number; fill?: string };
export function Icon({ name, size = 22, color = '#081C38', stroke = 2, fill }: P) {
  if (name === 'skier') return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round"><Circle cx={15.6} cy={4} r={2} fill={fill ?? 'none'} /><Path d="M6.5 9.2l4.4-2.6 3.3 2.2-2.6 4 3.6 2.2-1.4 4.2M14.2 8.8l2 2.6 3.2.2M10.9 6.6L9 10M3 16.2l14.6 5.3c1.2.4 2.4 0 3.1-1.1M4.2 6.4l3.2 7.8" /></Svg>);
  if (name === 'lift') return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round"><Path d="M3 6.5l18-4M12 4.6V9" /><Rect x={5} y={9} width={14} height={11} rx={3} fill={fill ?? 'none'} /><Path d="M5 14h14M12 9v5" /></Svg>);
  const C = map[name]; return <C size={size} color={color} strokeWidth={stroke} fill={fill ?? 'none'} />;
}
export const ACT_ICON = { run: 'skier', lift: 'lift', rest: 'rest', walk: 'walk', car: 'car', unknown: 'help' } as const;
export function Logo({ size = 20, color = '#fff' }: { size?: number; color?: string }) {
  return <Svg width={size * 1.75} height={size} viewBox="0 0 70 40"><Path d="M0 40L24 4c1.6-2.4 4.6-2.4 6.2 0l5.6 8.6L18 40z" fill={color} /><Path d="M24 40l19.6-29.4c1.6-2.4 4.4-2.4 6 0L70 40H54L45.400 27.600 37 40z" fill={color} /></Svg>;
}
