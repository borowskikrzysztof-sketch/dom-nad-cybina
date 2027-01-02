import path from 'node:path';
import { defineConfig } from 'vitest/config';
const native = path.resolve(import.meta.dirname, '../live/native.ts');
export default defineConfig({ resolve: { extensions: ['.web.ts', '.ts', '.tsx', '.mjs', '.js', '.json'], alias: [{ find: /^react-native-url-polyfill\/auto$/, replacement: native }, { find: /^(react-native|expo-[a-z-]+)$/, replacement: native }] }, test: { include: ['tests/cloud/**/*.test.ts'], testTimeout: 30000, hookTimeout: 60000 } });
