# qg browser tests

```bash
uv sync --locked
make web
uv run playwright install chromium
uv run pytest tests/gui
```

The tests launch the packaged browser app against local FastAPI servers. The portal uses the synthetic B-Fabric fixtures and compares the downloaded file against the existing Proteomics reference. The HTTP suites in `tests/test_web.py` and `tests/test_web_portal.py` also exercise Python output equivalence, permissions, replay and editor actions. The Gherkin files document the expectations carried over from the previous GUI.
