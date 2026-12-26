/** Shared helpers for SPA-002 browser smoke tests and QA capture. */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(HERE, '../..');
export const PREFIX = '/massage_site/';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.mp4': 'video/mp4',
  '.xml': 'application/xml',
  '.txt': 'text/plain; charset=utf-8',
};

export function buildPreview(label = 'preview') {
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), `spa002-${label}-`));
  const output = path.join(parent, 'preview');
  execFileSync('python3', [path.join(REPO_ROOT, 'scripts/package_scene_lab.py'), output], {
    cwd: REPO_ROOT,
    stdio: 'pipe',
  });
  return { parent, root: output };
}

export function buildProduction(label = 'production') {
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), `spa002-${label}-`));
  const output = path.join(parent, 'public');
  execFileSync('python3', [path.join(REPO_ROOT, 'scripts/package_site.py'), output], {
    cwd: REPO_ROOT,
    stdio: 'pipe',
  });
  return { parent, root: output };
}

/** Serve a packaged directory under /massage_site/ to exercise the GitHub Pages subpath. */
export async function startStaticServer(root, prefix = PREFIX) {
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname === '/favicon.ico') {
      res.writeHead(204);
      res.end();
      return;
    }
    if (!url.pathname.startsWith(prefix)) {
      res.writeHead(404, { 'content-type': 'text/plain' });
      res.end('not found');
      return;
    }
    const relative = decodeURIComponent(url.pathname.slice(prefix.length));
    let file = path.resolve(root, relative);
    if (!file.startsWith(path.resolve(root))) {
      res.writeHead(403);
      res.end('forbidden');
      return;
    }
    if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
    if (!fs.existsSync(file) || !fs.statSync(file).isFile()) {
      res.writeHead(404, { 'content-type': 'text/plain' });
      res.end('not found');
      return;
    }
    const ext = path.extname(file).toLowerCase();
    const headers = { 'content-type': MIME[ext] || 'application/octet-stream', 'cache-control': 'no-store' };
    res.writeHead(200, headers);
    fs.createReadStream(file).pipe(res);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  return {
    port,
    origin: `http://127.0.0.1:${port}`,
    url(relative = '') {
      return `http://127.0.0.1:${port}${prefix}${relative.replace(/^\//, '')}`;
    },
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

const GL_VARIANTS = [
  ['angle-metal', ['--use-angle=metal', '--ignore-gpu-blocklist', '--enable-gpu']],
  ['swiftshader', ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']],
];

/** Launch Chromium with a working WebGL2 backend; returns { browser, backend }. */
export async function launchChromium() {
  const forced = process.env.SPA_GL_BACKEND;
  for (const [backend, args] of GL_VARIANTS) {
    if (forced && forced !== backend) continue;
    const browser = await chromium.launch({ headless: true, args });
    const probe = await browser.newPage();
    const ok = await probe.evaluate(() => Boolean(document.createElement('canvas').getContext('webgl2')));
    await probe.close();
    if (ok) return { browser, backend };
    await browser.close();
  }
  throw new Error('Chromium headless has no WebGL2 backend in this environment');
}

/**
 * Installed in every page before page scripts: counts rAF requests, WebGL2
 * contexts, loseContext calls and event listeners without touching app code.
 */
export function installQaInstrumentation() {
  const qa = {
    raf: { scheduled: 0, cancelled: 0, calledBack: 0, pending: new Set(), maxPending: 0 },
    contexts: { getWebgl2: 0, connectedCreated: 0, loseCalls: 0, canvases: [] },
    listeners: { total: 0, window: 0, document: 0, added: 0, removed: 0 },
  };
  window.__qa = qa;

  const origRaf = window.requestAnimationFrame.bind(window);
  const origCaf = window.cancelAnimationFrame.bind(window);
  window.requestAnimationFrame = (callback) => {
    // Playwright's own waitForFunction polling uses rAF from an injected utility
    // script; do not attribute harness frames to the application loop.
    if (/UtilityScript|eval at evaluate/.test(new Error().stack || '')) return origRaf(callback);
    qa.raf.scheduled += 1;
    const id = origRaf((timestamp) => {
      if (qa.raf.pending.delete(id)) qa.raf.calledBack += 1;
      callback(timestamp);
    });
    qa.raf.pending.add(id);
    if (qa.raf.pending.size > qa.raf.maxPending) qa.raf.maxPending = qa.raf.pending.size;
    return id;
  };
  window.cancelAnimationFrame = (id) => {
    qa.raf.cancelled += 1;
    qa.raf.pending.delete(id);
    return origCaf(id);
  };

  const origGetContext = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function getContext(type, ...args) {
    const context = origGetContext.call(this, type, ...args);
    if (type === 'webgl2' && context) {
      qa.contexts.getWebgl2 += 1;
      if (this.isConnected) {
        qa.contexts.connectedCreated += 1;
        qa.contexts.canvases.push(this);
      }
    }
    return context;
  };

  try {
    const proto = WebGL2RenderingContext.prototype;
    const origGetExtension = proto.getExtension;
    proto.getExtension = function getExtension(name) {
      const ext = origGetExtension.call(this, name);
      if (name === 'WEBGL_lose_context' && ext && !ext.__qaWrapped) {
        const originalLose = ext.loseContext.bind(ext);
        ext.loseContext = () => {
          qa.contexts.loseCalls += 1;
          try {
            originalLose();
          } catch {
            /* already lost */
          }
        };
        ext.__qaWrapped = true;
      }
      return ext;
    };
  } catch {
    /* WebGL2RenderingContext missing (WebGL disabled test) */
  }

  const origAdd = EventTarget.prototype.addEventListener;
  const origRemove = EventTarget.prototype.removeEventListener;
  const bump = (target, delta) => {
    qa.listeners.total += delta;
    if (target === window) qa.listeners.window += delta;
    if (target === document) qa.listeners.document += delta;
    if (delta > 0) qa.listeners.added += 1;
    else qa.listeners.removed += 1;
  };
  EventTarget.prototype.addEventListener = function addEventListener(type, listener, options) {
    bump(this, 1);
    return origAdd.call(this, type, listener, options);
  };
  EventTarget.prototype.removeEventListener = function removeEventListener(type, listener, options) {
    bump(this, -1);
    return origRemove.call(this, type, listener, options);
  };

  qa.activeContexts = () => qa.contexts.canvases.filter((canvas) => {
    const gl = origGetContext.call(canvas, 'webgl2');
    return canvas.isConnected && gl && !gl.isContextLost();
  }).length;
  qa.listenerSnapshot = () => ({
    total: qa.listeners.total,
    window: qa.listeners.window,
    document: qa.listeners.document,
  });
  qa.resetRafPeak = () => {
    qa.raf.maxPending = qa.raf.pending.size;
  };
}

export async function newInstrumentedContext(browser, options = {}) {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    ...options,
  });
  await context.addInitScript(installQaInstrumentation);
  const page = await context.newPage();
  const errors = [];
  const requests = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console.error: ${message.text()}`);
  });
  page.on('request', (request) => requests.push(request.url()));
  page.on('requestfailed', (request) => {
    const failure = request.failure()?.errorText || 'failed';
    if (!failure.includes('ERR_ABORTED')) errors.push(`requestfailed: ${request.url()} (${failure})`);
  });
  return { context, page, errors, requests };
}

export function getState(page) {
  return page.evaluate(() => window.__sceneLab?.getState() ?? null);
}

export async function waitForScene(page, { timeout = 20000, allowStatic = false } = {}) {
  await page.waitForFunction(
    (staticAllowed) => {
      const state = window.__sceneLab?.getState();
      if (!state) return false;
      if (state.status === 'ready' && state.app?.host?.revealed) return true;
      if (staticAllowed && (state.status === 'static' || state.status === 'error')) return true;
      return state.status === 'error';
    },
    allowStatic,
    { timeout }
  );
  return getState(page);
}

export function labUrl(server, query = '') {
  return server.url(`dev/scene-lab/index.html${query ? `?${query}` : ''}`);
}

export function assertNoErrors(errors, label = '') {
  const real = errors.filter((line) => !line.includes('GL Driver Message'));
  if (real.length) throw new Error(`Unexpected browser errors ${label}:\n${real.join('\n')}`);
}
