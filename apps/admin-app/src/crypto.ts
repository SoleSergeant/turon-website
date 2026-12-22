// Android's JavaScript engine has no crypto object; without it the Google sign-in would fall
// back to guessable random numbers. Loaded before anything else (index.ts).
import * as Crypto from 'expo-crypto';

const g = globalThis as unknown as { crypto?: { subtle?: unknown } };
if (!g.crypto?.subtle) {
  g.crypto = {
    getRandomValues: Crypto.getRandomValues,
    randomUUID: Crypto.randomUUID,
    subtle: { digest: (_: string, data: BufferSource) => Crypto.digest(Crypto.CryptoDigestAlgorithm.SHA256, data) },
  } as never;
}
