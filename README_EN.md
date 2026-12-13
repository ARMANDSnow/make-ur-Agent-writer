# Continuator · 续

A local writing workbench for original fiction and novel continuation. Start with a premise or import a TXT or EPUB file you have permission to use. Choose where to continue, edit the proposed story arc, and review drafts alongside chapter plans.

[中文](README.md) · [User guide](docs/product/GETTING_STARTED.md) · [Architecture](docs/ARCHITECTURE.md) · [Current status](docs/AGENT_HANDOFF.md)

## Quick start

Run these commands on macOS or Linux. If you already have a checkout, start with the virtual environment in the repository root.

```bash
git clone https://github.com/ARMANDSnow/make-ur-Agent-writer.git
cd make-ur-Agent-writer
python3 -m venv .venv
.venv/bin/python3 -m pip install -r requirements.txt
mkdir -p workspaces
OPENAI_MODEL=mock DRAGON_RAJA_SKIP_DOTENV=1 .venv/bin/python3 main.py web
```

Open the [local workbench](http://127.0.0.1:8765/). Add `--port 9999` to the last command to change ports. Press Ctrl+C to stop the server.

- **Original fiction** follows the staged workbench from premise and setting to outline, chapter plans and drafts.
- **Guided continuation** selects recent chapters and relevant earlier passages up to the chosen starting point. Confirm the arc and chapter count. The writer can pause before a major plot decision.
- **Existing projects** are available in the library. After manually editing a draft, review affected chapters in order, starting with the earliest change.

The command above runs an offline simulation with placeholder text. Real models send relevant context to the configured provider and may incur charges. Guided continuation limits requests and time per task, with no total currency cap. Keep the service local and private.

## Maintenance

The [nine stages](README.md#流水线-sop实时状态) cover import, chapter splitting, extraction, knowledge preparation, planning, writing, review, relationship updates and rolling continuation. See the [architecture guide](docs/ARCHITECTURE.md) for entry points, per-book storage and focused tests, or [HTTP and MCP](integrations/README.md) for integrations.

Keep source text and generated book data private. Run `bash scripts/verify.sh` on a clean implementation commit for full offline verification. Its `mock-functional` result only covers the tested revision and offline behavior. See [project rules](AGENTS.md) and [engineering lessons](docs/ENGINEERING_LESSONS.md) before changing recovery or billing behavior.
