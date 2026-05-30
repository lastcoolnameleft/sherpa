import { execSync } from 'child_process';
import { readFileSync } from 'fs';
import { dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));

function refreshPlugin() {
  return {
    name: 'dashboard-refresh',
    configureServer(server) {
      server.middlewares.use('/api/refresh', (req, res) => {
        try {
          execSync('node generate.js', { cwd: __dirname, timeout: 60000 });
          const data = JSON.parse(
            readFileSync(`${__dirname}/src/data.json`, 'utf-8')
          );
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: true, changes: data.changes || [], data }));
        } catch (e) {
          res.writeHead(500, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: false, error: e.message }));
        }
      });
    },
  };
}

export default {
  plugins: [refreshPlugin()],
};
