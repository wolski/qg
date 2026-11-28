"""ASGI entry point for the employee config editor in GitLab review mode."""

from qg.logging_setup import configure_logging
from qg.web.editor import editor_app

configure_logging()
app = editor_app(mode="review")
