import type { UserConfig } from 'tsdown';
import { defineConfig } from 'tsdown';

const config: UserConfig = defineConfig({
  entry: ['src/index.ts', 'src/bin.ts'],
  format: ['esm'],
  // `typescript` is TypeScript 6 here, which typescript-eslint needs
  dts: { generator: 'tsgo', tsgo: { moduleUrl: import.meta.resolve('@typescript/native') } },
  clean: true,
  outDir: 'dist',
  unbundle: true,
});

export default config;
