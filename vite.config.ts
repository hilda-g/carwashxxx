import { defineConfig, type Plugin } from 'vite';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * Dev only: the character editor (src/dev/ZoneEditor.ts) reads and saves a girl's zones and lines here,
 * in src/data/girls/<id>.json. A change to those files never reloads the page (the editor's edits are already
 * live in the game), but the files stay watched, so the next reload always reads what is on disk.
 */
function girlsSave(): Plugin {
  return {
    name: 'girls-save',
    apply: 'serve',
    handleHotUpdate({ file }) { if (/[\\/]src[\\/]data[\\/]girls[\\/]/.test(file)) return []; },
    configureServer(server) {
      server.middlewares.use('/__girls/', (req, res) => {
        const id = (req.url ?? '').replace(/^\//, '').split('?')[0];
        if (!/^[a-z0-9_-]+$/.test(id)) { res.statusCode = 400; res.end('bad request'); return; }
        const file = resolve(__dirname, 'src/data/girls', `${id}.json`);
        if (req.method === 'GET') { // the file as it is on disk right now
          try { res.setHeader('content-type', 'application/json'); res.end(readFileSync(file, 'utf8')); } catch { res.statusCode = 404; res.end('{}'); }
          return;
        }
        if (req.method !== 'POST') { res.statusCode = 405; res.end('method'); return; }
        let body = '';
        req.on('data', (c) => { body += c; });
        req.on('end', () => {
          try {
            writeFileSync(file, JSON.stringify(JSON.parse(body), null, 2) + '\n');
            for (const m of server.moduleGraph.getModulesByFile(file) ?? []) server.moduleGraph.invalidateModule(m);
            res.end('ok');
          } catch (e) { res.statusCode = 500; res.end(String(e)); }
        });
      });
    },
  };
}

// base './' so the same build runs from itch.io, any sub-path, and inside Electron (file://)
export default defineConfig({
  base: './',
  plugins: [girlsSave()],
  build: { target: 'es2022', assetsInlineLimit: 0 },
});
