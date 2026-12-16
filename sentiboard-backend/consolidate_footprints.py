"""Erase superseded acquisition plans from senti-footprint, as CDS's CONSOLIDATE_MP_FILE engine
does with its MP files.

ESA reissues a satellite's plan file, and the date in the file name is the authority: a newer file
replaces what the older ones planned over the span it covers (its first to its last datatake). A
datatake an older file still holds there was renumbered or dropped by ESA. One that the newer file
repeats is rewritten by the collector with the newer reportName (same id: satellite + datatake id,
`force_update` in the collector configuration), so it stays. Per file:

    delete reportName = <older file> and observation_time_start within a span of any newer file

Unlike CDS (from the next file's first datatake on, with no end), the span ends: a short plan
(e.g. 6 days) must not erase what an older, longer one planned after it.

Only reportNames that are plan file names (<satellite>_..., e.g. s1c_mp_user_...) take part:
documents collected before maas-collector stored the file name hold the page URL and are left
alone. Dry run unless --apply. Safe to re-run: run it after each collect.

    python consolidate_footprints.py            # dry run: counts
    python consolidate_footprints.py --apply    # delete
"""

import sys

from opensearch_config import new_client

INDEX = "senti-footprint"


def plan_files(response):
    """{satellite: [(reportName, first and last observation start), ...], oldest file first}"""
    return {
        sat["key"]: sorted(
            (f["key"], f["start"]["value_as_string"], f["end"]["value_as_string"])
            for f in sat["file"]["buckets"]
            if f["key"].startswith(sat["key"].lower() + "_")
        )
        for sat in response["aggregations"]["sat"]["buckets"]
    }


def _merge(spans):
    merged = []
    for start, end in sorted(spans):
        if merged and start <= merged[-1][1]:
            merged[-1][1] = max(merged[-1][1], end)
        else:
            merged.append([start, end])
    return merged


def superseded(files):
    """(older reportName, [[start, end], ...]): the spans the newer files cover"""
    for names in files.values():
        covered = []
        for name, start, end in reversed(names):
            if covered:
                yield name, covered
            covered = _merge(covered + [[start, end]])


def run(client, apply=False):
    # ponytail: one terms bucket per plan file, 10000 per satellite (~1 file a day); page with
    # a composite aggregation if a satellite ever has more
    response = client.search(index=INDEX, body={"size": 0, "aggs": {"sat": {
        "terms": {"field": "satellite_unit", "size": 100},
        "aggs": {"file": {
            "terms": {"field": "reportName", "size": 10000},
            "aggs": {
                "start": {"min": {"field": "observation_time_start"}},
                "end": {"max": {"field": "observation_time_start"}},
            },
        }},
    }}})

    total = 0
    for name, covered in superseded(plan_files(response)):
        query = {"bool": {"filter": [
            {"term": {"reportName": name}},
            {"bool": {"minimum_should_match": 1, "should": [
                {"range": {"observation_time_start": {"gte": start, "lte": end}}} for start, end in covered
            ]}},
        ]}}
        count = client.count(index=INDEX, body={"query": query})["count"]
        if not count:
            continue
        total += count
        print(f"  {name}: {count} superseded")
        if apply:
            client.delete_by_query(index=INDEX, body={"query": query}, conflicts="proceed")

    print(f"{INDEX}: {total} superseded plans" + ("" if apply else ". Dry run: pass --apply to delete them."))
    if apply:
        client.indices.refresh(index=INDEX)
        print(f"  {INDEX}: {client.count(index=INDEX)['count']} documents")


if __name__ == "__main__":
    run(new_client(), apply="--apply" in sys.argv)
