import { HStack, Image, Spacer, Text, VStack } from '@expo/ui/swift-ui';
import { font, foregroundStyle, monospacedDigit, padding } from '@expo/ui/swift-ui/modifiers';
import { createLiveActivity, type LiveActivity } from 'expo-widgets';
import type { Presence } from './presence.types';

/** iOS Live Activity + Dynamic Island. Świadomie bez rekordów – nie zachęca do szybszej jazdy. */
const Ride = createLiveActivity<Presence>('RideActivity', (p) => {
  'widget';
  const ice = '#30A9DF', white = '#FFFFFF', soft = '#C6E9FA';
  const stat = (v: string, l: string) => (
    <VStack alignment="leading" spacing={0}>
      <Text modifiers={[font({ size: 20, weight: 'bold' }), monospacedDigit(), foregroundStyle(white)]}>{v}</Text>
      <Text modifiers={[font({ size: 11 }), foregroundStyle(soft)]}>{l}</Text>
    </VStack>
  );
  return {
    banner: (
      <VStack alignment="leading" spacing={8} modifiers={[padding({ all: 16 })]}>
        <HStack>
          <Image systemName="mountain.2.fill" color={ice} size={16} />
          <Text modifiers={[font({ size: 14, weight: 'semibold' }), foregroundStyle(white)]}>{`SkiSquad · ${p.status}`}</Text>
          <Spacer />
        </HStack>
        <HStack spacing={22}>{stat(`${p.speed} km/h`, 'Prędkość')}{stat(`${p.distance} km`, 'Dystans')}{stat(String(p.runs), 'Zjazdy')}</HStack>
      </VStack>
    ),
    compactLeading: <Image systemName="mountain.2.fill" color={ice} size={14} />,
    compactTrailing: <Text modifiers={[font({ size: 13, weight: 'semibold' }), monospacedDigit()]}>{`${p.distance} km`}</Text>,
    minimal: <Image systemName="mountain.2.fill" color={ice} size={14} />,
    expandedLeading: stat(`${p.speed} km/h`, 'Prędkość'),
    expandedTrailing: stat(`${p.distance} km`, 'Dystans'),
    expandedBottom: <Text modifiers={[font({ size: 13 }), foregroundStyle(soft)]}>{`${p.status} · zjazdy: ${p.runs}`}</Text>,
  };
});
let cur: LiveActivity<Presence> | null = null;
/** Błąd Live Activity nigdy nie może przerwać nagrywania. */
export async function showPresence(p: Presence) { try { cur ??= Ride.getInstances()[0] ?? null; if (cur) await cur.update(p); else cur = Ride.start(p, 'skisquad://jazda'); } catch { cur = null; } }
export async function hidePresence() { try { for (const a of Ride.getInstances()) await a.end('immediate'); } catch {} cur = null; }
