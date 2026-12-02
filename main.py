"""Command-line entry point for the novel workflow."""

from __future__ import annotations

import argparse
import os
import sys

from src.cli import diagnostics, ingest, runs, workspaces, writing
from src.cli.common import require_supported_workspace as _require_supported_workspace
from src.cli.common import validate_run_params as _validate_cli_run_params
from src.cli.ingest import init_book_pipeline


def _consume_book_pre_arg() -> None:
    """Iter 017: pre-parse a global ``--book <name>`` flag.

    argparse subparsers are not great at accepting a parent-level flag both
    before and inside subcommand position. We strip ``--book`` from sys.argv
    here and set ``WORKSPACE_NAME`` so every ``src.paths.*`` call downstream
    sees the active workspace. ``--book`` may appear anywhere in argv.
    """
    argv = sys.argv[1:]
    book: str | None = None
    keep: list[str] = []
    i = 0
    while i < len(argv):
        arg = argv[i]
        if arg == "--book":
            if i + 1 >= len(argv):
                raise SystemExit("--book requires a value")
            book = argv[i + 1]
            i += 2
            continue
        if arg.startswith("--book="):
            book = arg.split("=", 1)[1]
            i += 1
            continue
        keep.append(arg)
        i += 1
    if book is not None:
        os.environ["WORKSPACE_NAME"] = book
    sys.argv = [sys.argv[0], *keep]


def run_preflight(root=None):
    """Retain the programmatic preflight entry point without loading models at startup."""
    from src.preflight import run_preflight as check

    return check(root=root)


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description="Dragon Raja AI Continuer MVP")
    commands = parser.add_subparsers(dest="command", required=True)
    for group in (ingest, writing, runs, diagnostics, workspaces):
        group.register(commands)
    return parser


def main() -> None:
    _consume_book_pre_arg()
    args = build_parser().parse_args()
    # Resolve the same environment that lazy-loaded services will observe.
    from src.config import load_dotenv_if_available

    load_dotenv_if_available()
    # Workspace management resolves its target separately. Every other command
    # defaults to validating the active workspace before loading its service.
    if args.command not in {"workspace-list", "workspace-init", "workspace-import-current", "web"}:
        from src import paths

        name = args.name if args.command == "workspace-show" else None
        _require_supported_workspace(name or paths.workspace_name())
    args.handler(args)


if __name__ == "__main__":
    main()
