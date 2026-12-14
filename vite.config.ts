import { execSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import react from '@vitejs/plugin-react';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

const PORT = 5173;

/** The first IPv4 address of this computer on the local network, or '' when there is none. */
function lanHost(): string {
  for (const list of Object.values(os.networkInterfaces())) {
    for (const a of list ?? []) {
      if (a.family === 'IPv4' && !a.internal) return a.address;
    }
  }
  return '';
}

/**
 * Writes sw.js, the service worker that makes the built app work offline. The file
 * lists every built file. Its cache name changes when a file changes, so the
 * browser installs the new version.
 */
function offline(): Plugin {
  return {
    name: 'enerscore-offline',
    apply: 'build',
    generateBundle(_options, bundle) {
      const hash = createHash('sha256');
      const files = ['./'];
      const add = (name: string, content: string | Uint8Array) => {
        files.push(name);
        hash.update(name).update(content);
      };
      for (const file of Object.values(bundle)) {
        if (file.fileName !== 'index.html') add(file.fileName, file.type === 'chunk' ? file.code : file.source);
        else hash.update(file.type === 'asset' ? file.source : '');
      }
      // Vite copies the public folder after this hook, so read it from the source.
      for (const name of fs.readdirSync('public')) {
        add(name, fs.readFileSync(path.join('public', name)));
      }
      const source = fs
        .readFileSync('src/sw.template.js', 'utf8')
        .replace('__CACHE__', `enerscore-${hash.digest('hex').slice(0, 12)}`)
        .replace('__FILES__', JSON.stringify(files));
      this.emitFile({ type: 'asset', fileName: 'sw.js', source });
    },
  };
}

/**
 * pdf.js decodes some images with WebAssembly files that it loads from a folder: jbig2.wasm
 * for scans compressed as JBIG2 or CCITT fax, openjpeg.wasm for JPEG 2000 images, and
 * qcms_bg.wasm for colour profiles. Without them such a page draws blank. This serves the
 * files from the installed pdfjs-dist during development and puts them in the build, so
 * they always match the pdf.js version.
 */
const PDFJS_WASM = ['jbig2.wasm', 'openjpeg.wasm', 'qcms_bg.wasm'];
const PDFJS_WASM_DIR = 'pdfjs-wasm';

function pdfjsWasm(): Plugin {
  const source = (name: string) => path.join('node_modules', 'pdfjs-dist', 'wasm', name);
  return {
    name: 'enerscore-pdfjs-wasm',
    configureServer(server) {
      server.middlewares.use(`/${PDFJS_WASM_DIR}/`, (req, res, next) => {
        const name = (req.url ?? '').replace(/^\//, '').split('?')[0];
        if (!PDFJS_WASM.includes(name)) return next();
        res.setHeader('Content-Type', 'application/wasm');
        res.end(fs.readFileSync(source(name)));
      });
    },
    generateBundle() {
      for (const name of PDFJS_WASM) this.emitFile({ type: 'asset', fileName: `${PDFJS_WASM_DIR}/${name}`, source: fs.readFileSync(source(name)) });
    },
  };
}

/** The date and short id of the last commit, for the version label on the list of scores. */
function version(): string {
  try {
    return execSync('git log -1 --format=%cd.%h --date=format:%Y-%m-%d', { encoding: 'utf8' }).trim();
  } catch {
    return 'unknown';
  }
}

export default defineConfig(({ command }) => {
  const host = command === 'serve' ? lanHost() : '';
  return {
    // GitHub Pages serves the site under /enerscore/.
    base: command === 'build' ? '/enerscore/' : '/',
    server: { host: true, port: PORT, strictPort: true },
    // pdfjsWasm comes before offline, so the offline list has its files.
    plugins: [react(), pdfjsWasm(), offline()],
    define: {
      // The address an iPad on the same Wi-Fi can reach during development. On the
      // computer itself the page address is localhost, which the iPad cannot open.
      __VERSION__: JSON.stringify(command === 'serve' ? 'dev' : version()),
      __DEV_ADDRESS__: JSON.stringify(host ? `http://${host}:${PORT}/` : ''),
    },
    test: { environment: 'node', include: ['src/**/*.test.ts', 'src/**/*.test.tsx'] },
  };
});
