import type { UserConfig } from 'tsdown';
import { defineConfig } from 'tsdown';

const config: UserConfig = defineConfig({
  entry: ['src/index.ts', 'src/bin.ts'],
  format: ['esm'],
  dts: { generator: 'tsgo' },
  clean: true,
  outDir: 'dist',
  unbundle: true,
});

export default config;
