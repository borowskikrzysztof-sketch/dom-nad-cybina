import * as ImagePicker from 'expo-image-picker';
import { Alert, Linking, Platform } from 'react-native';
import { toast } from './kit';
/** Zdjęcie z aparatu albo galerii; systemowy wybór z galerii nie wymaga zgody na całą bibliotekę. */
export async function pickPhoto(square = false): Promise<string | null> {
  const o: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.9, exif: false, ...(square ? { allowsEditing: true, aspect: [1, 1] as [number, number] } : {}) };
  const src = Platform.OS === 'web' ? 'lib' : await new Promise<'cam' | 'lib' | null>((r) => Alert.alert('Dodaj zdjęcie', undefined, [{ text: 'Zrób zdjęcie', onPress: () => r('cam') }, { text: 'Wybierz z galerii', onPress: () => r('lib') }, { text: 'Anuluj', style: 'cancel', onPress: () => r(null) }], { cancelable: true, onDismiss: () => r(null) }));
  if (!src) return null;
  if (src === 'cam') { const p = await ImagePicker.requestCameraPermissionsAsync(); if (!p.granted) { toast('Brak zgody na aparat', 'error'); if (!p.canAskAgain) Linking.openSettings(); return null; } }
  const r = src === 'cam' ? await ImagePicker.launchCameraAsync(o) : await ImagePicker.launchImageLibraryAsync(o); return r.canceled ? null : r.assets[0].uri;
}
const DEMO: Record<string, number> = { 'demo:tatry': require('../../assets/img/tatry.jpg'), 'demo:stok': require('../../assets/img/bialka-panorama.jpg') };
export const photoSource = (u: string) => DEMO[u] ?? { uri: u, cacheKey: u.split('?')[0] };
