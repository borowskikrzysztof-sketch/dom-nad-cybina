export const offlineSupported = false;
export async function downloadResort(_r: unknown, _p: (x: number) => void) { throw new Error('Mapy offline działają w aplikacji na telefonie'); }
export async function removeResort(_id: string) {} export async function isDownloaded(_id: string) { return false; }
