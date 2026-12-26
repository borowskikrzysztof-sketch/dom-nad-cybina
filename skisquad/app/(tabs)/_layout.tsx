import { Tabs } from 'expo-router';
import { TabBar } from '@/ui/TabBar';
export default function L() { return <Tabs screenOptions={{ headerShown: false }} tabBar={(p) => <TabBar {...p} />}>{(['index', 'mapa', 'jazda', 'ranking', 'profil'] as const).map((n) => <Tabs.Screen key={n} name={n} />)}</Tabs>; }
