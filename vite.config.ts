import os from 'node:os';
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

export default defineConfig(({ command }) => {
  const host = command === 'serve' ? lanHost() : '';
  return {
    // GitHub Pages serves the site under /enerscore/.
    base: command === 'build' ? '/enerscore/' : '/',
    server: { host: true, port: PORT, strictPort: true },
    define: {
      // The address an iPad on the same Wi-Fi can reach during development. On the
      // computer itself the page address is localhost, which the iPad cannot open.
      __DEV_ADDRESS__: JSON.stringify(host ? `http://${host}:${PORT}/` : ''),
    },
    test: { environment: 'node', include: ['src/**/*.test.ts'] },
  };
});
