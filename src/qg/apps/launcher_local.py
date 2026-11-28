"""Serve the standalone qg browser app without B-Fabric."""

import sys
from pathlib import Path
from threading import Timer
from webbrowser import open as open_browser

import cyclopts
import uvicorn
from fastapi import FastAPI

from qg.logging_setup import configure_logging
from qg.web.queue import local_app


def serve(app: FastAPI, *, host: str, port: int, browser: bool) -> None:
    configure_logging()
    if browser:
        timer = Timer(0.7, open_browser, args=(f"http://{host}:{port}/",))
        timer.daemon = True
        timer.start()
    uvicorn.run(app, host=host, port=port)


def launch_local_app() -> None:
    cli = cyclopts.App(help="Start the standalone queue generator.")

    @cli.default
    def run(
        *,
        config_dir: Path | None = None,
        host: str = "127.0.0.1",
        port: int = 2718,
        browser: bool = True,
    ) -> None:
        serve(local_app(config_dir), host=host, port=port, browser=browser)

    cli(sys.argv[1:])


if __name__ == "__main__":
    launch_local_app()
