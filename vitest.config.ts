import { defineConfig } from 'vitest/config';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

/**
 * The published @emfts/* packages use extensionless relative ESM imports
 * (e.g. `import './generated/OclPackage'`). tsc (bundler resolution) and tsx
 * tolerate this, but Node/Vite strict ESM resolution does not. This plugin
 * rewrites such imports to their `.js` file so the deps can be inlined and run
 * under Vitest.
 */
const resolveExtensionlessJs = {
  name: 'resolve-extensionless-js',
  enforce: 'pre' as const,
  resolveId(source: string, importer: string | undefined) {
    if (!importer || !source.startsWith('.')) return null;
    if (/\.[cm]?[jt]sx?$/.test(source) || /\.json$/.test(source)) return null;
    const candidate = resolve(dirname(importer), source + '.js');
    return existsSync(candidate) ? candidate : null;
  },
};

export default defineConfig({
  plugins: [resolveExtensionlessJs],
  test: {
    globals: true,
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    server: {
      deps: {
        inline: [/@emfts\//],
      },
    },
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      reporter: ['text', 'json', 'html'],
      exclude: ['node_modules/', 'dist/', 'tests/'],
    },
  },
});
