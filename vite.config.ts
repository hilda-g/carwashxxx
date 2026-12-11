import { defineConfig, type Plugin } from 'vite';
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * Dev only: the character editor (src/dev/ZoneEditor.ts) saves a girl's zones and lines here, into
 * src/data/girls/<id>.json. Those files are not watched, so a save doesn't reload the page (the edits are
 * already live in the game); the module is invalidated so the next reload reads the new file.
 */
function girlsSave(): Plugin {
  return {
    name: 'girls-save',
    apply: 'serve',
    config: () => ({ server: { watch: { ignored: ['**/src/data/girls/**'] } } }),
    configureServer(server) {
      server.middlewares.use('/__girls/', (req, res) => {
        const id = (req.url ?? '').replace(/^\//, '').split('?')[0];
        if (req.method !== 'POST' || !/^[a-z0-9_-]+$/.test(id)) { res.statusCode = 400; res.end('bad request'); return; }
        let body = '';
        req.on('data', (c) => { body += c; });
        req.on('end', () => {
          try {
            const file = resolve(__dirname, 'src/data/girls', `${id}.json`);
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
