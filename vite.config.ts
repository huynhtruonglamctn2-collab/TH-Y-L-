import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

function getLatestMtimeMs(dirOrFile: string): number {
  if (!fs.existsSync(dirOrFile)) return 0;
  const stat = fs.statSync(dirOrFile);
  if (!stat.isDirectory()) return stat.mtimeMs;
  let latest = stat.mtimeMs;
  for (const entry of fs.readdirSync(dirOrFile, {withFileTypes: true})) {
    const full = path.join(dirOrFile, entry.name);
    if (entry.isDirectory()) {
      const sub = getLatestMtimeMs(full);
      if (sub > latest) latest = sub;
    } else {
      const m = fs.statSync(full).mtimeMs;
      if (m > latest) latest = m;
    }
  }
  return latest;
}

function computeSourceLastModifiedMs(rootDir: string): number {
  const candidates = [
    path.resolve(rootDir, 'src'),
    path.resolve(rootDir, 'public'),
    path.resolve(rootDir, 'index.html'),
    path.resolve(rootDir, 'vite.config.ts'),
    path.resolve(rootDir, 'package.json'),
    path.resolve(rootDir, 'firebase-applet-config.json'),
  ];
  let latest = 0;
  for (const target of candidates) {
    const m = getLatestMtimeMs(target);
    if (m > latest) latest = m;
  }
  return latest > 0 ? Math.floor(latest) : Date.now();
}

const ROOT_DIR = import.meta.dirname;

export default defineConfig(() => {
  const lastModifiedMs = computeSourceLastModifiedMs(ROOT_DIR);
  const lastModifiedIso = new Date(lastModifiedMs).toISOString();

  return {
    define: {
      __APP_LAST_MODIFIED_ISO__: JSON.stringify(lastModifiedIso),
    },
    plugins: [
      react(),
      tailwindcss(),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Also records build-info.json with last modified time.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        ...(() => {
          let resolvedOutDir = path.resolve(ROOT_DIR, 'dist');
          return {
            configResolved(config: { root: string; build: { outDir: string } }): void {
              resolvedOutDir = path.resolve(config.root, config.build.outDir);
            },
            closeBundle(error?: Error): void {
              if (error) {
                return;
              }
              const srcAssets = path.resolve(ROOT_DIR, 'src/assets');
              const distAssets = path.resolve(resolvedOutDir, 'src/assets');
              if (fs.existsSync(resolvedOutDir) && fs.existsSync(srcAssets)) {
                fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
              }
              if (fs.existsSync(resolvedOutDir)) {
                const builtAtMs = Date.now();
                const info = {
                  lastModifiedMs,
                  lastModifiedIso,
                  builtAtMs,
                  builtAtIso: new Date(builtAtMs).toISOString(),
                };
                fs.writeFileSync(
                  path.join(resolvedOutDir, 'build-info.json'),
                  JSON.stringify(info, null, 2),
                  'utf8'
                );
              }
            },
          };
        })(),
      },
    ],
    // Pre-bundle pre-installed React hook libraries at boot so lazy discovery
    // with HMR disabled cannot split React across mismatched .vite/deps hashes.
    optimizeDeps: {
      include: ['react', 'react-dom', 'react-dom/client', 'lucide-react'],
    },
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': path.resolve(ROOT_DIR, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
