"""Browser coverage for the three public GUI entry points."""

import json
import re
from pathlib import Path

import pytest
from playwright.sync_api import Page, expect

FIXTURES = Path(__file__).with_name("fixtures")


def test_edit_samples_and_download_a_local_queue(page: Page, local_url: str):
    page.goto(local_url)
    page.get_by_label("Bundled sample tables").select_option("vial_5x5")
    page.get_by_label("Technology").select_option("Proteomics")
    page.get_by_label("Sampler").select_option("Vanquish")
    page.get_by_label("Instrument").select_option("ASTRAL_1")
    expect(page.get_by_label("Plate layout", exact=True)).to_have_value("Vanquish_54")
    expect(page.get_by_label("QC layout", exact=True)).to_have_value("standard")
    page.get_by_role("button", name="Edit samples").click()
    sample = page.get_by_role("checkbox", name=re.compile(r"^Include (?!all samples)")).first
    sample.uncheck()
    page.get_by_role("button", name="Sample editor").click()
    order = page.get_by_role("spinbutton", name=re.compile("^Order for")).nth(1)
    reordered = order.get_attribute("aria-label").removeprefix("Order for ")
    order.fill("0")
    order.blur()
    page.get_by_label("Append sample name suffix").select_option("enriched")
    page.get_by_role("button", name="Queue preview").click()

    with page.expect_download() as output:
        page.get_by_role("link", name="Download queue file").click()
    assert output.value.suggested_filename.endswith("_ASTRAL_1_40000.csv")
    assert "_enriched" in output.value.path().read_text()

    page.get_by_role("button", name="Parameters", exact=True).click()
    with page.expect_download() as output:
        page.get_by_role("link", name="Download Parameters JSON").click()
    params = json.loads(output.value.path().read_text())
    samples = params["queue"]["samples"]
    assert len(samples) == 24
    assert samples[0]["sample_name"] == f"{reordered}_enriched"
    assert all(row["sample_name"].endswith("_enriched") for row in samples)


def test_replay_renders_both_plots_and_keeps_saved_parameters(page: Page, local_url: str):
    page.goto(local_url)
    page.get_by_label("Bundled saved runs").select_option("repro_proteomics_12")
    expect(page.get_by_role("heading", name="Reproducing a saved run")).to_be_visible()
    page.get_by_role("button", name="Visualizations").click()
    expect(page.locator(".chart .js-plotly-plot, .chart.js-plotly-plot")).to_be_visible(timeout=15000)
    page.get_by_label("View", exact=True).select_option("Acquisition timeline")
    page.get_by_label("Color by").select_option("QC cadence")
    expect(page.get_by_text("Group ↔ queue position", exact=False)).to_be_visible()
    page.get_by_role("button", name="Parameters", exact=True).click()
    expect(page.get_by_text('"seed": 1883415883', exact=False)).to_be_visible()


@pytest.mark.bfabric
def test_portal_generates_uploads_and_downloads_the_golden_queue(page: Page, portal_url: str):
    page.goto(portal_url)
    page.get_by_label("Technology").select_option("Proteomics")
    page.get_by_label("Select order 37180", exact=True).check()
    page.get_by_label("Sampler").select_option("Vanquish")
    page.get_by_label("Instrument").select_option("ASTRAL_1")
    page.get_by_label("Date", exact=True).fill("2026-05-20")
    page.get_by_label("Queue name").fill("goldenref")

    expect(page.get_by_role("button", name="Download queue file")).to_be_disabled()
    page.get_by_role("button", name="Upload to B-Fabric").click()
    expect(page.get_by_text("Would create workunit in container 37180", exact=False)).to_be_visible()
    with page.expect_download() as output:
        page.get_by_role("link", name="Download queue file").click()
    assert output.value.path().read_bytes() == (FIXTURES / "expected" / "proteomics_astral1_37180.csv").read_bytes()


def test_editor_preview_preserves_tab_edits_and_validates_toml(page: Page, preview_url: str):
    page.goto(preview_url)
    page.get_by_role("button", name="Queue Patterns").click()
    field = page.get_by_label("Queue patterns TOML")
    original = field.input_value()
    field.fill("[invalid toml")
    page.get_by_role("button", name="Samples", exact=True).click()
    expect(page.get_by_role("button", name="Add row")).to_be_visible()
    page.get_by_role("button", name="Queue Patterns").click()
    expect(field).to_have_value("[invalid toml")
    page.get_by_role("button", name="Validate", exact=True).click()
    expect(page.get_by_role("alert")).to_contain_text("Expected")
    expect(page.get_by_role("button", name="Save all")).to_have_count(0)
    page.once("dialog", lambda dialog: dialog.accept())
    page.get_by_role("button", name="Reload original").click()
    expect(field).to_have_value(original)
    page.get_by_role("button", name="Validate", exact=True).click()
    expect(page.get_by_text("Configuration is valid.", exact=True)).to_be_visible()


def test_late_generation_response_does_not_replace_the_current_draft(page: Page, local_url: str):
    page.goto(local_url)
    page.get_by_label("Bundled sample tables").select_option("vial_5x5")
    expect(page.get_by_role("link", name="Download queue file")).to_be_visible()

    pending = []

    def hold_old_run(route):
        body = route.request.post_data_json
        if body["queue_name"] == "older":
            pending.append((route, route.fetch()))
        else:
            route.continue_()

    page.route("**/api/queue/runs", hold_old_run)
    field = page.get_by_label("Queue name", exact=True)
    with page.expect_request(lambda request: request.url.endswith("/api/queue/runs")):
        field.fill("older")
    field.fill("newer")
    page.get_by_role("button", name="Parameters", exact=True).click()
    expect(page.locator(".view pre")).to_contain_text('"queue_name": "newer"')
    route, response = pending.pop()
    route.fulfill(response=response)
    expect(page.locator(".view pre")).to_contain_text('"queue_name": "newer"')
