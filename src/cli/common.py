"""Shared CLI validation and argument binding."""

from __future__ import annotations

import sys
from contextlib import contextmanager

from src import run_params


def command(sub, name, handler, **kwargs):
    parser = sub.add_parser(name, **kwargs)
    parser.set_defaults(handler=handler)
    return parser


@contextmanager
def write_lock(source: str):
    """Preserve the blocked exit status across the CLI's mutating commands."""
    from src.workspace_lock import WorkspaceLocked, acquire_write_lock

    try:
        with acquire_write_lock(source=source):
            yield
    except WorkspaceLocked as exc:
        print(str(exc), file=sys.stderr)
        raise SystemExit(4) from exc


def validate_run_params(raw: dict, *, fields: tuple) -> None:
    """iter064 #1: enforce the same numeric caps + finite guards the WebUI
    applies (src/run_params.py) before the CLI hands raw argparse ints/floats to
    the runner. Without this, ``--chapters 999999999`` reaches book_runner's
    ``list(range(...))`` (OOM) and ``--budget-cny nan`` silently disables the
    cost gate (``current_cost > nan`` is always False). Hard-reject with
    ``SystemExit(2)`` — argparse's usage-error convention, distinct from the
    runner's 1/3/4 status exit codes."""
    error, _ = run_params.validate_run_params(raw, fields=fields)
    if error:
        print(f"error: {error}", file=sys.stderr)
        raise SystemExit(2)


def require_supported_workspace(name: str | None) -> None:
    """Reject direct CLI access to recognized but unsupported workspaces."""

    from src import paths
    from src.web import workspace_meta

    identity = paths.probe_workspace_identity(name or paths.workspace_root(""))
    if identity is None or not workspace_meta.root_is_supported(identity.root):
        print("error: workspace is not available on this branch", file=sys.stderr)
        raise SystemExit(2)
