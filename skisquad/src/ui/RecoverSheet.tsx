import { date, time } from '../core/format';
import { resortName } from '../services/resorts';
import { recover, useRide } from '../tracking/recorder';
import { Button, Sheet, T } from './kit';
import { useTheme } from './theme';
/** Odzyskiwanie sesji po awarii, restarcie telefonu lub zamknięciu aplikacji. */
export function RecoverSheet() {
  const s = useRide((r) => r.recoverable), t = useTheme();
  return <Sheet open={!!s} onClose={() => {}} title="Znaleziono niedokończoną jazdę">{s ? <><T color={t.soft} style={{ lineHeight: 22 }}>{resortName(s.resortId)}, {date(s.startedAt)}, start o {time(s.startedAt)}. Wszystkie zapisane pomiary są bezpieczne. Czas, gdy aplikacja była zamknięta, nie zostanie doliczony.</T><Button title="Wznów nagrywanie" icon="play" onPress={() => recover(true)} /><Button title="Zakończ i zapisz" kind="glass" icon="check" onPress={() => recover(false)} /></> : null}</Sheet>;
}
