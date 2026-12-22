// Where the login is kept: Android's encrypted storage. It takes about 2 KB per entry, a login is
// longer, so it's cut into pieces.
import * as SecureStore from 'expo-secure-store';

const SIZE = 1800;
const safe = (key: string) => key.replace(/[^A-Za-z0-9._-]/g, '_');

export const storage = {
  async getItem(key: string): Promise<string | null> {
    const k = safe(key);
    const n = Number(await SecureStore.getItemAsync(k));
    if (!n) return null;
    const parts = await Promise.all(Array.from({ length: n }, (_, i) => SecureStore.getItemAsync(`${k}.${i}`)));
    return parts.some(p => p === null) ? null : parts.join('');
  },
  async setItem(key: string, value: string) {
    const k = safe(key);
    const before = Number(await SecureStore.getItemAsync(k)) || 0;
    const n = Math.ceil(value.length / SIZE);
    for (let i = 0; i < n; i++) await SecureStore.setItemAsync(`${k}.${i}`, value.slice(i * SIZE, (i + 1) * SIZE));
    await SecureStore.setItemAsync(k, String(n));
    for (let i = n; i < before; i++) await SecureStore.deleteItemAsync(`${k}.${i}`);
  },
  async removeItem(key: string) {
    const k = safe(key);
    const n = Number(await SecureStore.getItemAsync(k)) || 0;
    await SecureStore.deleteItemAsync(k);
    for (let i = 0; i < n; i++) await SecureStore.deleteItemAsync(`${k}.${i}`);
  },
};
