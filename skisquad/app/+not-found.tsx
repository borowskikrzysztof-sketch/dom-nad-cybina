import { router } from 'expo-router';
import { Button, Empty, Screen } from '@/ui/kit';
export default function NF() { return <Screen title="Poza trasą"><Empty icon="help" title="Nie ma takiego ekranu" action={<Button title="Wróć na start" onPress={() => router.replace('/')} />} /></Screen>; }
