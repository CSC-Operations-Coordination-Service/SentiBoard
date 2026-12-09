"""consolidate_footprints.py: a newer plan file supersedes the older ones. No OpenSearch."""

from unittest import mock

import consolidate_footprints

S1C_1 = "s1c_mp_user_20261101t100000_20261120t100000"
S1C_2 = "s1c_mp_user_20261105t100000_20261125t100000"
S1C_3 = "s1c_mp_user_20261110t100000_20261130t100000"
S2A_1 = "s2a_mp_acq__kml_20261101t120000_20261120t150000"


def bucket(name, start, end):
    return {"key": name, "start": {"value_as_string": start}, "end": {"value_as_string": end}}


RESPONSE = {"aggregations": {"sat": {"buckets": [
    {"key": "S1C", "file": {"buckets": [
        bucket(S1C_3, "2026-11-10T10:00:00.000Z", "2026-11-30T10:00:00.000Z"),
        bucket("https://sentinels.copernicus.eu/copernicus/sentinel-1/acquisition-plans",
               "2026-11-01T00:00:00.000Z", "2026-11-30T00:00:00.000Z"),
        bucket(S1C_1, "2026-11-01T10:00:00.000Z", "2026-11-20T10:00:00.000Z"),
        bucket(S1C_2, "2026-11-05T10:00:00.000Z", "2026-11-07T10:00:00.000Z"),  # a short plan
    ]}},
    {"key": "S2A", "file": {"buckets": [
        bucket(S2A_1, "2026-11-01T12:00:00.000Z", "2026-11-20T12:00:00.000Z"),
    ]}},
]}}}


def test_an_older_file_loses_what_the_newer_ones_cover_only():
    files = consolidate_footprints.plan_files(RESPONSE)

    # the page URL (documents collected before the file name was stored) takes no part
    assert [f[0] for f in files["S1C"]] == [S1C_1, S1C_2, S1C_3]
    assert sorted(consolidate_footprints.superseded(files)) == [
        # S1C_1 keeps 7-10 Nov: the short S1C_2 ends before S1C_3 starts
        (S1C_1, [["2026-11-05T10:00:00.000Z", "2026-11-07T10:00:00.000Z"],
                 ["2026-11-10T10:00:00.000Z", "2026-11-30T10:00:00.000Z"]]),
        (S1C_2, [["2026-11-10T10:00:00.000Z", "2026-11-30T10:00:00.000Z"]]),
    ]  # the newest file of each satellite, and S2A's only one, lose nothing


def test_dry_run_counts_and_apply_deletes():
    client = mock.MagicMock()
    client.search.return_value = RESPONSE
    client.count.return_value = {"count": 2}

    consolidate_footprints.run(client)
    client.delete_by_query.assert_not_called()

    consolidate_footprints.run(client, apply=True)
    queries = [c.kwargs["body"]["query"]["bool"]["filter"] for c in client.delete_by_query.call_args_list]
    assert queries[0] == [
        {"term": {"reportName": S1C_2}},
        {"bool": {"minimum_should_match": 1, "should": [{"range": {"observation_time_start": {
            "gte": "2026-11-10T10:00:00.000Z", "lte": "2026-11-30T10:00:00.000Z"}}}]}},
    ]
    assert len(queries) == 2
