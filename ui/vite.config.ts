import { globSync } from 'node:fs';
import { resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

// Inspect the resolved production graph, excluding tests, declarations and generated code.
const checkUI: Plugin = {
  name: 'squirrel-ui-checks',
  apply: 'build',
  generateBundle(_, bundle) {
    const files = new Set(globSync('src/**/*.{ts,tsx}', {
      exclude: ['**/*.test.ts', '**/*.d.ts', 'src/pb/**'],
    }).map(file => resolve(file)));
    const modules = new Set(this.getModuleIds());
    const seen = new Set<string>();
    const stack: string[] = [];
    const visit = (id: string) => {
      if (!files.has(id)) return;
      if (stack.includes(id)) this.error('Circular UI import: ' + [...stack.slice(stack.indexOf(id)), id].join(' → '));
      if (seen.has(id)) return;
      seen.add(id);
      stack.push(id);
      for (const dep of this.getModuleInfo(id)?.importedIds ?? []) visit(dep);
      stack.pop();
    };
    for (const file of files) {
      if (!modules.has(file)) this.error('Unreachable UI module: ' + file);
      visit(file);
    }

    const initial = new Set<string>();
    const include = (file: string) => {
      const chunk = bundle[file];
      if (!chunk || chunk.type !== 'chunk' || initial.has(file)) return;
      initial.add(file);
      chunk.imports.forEach(include);
    };
    for (const chunk of Object.values(bundle)) if (chunk.type === 'chunk' && chunk.isEntry) include(chunk.fileName);
    let bytes = 0;
    for (const file of initial) {
      const chunk = bundle[file];
      if (chunk.type === 'chunk') bytes += gzipSync(chunk.code).length;
    }
    console.log(`Initial JS including static imports: ${bytes} bytes gzip`);
    if (!bytes || bytes > 240000) this.error('Check initial JS against the 240,000 byte gzip budget.');
  },
};

export default defineConfig({
  plugins: [react(), checkUI],
  server: {
    port: 5173,
    proxy: { '/v1.': 'http://127.0.0.1:7341' },
  },
});
