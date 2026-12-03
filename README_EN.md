# Continuator

A local multi-agent pipeline for original fiction and novel continuation. It separates knowledge extraction, plotting, drafting, review, and state advancement into recoverable steps. Development and canonical verification default to an offline mock model.

[中文](README.md) · English


## Highlights

- Server-authoritative original/continuation modes and start-safe knowledge views.
- Debate, chapter planning, drafting, 5+1 review, deterministic linting, and controlled retries.
- Long-running recovery with workspace locks, supervisor, heartbeat, watchdog, and budgets.
- Local Web workbench for setup, outlines, chapter plans, drafts, jobs, search, versions, and metrics.
- Workspace isolation for unsupported types, invalid metadata, and unsafe paths.

## Quick start

```bash
python3 -m venv .venv
.venv/bin/python3 -m pip install -r requirements.txt
bash scripts/verify.sh
```

The canonical verifier accepts no arguments, forces mock/offline execution in an isolated synthetic workspace, and writes schema-v3 evidence to `outputs/harness/acceptance.json`. It proves only the `mock-functional` level.

## Run the Web UI

```bash
python3 main.py web
python3 main.py web --port 9999
```

Create a novel from the home page or open an existing work from the library. Other workspace types are hidden.

## Novel pipeline

1. Import and normalize source text.
2. Split chapters and build source maps.
3. Extract entities, events, relations, and facts.
4. Compress and approve knowledge proposals.
5. Debate directions and plan chapters.
6. Draft with bounded retries and recovery.
7. Review; only strict approval completes a chapter.
8. Apply relationship and state proposals.
9. Roll summaries forward and continue under runner/supervisor control.

## Current baseline

See the [project status and acceptance record](README.md) for the current novel workflow baseline.

See [`docs/AGENT_HANDOFF.md`](docs/AGENT_HANDOFF.md) for current state, [`docs/PROJECT_HISTORY.md`](docs/PROJECT_HISTORY.md) for historical decisions, and [`docs/product/GETTING_STARTED.md`](docs/product/GETTING_STARTED.md) for usage.

Private source text and runtime artifacts remain ignored. Never edit original files under `小说txt/`; use proposals or manual overrides for maintained state.
