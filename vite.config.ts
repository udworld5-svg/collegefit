import { defineConfig, type Plugin } from 'vitest/config';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';

const BASE = '/collegefit/';

/**
 * Writes dist/sw.js with a precache list of every built file, so the app shell
 * keeps working when the device is offline after the first visit.
 */
function offlineShell(): Plugin {
  return {
    name: 'collegefit-offline-shell',
    apply: 'build',
    closeBundle() {
      const dist = 'dist';
      const templatePath = join('src', 'sw.template.js');
      if (!existsSync(templatePath) || !existsSync(dist)) return;
      const files: string[] = [];
      const walk = (dir: string) => {
        for (const name of readdirSync(dir)) {
          const full = join(dir, name);
          if (statSync(full).isDirectory()) walk(full);
          else {
            const rel = relative(dist, full).split('\\').join('/');
            if (rel !== 'sw.js') files.push(rel);
          }
        }
      };
      walk(dist);
      const precache = files.map((f) => (f === 'index.html' ? './' : './' + f));
      const version = createHash('sha256')
        .update(JSON.stringify(precache.map((p) => [p, readFileSync(join(dist, p === './' ? 'index.html' : p.slice(2))).length])))
        .digest('hex')
        .slice(0, 12);
      const source = readFileSync(templatePath, 'utf8')
        .replace('__VERSION__', version)
        .replace('__PRECACHE__', JSON.stringify(precache, null, 2));
      writeFileSync(join(dist, 'sw.js'), source);
    },
  };
}

export default defineConfig({
  base: BASE,
  plugins: [offlineShell()],
  build: {
    target: 'es2020',
    sourcemap: false,
  },
  test: {
    include: ['tests/unit/**/*.test.ts'],
    environment: 'node',
  },
});
