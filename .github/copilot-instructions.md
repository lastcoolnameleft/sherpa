# Copilot Instructions — Sherpa

## Architecture

This is a personal project dashboard with a web UI:

- **`config.yaml`** — Single source of truth for all project metadata (priorities, deadlines, notes, categories).
- **`generate.js`** — Parses `config.yaml`, fetches live issues/PRs via `gh` CLI, scores and deduplicates them, and writes `src/data.json`.
- **Web UI (`index.html` + `src/`)** — A Vite-powered static site that renders the generated JSON. Read-only, no runtime API calls.

**Data flow:**
- `config.yaml` → `node generate.js` → `src/data.json` → web UI via Vite

## Commands

```bash
# Generate dashboard data (fetches from GitHub, writes src/data.json)
npm run generate

# Run web UI dev server
npm run dev

# Build web UI for production
npm run build
```

## Key Conventions

- **ES Modules** — The project uses `"type": "module"` in package.json. Use `import`/`export` syntax, not `require`.
- **No framework** — The web UI is vanilla JS with direct DOM manipulation. No React/Vue/etc.
- **Smoke test deduplication** — Both `dashboard.sh` and `generate.js` collapse repeated "🚨 Staging smoke test" issues per repo, keeping only the most recent. Maintain this behavior when modifying issue display logic.
- **Scoring system** — `generate.js` scores issues by project priority, severity label, label type, recency, and penalizes auto-generated smoke test issues. The score is used for sorting only.
  - Severity labels: `severity:critical` (+40), `severity:high` (+25), `severity:medium` (+15), `severity:low` (+5)
- **GitHub user** — Hardcoded as `lastcoolnameleft` in multiple files. Search all files if changing.
