# Sherpa 🏔️

A personal project coach that tells you **what to work on next** when you have
an hour of free time.

![Sherpa Dashboard](docs/screenshot.png)

## Quick Start

```bash
npm run generate        # Fetch live GitHub data → src/data.json
npm run dev             # Open the web dashboard
```

## How It Works

1. **Pulls live issues** from your active GitHub repos (via `gh` CLI)
2. **Categorizes** work by type (bug, feature, content, infra)
3. **Scores and ranks** based on priority, deadlines, and recency
4. **Deduplicates noise** (e.g., collapses repeated smoke test failures)
5. **Presents a web UI** organized around what to do next

## Configuration

Edit `config.yaml` to:
- Add/remove projects
- Change priorities (1 = highest, 5 = lowest)
- Set deadlines for time-bound goals
- Add notes for prioritization context
- Adjust categories and tags

## Work Modes

| Mode | When to use | Typical time |
|------|------------|--------------|
| `fix-it` | Something's broken, fix stability | 30-60 min |
| `build` | Want to make progress on features | 60+ min |
| `explore` | Want to try new things, have fun | Variable |
| `write` | Create content, blog posts | 30-90 min |
| `maintain` | Clean up infra, deps, CI/CD | 15-45 min |

## Project Categories

- **Products**: duckiehunt, con-quest, tracker-platform, capeetal-tracker
- **Content**: lastcoolnameleft-blog, great-american-tailgate
- **Infra**: agent-p, vm-config, snippy
- **Maker**: trebuchet-simulator, d20, led-lanyard

## Requirements

- `gh` CLI (authenticated)
- Node.js
