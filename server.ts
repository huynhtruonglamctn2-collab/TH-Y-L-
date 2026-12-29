import crypto from 'crypto';
import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import JSZip from 'jszip';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { build as viteBuild, createServer as createViteServer } from 'vite';

const __filename = fileURLToPath(import.meta.url);
const ROOT_DIR = path.dirname(__filename);
const DIST_DIR = path.resolve(ROOT_DIR, 'dist');
const SRC_DIR = path.resolve(ROOT_DIR, 'src');
const PUBLIC_DIR = path.resolve(ROOT_DIR, 'public');
const BUILD_INFO_PATH = path.join(DIST_DIR, 'build-info.json');
const IS_PROD = process.env.NODE_ENV === 'production';
const PORT = Number(process.env.PORT) || 3000;

interface ClaimedPasscodeHash {
  salt: string;
  hash: string;
}

// In-memory fallback hash set once by the inline first-run claim form when DOWNLOAD_CODE_PASSWORD env is unset.
// Any configured process.env.DOWNLOAD_CODE_PASSWORD always overrides this.
let claimedHash: ClaimedPasscodeHash | null = null;
let activeBuildPromise: Promise<void> | null = null;
let activeSingleBuildPromise: Promise<void> | null = null;
const SINGLE_DIST_DIR = path.join(os.tmpdir(), 'thuylo-gis-single-dist');
let cachedSingleHtml: {
  lastModifiedMs: number;
  html: string;
  lastModifiedIso: string;
  lastModifiedLabel: string;
} | null = null;

// Simple per-IP failed-attempt rate limiter for password routes
const FAILED_ATTEMPT_WINDOW_MS = 5 * 60 * 1000;
const MAX_FAILED_ATTEMPTS = 8;
const failedAttempts = new Map<string, { count: number; resetAt: number }>();

function getClientIp(req: express.Request): string {
  return req.ip || req.socket.remoteAddress || 'unknown';
}

function isRateLimited(ip: string): boolean {
  const rec = failedAttempts.get(ip);
  if (!rec) return false;
  if (Date.now() > rec.resetAt) {
    failedAttempts.delete(ip);
    return false;
  }
  return rec.count >= MAX_FAILED_ATTEMPTS;
}

function recordFailedAttempt(ip: string): void {
  const now = Date.now();
  if (failedAttempts.size >= 500) {
    for (const [k, v] of failedAttempts.entries()) {
      if (now > v.resetAt) failedAttempts.delete(k);
    }
  }
  const rec = failedAttempts.get(ip);
  if (!rec || now > rec.resetAt) {
    failedAttempts.set(ip, { count: 1, resetAt: now + FAILED_ATTEMPT_WINDOW_MS });
  } else {
    rec.count += 1;
  }
}

function clearFailedAttempts(ip: string): void {
  failedAttempts.delete(ip);
}

function getEnvPassword(): string {
  return (process.env.DOWNLOAD_CODE_PASSWORD || '').trim();
}

function sha256Equal(a: string, b: string): boolean {
  const ha = crypto.createHash('sha256').update(a, 'utf8').digest();
  const hb = crypto.createHash('sha256').update(b, 'utf8').digest();
  return crypto.timingSafeEqual(ha, hb);
}

function hashWithScrypt(password: string): ClaimedPasscodeHash {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return { salt, hash };
}

function verifyScrypt(password: string, stored: ClaimedPasscodeHash): boolean {
  const derived = crypto.scryptSync(password, stored.salt, 64);
  const expected = Buffer.from(stored.hash, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

function verifyPassword(candidate: string): boolean {
  const envPw = getEnvPassword();
  if (envPw.length > 0) {
    return sha256Equal(candidate, envPw);
  }
  if (claimedHash) {
    return verifyScrypt(candidate, claimedHash);
  }
  return false;
}

function getLatestMtimeMs(dirOrFile: string): number {
  if (!fs.existsSync(dirOrFile)) return 0;
  const stat = fs.statSync(dirOrFile);
  if (!stat.isDirectory()) return stat.mtimeMs;
  let latest = stat.mtimeMs;
  for (const entry of fs.readdirSync(dirOrFile, { withFileTypes: true })) {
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

function getLatestSourceMtimeMs(): number {
  const candidates = [
    SRC_DIR,
    PUBLIC_DIR,
    path.join(ROOT_DIR, 'index.html'),
    path.join(ROOT_DIR, 'vite.config.ts'),
    path.join(ROOT_DIR, 'package.json'),
    path.join(ROOT_DIR, 'firebase-applet-config.json'),
  ];
  let latest = 0;
  for (const target of candidates) {
    const m = getLatestMtimeMs(target);
    if (m > latest) latest = m;
  }
  return latest > 0 ? Math.floor(latest) : Date.now();
}

function readBuildInfo(): { lastModifiedMs?: number; lastModifiedIso?: string; builtAtMs?: number } | null {
  try {
    if (!fs.existsSync(BUILD_INFO_PATH)) return null;
    return JSON.parse(fs.readFileSync(BUILD_INFO_PATH, 'utf8')) as {
      lastModifiedMs?: number;
      lastModifiedIso?: string;
      builtAtMs?: number;
    };
  } catch {
    return null;
  }
}

function getEffectiveLastModifiedMs(): number {
  if (!IS_PROD) {
    return getLatestSourceMtimeMs();
  }
  const info = readBuildInfo();
  if (info && typeof info.lastModifiedMs === 'number' && info.lastModifiedMs > 0) {
    return Math.floor(info.lastModifiedMs);
  }
  const distIndex = path.join(DIST_DIR, 'index.html');
  if (fs.existsSync(distIndex)) {
    return Math.floor(fs.statSync(distIndex).mtimeMs);
  }
  return Date.now();
}

function formatVietnamTimestamp(ms: number): string {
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
  const get = (t: string) => parts.find((p) => p.type === t)?.value || '00';
  return `${get('day')}/${get('month')}/${get('year')} ${get('hour')}:${get('minute')}:${get('second')} (GMT+7)`;
}

function formatVietnamFileStamp(ms: number): string {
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
  const get = (t: string) => parts.find((p) => p.type === t)?.value || '00';
  return `${get('year')}${get('month')}${get('day')}-${get('hour')}${get('minute')}`;
}

function resolveInsideDir(baseDir: string, assetHref: string): string | null {
  const cleanHref = assetHref.split('?')[0].split('#')[0].replace(/^\/+/, '');
  if (!cleanHref || cleanHref.includes('\0')) return null;
  const resolved = path.resolve(baseDir, cleanHref);
  if (!resolved.startsWith(baseDir + path.sep)) return null;
  if (!fs.existsSync(resolved) || !fs.statSync(resolved).isFile()) return null;
  return resolved;
}

async function ensureFreshDistBuild(): Promise<void> {
  const distIndex = path.join(DIST_DIR, 'index.html');
  if (IS_PROD) {
    if (!fs.existsSync(distIndex)) {
      throw new Error('Production build not found.');
    }
    return;
  }

  const distMtime = fs.existsSync(distIndex) ? fs.statSync(distIndex).mtimeMs : 0;
  const buildInfo = readBuildInfo();
  const latestSrcMtime = getLatestSourceMtimeMs();

  if (
    distMtime > 0 &&
    distMtime >= latestSrcMtime &&
    buildInfo &&
    typeof buildInfo.lastModifiedMs === 'number' &&
    buildInfo.lastModifiedMs >= latestSrcMtime
  ) {
    return;
  }

  if (!activeBuildPromise) {
    activeBuildPromise = (async () => {
      try {
        await viteBuild({
          root: ROOT_DIR,
          logLevel: 'warn',
        });
      } finally {
        activeBuildPromise = null;
      }
    })();
  }
  await activeBuildPromise;
}

async function ensureFreshSingleDistBuild(latestSrcMtime: number): Promise<string> {
  const singleIndex = path.join(SINGLE_DIST_DIR, 'index.html');
  const existingMtime = fs.existsSync(singleIndex) ? fs.statSync(singleIndex).mtimeMs : 0;
  if (existingMtime > 0 && existingMtime >= latestSrcMtime) {
    return SINGLE_DIST_DIR;
  }

  if (!activeSingleBuildPromise) {
    activeSingleBuildPromise = (async () => {
      try {
        await viteBuild({
          root: ROOT_DIR,
          logLevel: 'warn',
          build: {
            outDir: SINGLE_DIST_DIR,
            emptyOutDir: true,
            cssCodeSplit: false,
            assetsInlineLimit: 100_000_000,
            rolldownOptions: {
              output: {
                codeSplitting: false,
              },
            },
          } as Parameters<typeof viteBuild>[0] extends { build?: infer B } ? B : never,
        });
      } finally {
        activeSingleBuildPromise = null;
      }
    })();
  }
  await activeSingleBuildPromise;
  return SINGLE_DIST_DIR;
}

async function buildStandaloneHtml(): Promise<{
  html: string;
  lastModifiedMs: number;
  lastModifiedIso: string;
  lastModifiedLabel: string;
}> {
  const lastModifiedMs = getEffectiveLastModifiedMs();
  if (cachedSingleHtml && cachedSingleHtml.lastModifiedMs === lastModifiedMs) {
    return cachedSingleHtml;
  }

  const lastModifiedIso = new Date(lastModifiedMs).toISOString();
  const lastModifiedLabel = formatVietnamTimestamp(lastModifiedMs);

  let sourceDir = DIST_DIR;
  try {
    sourceDir = await ensureFreshSingleDistBuild(lastModifiedMs);
  } catch {
    // Fallback to standard dist if single-bundle build cannot run in this environment
    await ensureFreshDistBuild();
    sourceDir = DIST_DIR;
  }

  const indexFile = path.join(sourceDir, 'index.html');
  let html = fs.readFileSync(indexFile, 'utf8');

  const readAssetBase64 = (href: string): string | null => {
    const filePath = resolveInsideDir(sourceDir, href) || resolveInsideDir(PUBLIC_DIR, href);
    if (!filePath) return null;
    return fs.readFileSync(filePath).toString('base64');
  };

  // Inline local SVG & PNG icons (<link rel="icon"> and <link rel="apple-touch-icon">)
  html = html.replace(
    /<link\b([^>]*?)href=["'](\/[^"']+\.(?:svg|png)(?:\?[^"']*)?)["']([^>]*?)\/?>/gi,
    (match, before: string, href: string, after: string) => {
      const attrs = before + after;
      if (!/\brel=["'](?:icon|apple-touch-icon)["']/i.test(attrs)) return match;
      const b64 = readAssetBase64(href);
      if (!b64) return match;
      const isSvg = /\.svg(?:\?|$)/i.test(href);
      const mime = isSvg ? 'image/svg+xml' : 'image/png';
      return `<link${before}href="data:${mime};base64,${b64}"${after}/>`;
    }
  );

  // Inline manifest.json as a Base64 data URI with embedded PNG icons (prevents 404 when hosted standalone)
  html = html.replace(
    /<link\b[^>]*rel=["']manifest["'][^>]*\/?>/gi,
    (match) => {
      const manifestPath =
        resolveInsideDir(sourceDir, '/manifest.json') ||
        resolveInsideDir(PUBLIC_DIR, '/manifest.json');
      if (!manifestPath) return match;
      try {
        const parsed = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as {
          icons?: Array<{ src: string; sizes?: string; type?: string; purpose?: string }>;
          [k: string]: unknown;
        };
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
    }
  );

  // Inline local CSS <link rel="stylesheet" href="/assets/..."> safely using replacer callback
  html = html.replace(
    /<link\b[^>]*rel=["']stylesheet["'][^>]*href=["'](\/[^"']+\.css(?:\?[^"']*)?)["'][^>]*\/?>/gi,
    (match, href: string) => {
      const filePath = resolveInsideDir(sourceDir, href);
      if (!filePath) return match;
      const css = fs.readFileSync(filePath, 'utf8').replace(/<\/style/gi, '<\\/style');
      return `<style>${css}</style>`;
    }
  );

  // Also handle href before rel attribute order
  html = html.replace(
    /<link\b[^>]*href=["'](\/[^"']+\.css(?:\?[^"']*)?)["'][^>]*rel=["']stylesheet["'][^>]*\/?>/gi,
    (match, href: string) => {
      const filePath = resolveInsideDir(sourceDir, href);
      if (!filePath) return match;
      const css = fs.readFileSync(filePath, 'utf8').replace(/<\/style/gi, '<\\/style');
      return `<style>${css}</style>`;
    }
  );

  // Collect and inline all local JS bundles, then place them right before </body> so #root exists
  const pwaIcon192B64 = readAssetBase64('/pwa-192x192.png');
  const appLogoB64 = readAssetBase64('/assets/aistudio/image_0a82307f.png');
  const inlinedScripts: string[] = [];
  html = html.replace(
    /<script\b([^>]*)src=["'](\/[^"']+\.js(?:\?[^"']*)?)["']([^>]*)><\/script>/gi,
    (match, before: string, src: string, after: string) => {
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

  // Embed last-modified comment and meta tags directly into the standalone HTML
  const metaBlock = `\n    <!-- ThủyLộ GIS Single-File HTML | Chỉnh sửa cuối: ${lastModifiedLabel} | ISO: ${lastModifiedIso} -->\n    <meta name="last-modified" content="${lastModifiedIso}" />\n    <meta name="x-thuylo-last-modified" content="${lastModifiedLabel}" />`;
  html = html.replace(/<head>/i, () => `<head>${metaBlock}`);

  const result = { html, lastModifiedMs, lastModifiedIso, lastModifiedLabel };
  cachedSingleHtml = result;
  return result;
}

/**
 * Đóng gói toàn bộ bản build web tĩnh (dist/) thành 1 tệp .zip hoàn chỉnh
 * (gồm index.html, assets/*.js|css kể cả chunk xuất PDF, manifest.json, sw.js, icon PNG,
 * kèm _headers & _redirects để kéo thả chạy trực tiếp trên Netlify / Cloudflare Pages / hosting).
 */
async function buildStaticWebZip(): Promise<{
  buffer: Buffer;
  lastModifiedMs: number;
  lastModifiedIso: string;
  lastModifiedLabel: string;
}> {
  await ensureFreshDistBuild();
  const lastModifiedMs = getEffectiveLastModifiedMs();
  const lastModifiedIso = new Date(lastModifiedMs).toISOString();
  const lastModifiedLabel = formatVietnamTimestamp(lastModifiedMs);

  const zip = new JSZip();

  const walkDist = (dir: string, relBase: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const fullPath = path.join(dir, entry.name);
      const relPath = relBase ? `${relBase}/${entry.name}` : entry.name;
      // Chỉ giữ lại các ảnh đang dùng trong app bên trong assets/aistudio (bỏ ảnh chụp màn hình nháp)
      if (
        relPath.startsWith('assets/aistudio/') &&
        relPath !== 'assets/aistudio/image_0a82307f.png'
      ) {
        continue;
      }
      if (entry.isDirectory()) {
        walkDist(fullPath, relPath);
      } else if (entry.isFile()) {
        if (relPath === 'index.html') {
          let html = fs.readFileSync(fullPath, 'utf8');
          // Bỏ crossorigin="use-credentials" trên manifest để tương thích mọi static host (Netlify/Cloudflare/GitHub Pages)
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

  walkDist(DIST_DIR, '');

  // Cấu hình chuẩn cho Netlify Drop / Cloudflare Pages (SPA fallback + chống cache cũ trên Safari iOS)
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

  const buffer = await zip.generateAsync({
    type: 'nodebuffer',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });

  return { buffer, lastModifiedMs, lastModifiedIso, lastModifiedLabel };
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(express.json({ limit: '16kb' }));

  app.get('/api/code-export/status', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const lastModifiedMs = getEffectiveLastModifiedMs();
    res.json({
      configured: getEnvPassword().length > 0,
      claimed: claimedHash !== null,
      hasDistHtml: fs.existsSync(path.join(DIST_DIR, 'index.html')),
      lastModifiedMs,
      lastModifiedIso: new Date(lastModifiedMs).toISOString(),
      lastModifiedLabel: formatVietnamTimestamp(lastModifiedMs),
    });
  });

  app.post('/api/code-export/setup', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (getEnvPassword().length > 0 || claimedHash !== null) {
      res.status(403).json({ error: 'Mật khẩu đã được thiết lập trước đó.' });
      return;
    }
    const password = typeof req.body?.password === 'string' ? req.body.password.trim() : '';
    if (password.length < 6 || password.length > 128) {
      res.status(400).json({ error: 'Mật khẩu phải từ 6 đến 128 ký tự.' });
      return;
    }
    claimedHash = hashWithScrypt(password);
    res.json({ ok: true });
  });

  app.post('/api/code-export/download', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const ip = getClientIp(req);
    if (isRateLimited(ip)) {
      res.status(429).json({ error: 'Thử sai quá nhiều lần. Vui lòng đợi 5 phút rồi thử lại.' });
      return;
    }

    if (getEnvPassword().length === 0 && claimedHash === null) {
      res.status(403).json({ error: 'Chưa thiết lập mật khẩu tải mã nguồn.' });
      return;
    }

    const password = typeof req.body?.password === 'string' ? req.body.password.trim() : '';
    if (!password || password.length > 128 || !verifyPassword(password)) {
      recordFailedAttempt(ip);
      res.status(401).json({ error: 'Mật khẩu không đúng.' });
      return;
    }

    clearFailedAttempts(ip);

    const format = req.body?.format === 'html' ? 'html' : 'zip';

    try {
      if (format === 'html') {
        const { html, lastModifiedMs, lastModifiedIso } = await buildStandaloneHtml();
        const stamp = formatVietnamFileStamp(lastModifiedMs);
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.setHeader('Content-Disposition', `attachment; filename="thuylo-gis-${stamp}.html"`);
        res.setHeader('X-App-Last-Modified', lastModifiedIso);
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.status(200).send(html);
      } else {
        const { buffer, lastModifiedMs, lastModifiedIso } = await buildStaticWebZip();
        const stamp = formatVietnamFileStamp(lastModifiedMs);
        res.setHeader('Content-Type', 'application/zip');
        res.setHeader('Content-Disposition', `attachment; filename="thuylo-gis-web-${stamp}.zip"`);
        res.setHeader('X-App-Last-Modified', lastModifiedIso);
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.status(200).send(buffer);
      }
    } catch {
      res.status(500).json({ error: 'Không thể đóng gói mã nguồn web lúc này. Vui lòng thử lại.' });
    }
  });

  const pwaAssetPaths = new Set([
    '/manifest.json',
    '/sw.js',
    '/pwa-192x192.png',
    '/pwa-512x512.png',
    '/pwa-maskable-512x512.png',
    '/apple-touch-icon.png',
    '/icon.svg',
  ]);

  const isTrustedPwaOrigin = (origin: string, reqHost: string | undefined): boolean => {
    try {
      const parsed = new URL(origin);
      if (reqHost && parsed.host.toLowerCase() === reqHost.toLowerCase()) return true;
      const h = parsed.hostname.toLowerCase();
      return (
        h === 'localhost' ||
        h === '127.0.0.1' ||
        h.endsWith('.run.app') ||
        h.endsWith('.googleusercontent.com') ||
        h.endsWith('.google.com')
      );
    } catch {
      return false;
    }
  };

  app.use((req, res, next) => {
    if (pwaAssetPaths.has(req.path)) {
      const origin = req.headers.origin;
      if (origin && isTrustedPwaOrigin(origin, req.headers.host)) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Access-Control-Allow-Credentials', 'true');
        res.setHeader('Vary', 'Origin');
      }
      if (req.path === '/sw.js') {
        res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
        res.setHeader('Service-Worker-Allowed', '/');
      } else if (req.path === '/manifest.json') {
        res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache');
      }
    }
    next();
  });

  if (!IS_PROD) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(
      '/assets',
      express.static(path.join(DIST_DIR, 'assets'), {
        maxAge: '1y',
        immutable: true,
        fallthrough: false,
      })
    );
    app.use(express.static(DIST_DIR, { index: false }));
    app.get(/^(?!\/api(?:\/|$)).*/, (req, res) => {
      // Never serve index.html for missing JS/CSS/font/image asset files (prevents MIME-type crashes on Safari)
      if (/\.(?:js|mjs|css|map|png|jpg|jpeg|webp|svg|ico|woff2?|ttf|json)$/i.test(req.path)) {
        res.status(404).end();
        return;
      }
      const indexPath = path.join(DIST_DIR, 'index.html');
      if (fs.existsSync(indexPath)) {
        res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
        res.setHeader('Pragma', 'no-cache');
        res.setHeader('Expires', '0');
        res.sendFile(indexPath);
      } else {
        res.status(404).send('App build not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`ThủyLộ GIS server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
