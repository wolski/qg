"""ASGI entry point for the authenticated B-Fabric queue app."""

from qg.logging_setup import configure_logging
from qg.web.portal import portal_app

configure_logging()
app = portal_app()
