"""Workspace selection, management and the local Web entry point."""

from __future__ import annotations

from argparse import Namespace

from .common import command


def register(sub) -> None:
    command(sub, "workspace-list", workspace_list_command)

    workspace_init_cmd = command(sub, "workspace-init", workspace_init_command)
    workspace_init_cmd.add_argument("name")

    workspace_import_cmd = command(sub, "workspace-import-current", workspace_import_current_command)
    workspace_import_cmd.add_argument("--to", required=True, dest="to_name")
    workspace_import_cmd.add_argument("--dry-run", action="store_true")

    workspace_show_cmd = command(sub, "workspace-show", workspace_show_command)
    workspace_show_cmd.add_argument("--name", default=None)

    web_cmd = command(sub, "web", web_command)
    web_cmd.add_argument("--host", default="127.0.0.1")
    web_cmd.add_argument("--port", type=int, default=8765)


def workspace_list_command(args: Namespace) -> None:
    from src.cli_workspace import list_workspaces, render_list

    print(render_list(list_workspaces()), end="")


def workspace_init_command(args: Namespace) -> None:
    from src.cli_workspace import init_workspace, render_init

    result = init_workspace(args.name)
    print(render_init(result), end="")


def workspace_import_current_command(args: Namespace) -> None:
    from src.cli_workspace import import_current, render_import

    result = import_current(args.to_name, dry_run=args.dry_run)
    print(render_import(result), end="")


def workspace_show_command(args: Namespace) -> None:
    from src.cli_workspace import render_show, show_workspace

    summary = show_workspace(args.name)
    print(render_show(summary), end="")


def web_command(args: Namespace) -> None:
    from src.web.server import serve

    serve(host=args.host, port=args.port)
