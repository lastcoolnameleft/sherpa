import { execSync } from 'child_process';
import { readFileSync, writeFileSync, unlinkSync } from 'fs';
import { dirname, join } from 'path';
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

      server.middlewares.use('/api/triage', (req, res) => {
        if (req.method !== 'POST') {
          res.writeHead(405);
          res.end();
          return;
        }

        let body = '';
        req.on('data', chunk => { body += chunk; });
        req.on('end', () => {
          try {
            const { repo, number, title } = JSON.parse(body);
            const config = JSON.parse(
              execSync(`node -e "import{readFileSync}from'fs';import{parse}from'yaml';const c=parse(readFileSync('config.yaml','utf-8'));console.log(JSON.stringify(c.projects['${repo}']||{}))"`, 
              { cwd: __dirname, encoding: 'utf-8', timeout: 10000 })
            );

            const prompt = `You are helping triage a GitHub issue for the project "${repo}" (${config.description || ''}).

The issue currently has a sparse description. Rewrite ONLY the body (not the title) to be more actionable. Include:
- A clear problem statement or goal
- Acceptance criteria (2-4 bullet points)
- Any obvious implementation hints based on the title

Keep it concise (under 200 words). Do not add headings like "## Description". Just write the enriched body text directly.

Current title: ${title}
Current body: (empty or very brief)

Output ONLY the new issue body text, nothing else.`;

            const result = execSync(
              `gh copilot -p ${JSON.stringify(prompt)}`,
              { cwd: __dirname, encoding: 'utf-8', timeout: 60000 }
            );

            // Strip Copilot stats lines
            const lines = result.trim().split('\n');
            const newBody = lines.filter(l =>
              !l.startsWith('Changes') && !l.startsWith('AI Credits') && !l.startsWith('Tokens')
            ).join('\n').trim();

            if (!newBody) throw new Error('Copilot returned empty response');

            // Update the issue on GitHub
            const tmpFile = join(__dirname, '.triage-body.tmp');
            writeFileSync(tmpFile, newBody);
            try {
              execSync(
                `gh issue edit ${number} --repo "lastcoolnameleft/${repo}" --body-file "${tmpFile}"`,
                { cwd: __dirname, encoding: 'utf-8', timeout: 15000 }
              );
            } finally {
              try { unlinkSync(tmpFile); } catch {}
            }

            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ ok: true, newBody }));
          } catch (e) {
            res.writeHead(500, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ ok: false, error: e.message }));
          }
        });
      });
    },
  };
}

export default {
  plugins: [refreshPlugin()],
  server: {
    watch: {
      // Ignore data.json so regenerating it doesn't trigger HMR page reload
      ignored: ['**/src/data.json'],
    },
  },
};
