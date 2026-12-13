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
        if (name !== 'icon.svg') add(name, fs.readFileSync(path.join('public', name)));
      }
      const source = fs
        .readFileSync('src/sw.template.js', 'utf8')
        .replace('__CACHE__', `enerscore-${hash.digest('hex').slice(0, 12)}`)
        .replace('__FILES__', JSON.stringify(files));
      this.emitFile({ type: 'asset', fileName: 'sw.js', source });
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
    plugins: [react(), offline()],
    define: {
      // The address an iPad on the same Wi-Fi can reach during development. On the
      // computer itself the page address is localhost, which the iPad cannot open.
      __VERSION__: JSON.stringify(command === 'serve' ? 'dev' : version()),
      __DEV_ADDRESS__: JSON.stringify(host ? `http://${host}:${PORT}/` : ''),
    },
    test: { environment: 'node', include: ['src/**/*.test.ts', 'src/**/*.test.tsx'] },
  };
});
