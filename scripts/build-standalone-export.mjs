import fs from 'fs';
import JSZip from 'jszip';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { build as viteBuild } from 'vite';

const __filename = fileURLToPath(import.meta.url);
const ROOT_DIR = path.resolve(path.dirname(__filename), '..');
const DIST_DIR = path.resolve(ROOT_DIR, 'dist');
const PUBLIC_DIR = path.resolve(ROOT_DIR, 'public');
const DOWNLOADS_DIR = path.join(DIST_DIR, 'downloads');

function formatVietnamTimestamp(ms) {
  const d = new Date(ms);
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Ho_Chi_Minh',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(d);
  const get = (t) => parts.find((p) => p.type === t)?.value || '00';
  return `${get('day')}/${get('month')}/${get('year')} ${get('hour')}:${get('minute')}:${get('second')} (GMT+7)`;
}

function formatVietnamFileStamp(ms) {
  const d = new Date(ms);
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Ho_Chi_Minh',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(d);
  const get = (t) => parts.find((p) => p.type === t)?.value || '00';
  return `${get('year')}${get('month')}${get('day')}-${get('hour')}${get('minute')}`;
}

function resolveInsideDir(baseDir, assetHref) {
  const cleanHref = assetHref.split('?')[0].split('#')[0].replace(/^\/+/, '');
  if (!cleanHref || cleanHref.includes('\0')) return null;
  const resolved = path.resolve(baseDir, cleanHref);
  if (!resolved.startsWith(baseDir + path.sep)) return null;
  if (!fs.existsSync(resolved) || !fs.statSync(resolved).isFile()) return null;
  return resolved;
}

function inlineStandaloneHtml(sourceDir, lastModifiedIso, lastModifiedLabel) {
  const indexFile = path.join(sourceDir, 'index.html');
  let html = fs.readFileSync(indexFile, 'utf8');

  const readAssetBase64 = (href) => {
    const filePath = resolveInsideDir(sourceDir, href) || resolveInsideDir(PUBLIC_DIR, href);
    if (!filePath) return null;
    return fs.readFileSync(filePath).toString('base64');
  };

  // Inline local SVG & PNG icons
  html = html.replace(
    /<link\b([^>]*?)href=["'](\/[^"']+\.(?:svg|png)(?:\?[^"']*)?)["']([^>]*?)\/?>/gi,
    (match, before, href, after) => {
      const attrs = before + after;
      if (!/\brel=["'](?:icon|apple-touch-icon)["']/i.test(attrs)) return match;
      const b64 = readAssetBase64(href);
      if (!b64) return match;
      const isSvg = /\.svg(?:\?|$)/i.test(href);
      const mime = isSvg ? 'image/svg+xml' : 'image/png';
      return `<link${before}href="data:${mime};base64,${b64}"${after}/>`;
    }
  );

  // Inline manifest.json as Base64 data URI with embedded PNG icons
  html = html.replace(/<link\b[^>]*rel=["']manifest["'][^>]*\/?>/gi, (match) => {
    const manifestPath =
      resolveInsideDir(sourceDir, '/manifest.json') ||
      resolveInsideDir(PUBLIC_DIR, '/manifest.json');
    if (!manifestPath) return match;
    try {
      const parsed = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
      if (Array.isArray(parsed.icons)) {
        parsed.icons = parsed.icons.map((ic) => {
          const b64 = readAssetBase64(ic.src);
          return b64 ? { ...ic, src: `data:image/png;base64,${b64}` } : ic;
        });
      }
      const manifestB64 = Buffer.from(JSON.stringify(parsed), 'utf8').toString('base64');
      return `<link rel="manifest" href="data:application/manifest+json;base64,${manifestB64}" />`;
    } catch {
      return match;
    }
  });

  // Inline CSS stylesheets
  html = html.replace(
    /<link\b[^>]*rel=["']stylesheet["'][^>]*href=["'](\/[^"']+\.css(?:\?[^"']*)?)["'][^>]*\/?>/gi,
    (match, href) => {
      const filePath = resolveInsideDir(sourceDir, href);
      if (!filePath) return match;
      const css = fs.readFileSync(filePath, 'utf8').replace(/<\/style/gi, '<\\/style');
      return `<style>${css}</style>`;
    }
  );
  html = html.replace(
    /<link\b[^>]*href=["'](\/[^"']+\.css(?:\?[^"']*)?)["'][^>]*rel=["']stylesheet["'][^>]*\/?>/gi,
    (match, href) => {
      const filePath = resolveInsideDir(sourceDir, href);
      if (!filePath) return match;
      const css = fs.readFileSync(filePath, 'utf8').replace(/<\/style/gi, '<\\/style');
      return `<style>${css}</style>`;
    }
  );

  // Inline JS bundles right before </body>
  const pwaIcon192B64 = readAssetBase64('/pwa-192x192.png');
  const appLogoB64 = readAssetBase64('/assets/aistudio/image_0a82307f.png');
  const inlinedScripts = [];
  html = html.replace(
    /<script\b([^>]*)src=["'](\/[^"']+\.js(?:\?[^"']*)?)["']([^>]*)><\/script>/gi,
    (match, before, src, after) => {
      const filePath = resolveInsideDir(sourceDir, src);
      if (!filePath) return match;
      const isModule = /\btype=["']module["']/i.test(before + after);
      let js = fs.readFileSync(filePath, 'utf8').replace(/<\/script/gi, '<\\/script');
      if (pwaIcon192B64) {
        js = js.replace(/(['"])\/pwa-192x192\.png\1/g, `$1data:image/png;base64,${pwaIcon192B64}$1`);
      }
      if (appLogoB64) {
        js = js.replace(
          /(['"])\/assets\/aistudio\/image_0a82307f\.png\1/g,
          `$1data:image/png;base64,${appLogoB64}$1`
        );
      }
      inlinedScripts.push(isModule ? `<script type="module">${js}</script>` : `<script>${js}</script>`);
      return '';
    }
  );

  if (inlinedScripts.length > 0) {
    const scriptBlock = `\n    ${inlinedScripts.join('\n    ')}\n  </body>`;
    html = html.replace(/<\/body>/i, () => scriptBlock);
  }

  const metaBlock = `\n    <!-- ThủyLộ GIS Single-File HTML | Chỉnh sửa cuối: ${lastModifiedLabel} | ISO: ${lastModifiedIso} -->\n    <meta name="last-modified" content="${lastModifiedIso}" />\n    <meta name="x-thuylo-last-modified" content="${lastModifiedLabel}" />`;
  html = html.replace(/<head>/i, () => `<head>${metaBlock}`);

  return html;
}

async function packStaticWebZip(sourceDir, lastModifiedIso, lastModifiedLabel) {
  const zip = new JSZip();

  const walk = (dir, relBase) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const fullPath = path.join(dir, entry.name);
      const relPath = relBase ? `${relBase}/${entry.name}` : entry.name;
      if (relPath === 'downloads' || relPath.startsWith('downloads/')) continue;
      if (
        relPath.startsWith('assets/aistudio/') &&
        relPath !== 'assets/aistudio/image_0a82307f.png'
      ) {
        continue;
      }
      if (entry.isDirectory()) {
        walk(fullPath, relPath);
      } else if (entry.isFile()) {
        if (relPath === 'index.html') {
          let html = fs.readFileSync(fullPath, 'utf8');
          html = html.replace(
            /<link\s+rel=["']manifest["']\s+href=["']\/manifest\.json["']\s+crossorigin=["']use-credentials["']\s*\/?>/i,
            '<link rel="manifest" href="/manifest.json" />'
          );
          const metaBlock = `\n    <!-- ThủyLộ GIS Web Bundle | Chỉnh sửa cuối: ${lastModifiedLabel} | ISO: ${lastModifiedIso} -->\n    <meta name="last-modified" content="${lastModifiedIso}" />`;
          html = html.replace(/<head>/i, () => `<head>${metaBlock}`);
          zip.file(relPath, html);
        } else {
          zip.file(relPath, fs.readFileSync(fullPath));
        }
      }
    }
  };

  walk(sourceDir, '');

  zip.file('_redirects', '/*    /index.html   200\n');
  zip.file(
    '_headers',
    [
      '/index.html',
      '  Cache-Control: no-cache, no-store, must-revalidate',
      '',
      '/sw.js',
      '  Cache-Control: no-cache, no-store, must-revalidate',
      '  Service-Worker-Allowed: /',
      '',
      '/manifest.json',
      '  Content-Type: application/manifest+json; charset=utf-8',
      '  Cache-Control: no-cache',
      '',
      '/assets/*',
      '  Cache-Control: public, max-age=31536000, immutable',
      '',
    ].join('\n')
  );

  zip.file(
    'HUONG_DAN_CHAY_WEB.txt',
    [
      'THUYLO GIS - GOI WEB TINH HOAN CHINH (CHAY TRUC TIEP TREN WEB)',
      `Phien ban chinh sua cuoi: ${lastModifiedLabel}`,
      '==============================================================',
      '',
      '1. CACH DUA LEN WEB NHANH NHAT (MIEN PHI, CO HTTPS SAN):',
      '   - Netlify Drop: mo https://app.netlify.com/drop -> keo tha truc tiep',
      '     file .zip nay (hoac thu muc sau khi giai nen) vao la co link HTTPS ngay.',
      '   - Cloudflare Pages: tao du an moi -> "Upload assets" -> tai file .zip nay len.',
      '   - Hosting rieng (cPanel / Nginx / Apache): giai nen toan bo file ben trong',
      '     vao thu muc goc (public_html) cua ten mien co HTTPS.',
      '',
      '2. LUU Y QUAN TRONG:',
      '   - Khong mo bang cach nhap dup truc tiep file index.html tu o dia (file://)',
      '     vi trinh duyet chan GPS, Camera va cai dat PWA tren file://.',
      '   - Chay qua HTTPS se dung day du: GPS, Camera, DXF, xuat PDF/DXF/INP/Excel/KMZ',
      '     va nut "Cai dat ngay" (PWA) tren ca iPhone & Android.',
      '   - Neu can Dang nhap Google / dong bo Drive tren ten mien moi, hay them',
      '     ten mien do vao Firebase Console -> Authentication -> Settings -> Authorized domains.',
      '',
    ].join('\r\n')
  );

  return zip.generateAsync({
    type: 'nodebuffer',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });
}

async function main() {
  if (!fs.existsSync(DIST_DIR)) {
    throw new Error('dist/ not found. Run `npm run build` first.');
  }

  const buildInfoPath = path.join(DIST_DIR, 'build-info.json');
  const existingInfo = fs.existsSync(buildInfoPath)
    ? JSON.parse(fs.readFileSync(buildInfoPath, 'utf8'))
    : {};

  const lastModifiedMs =
    typeof existingInfo.lastModifiedMs === 'number' && existingInfo.lastModifiedMs > 0
      ? existingInfo.lastModifiedMs
      : Date.now();
  const lastModifiedIso = existingInfo.lastModifiedIso || new Date(lastModifiedMs).toISOString();
  const lastModifiedLabel = formatVietnamTimestamp(lastModifiedMs);
  const stamp = formatVietnamFileStamp(lastModifiedMs);

  // Build root-base ('/') bundles in temp directories so standalone HTML & ZIP work on any host
  const prevBase = process.env.VITE_BASE_PATH;
  process.env.VITE_BASE_PATH = '/';

  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'thuylo-export-'));
  const singleDir = path.join(tmpRoot, 'single');
  const webDir = path.join(tmpRoot, 'web');

  try {
    console.log('[build-standalone-export] Building single-file HTML bundle...');
    await viteBuild({
      root: ROOT_DIR,
      logLevel: 'warn',
      build: {
        outDir: singleDir,
        emptyOutDir: true,
        cssCodeSplit: false,
        assetsInlineLimit: 100_000_000,
        rolldownOptions: {
          output: {
            codeSplitting: false,
          },
        },
      },
    });

    console.log('[build-standalone-export] Building root-base static web bundle for ZIP...');
    await viteBuild({
      root: ROOT_DIR,
      logLevel: 'warn',
      build: {
        outDir: webDir,
        emptyOutDir: true,
      },
    });

    fs.mkdirSync(DOWNLOADS_DIR, { recursive: true });

    const standaloneHtml = inlineStandaloneHtml(singleDir, lastModifiedIso, lastModifiedLabel);
    const htmlOutPath = path.join(DOWNLOADS_DIR, 'thuylo-gis-latest.html');
    fs.writeFileSync(htmlOutPath, standaloneHtml, 'utf8');

    const zipBuffer = await packStaticWebZip(webDir, lastModifiedIso, lastModifiedLabel);
    const zipOutPath = path.join(DOWNLOADS_DIR, 'thuylo-gis-web-latest.zip');
    fs.writeFileSync(zipOutPath, zipBuffer);

    const updatedInfo = {
      ...existingInfo,
      lastModifiedMs,
      lastModifiedIso,
      lastModifiedLabel,
      downloads: {
        stamp,
        html: 'downloads/thuylo-gis-latest.html',
        htmlFilename: `thuylo-gis-${stamp}.html`,
        htmlBytes: Buffer.byteLength(standaloneHtml, 'utf8'),
        zip: 'downloads/thuylo-gis-web-latest.zip',
        zipFilename: `thuylo-gis-web-${stamp}.zip`,
        zipBytes: zipBuffer.length,
      },
    };
    fs.writeFileSync(buildInfoPath, JSON.stringify(updatedInfo, null, 2), 'utf8');

    console.log(
      `[build-standalone-export] Done! HTML ${(updatedInfo.downloads.htmlBytes / (1024 * 1024)).toFixed(2)} MB | ZIP ${(updatedInfo.downloads.zipBytes / (1024 * 1024)).toFixed(2)} MB | Stamp ${stamp}`
    );
  } finally {
    if (prevBase === undefined) {
      delete process.env.VITE_BASE_PATH;
    } else {
      process.env.VITE_BASE_PATH = prevBase;
    }
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error('[build-standalone-export] Failed:', err);
  process.exit(1);
});
