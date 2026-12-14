"""sync_processors.py: the Config Tool's releases replace the stored ones. No OpenSearch, no network."""

import json
from unittest import mock

import pytest

import sync_processors


def release(id, **fields):
    return {
        "id": id, "mission": "S1", "satellite_units": "S1A, S1C", "target_ipfs": ["S1_L1L2:003.10"],
        "processing_baseline": "", "release_date": "15/09/2025", "validity_start_date": "01/10/2025",
        "validity_end_date": "", "release_notes": "notes", **fields,
    }


@pytest.fixture
def opensearch(monkeypatch):
    monkeypatch.setattr(sync_processors, "setup", lambda client, apply: None)
    monkeypatch.setattr(sync_processors, "scan", lambda client, **kw: [{"_id": "changed"}, {"_id": "removed"}])
    bulk = mock.Mock(return_value=(3, []))
    monkeypatch.setattr(sync_processors, "bulk", bulk)
    return bulk


def test_added_changed_and_removed_releases(opensearch):
    sync_processors.run([release("added"), release("changed", mission="S2")], mock.MagicMock(), apply=True)

    actions = {(a["_op_type"], a["_id"]): a for a in opensearch.call_args.args[1]}
    assert set(actions) == {("index", "added"), ("index", "changed"), ("delete", "removed")}
    assert actions[("index", "changed")]["_source"]["mission"] == "S2"
    assert actions[("index", "added")]["_source"]["satellite_units"] == ["S1A", "S1C"]


def test_dry_run_invalid_or_empty_answer_writes_nothing(opensearch):
    sync_processors.run([release("added")], mock.MagicMock())
    sync_processors.run([release("added"), release("bad", release_date="not a date")], mock.MagicMock(), apply=True)
    with pytest.raises(SystemExit):
        sync_processors.run([], mock.MagicMock(), apply=True)

    opensearch.assert_not_called()


def test_fetch_reads_the_graph_json_string():
    body = json.dumps({"id": "x", "graph": json.dumps({"processors_releases": [release("a")]})}).encode()
    with mock.patch.object(sync_processors, "urlopen", return_value=mock.MagicMock(
            __enter__=lambda self: mock.Mock(read=lambda: body))) as urlopen:
        assert [r["id"] for r in sync_processors.fetch("https://ct.example/")] == ["a"]
    assert urlopen.call_args.args[0] == "https://ct.example/rest/api/baseline/processors-releases"
