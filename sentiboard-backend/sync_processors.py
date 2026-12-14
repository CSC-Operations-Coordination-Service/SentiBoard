"""Sync processor releases from the Config Tool, their source of truth (the legacy SentiBoard read
the same endpoint live on every page view).

GET <CONFIG_TOOL_URL>/rest/api/baseline/processors-releases (public, no login) returns the Graph
document whose `graph` JSON string holds `processors_releases`. Each release is validated through
the Pydantic schema and written with its Config Tool id; stored releases the Config Tool no longer
has are deleted. Sets up the indices first (see setup_indices.py). Writes nothing unless --apply is
given, and nothing at all if any release fails validation or the Config Tool returns none.

    python sync_processors.py            # dry run
    python sync_processors.py --apply    # write (run hourly)
"""

import json
import os
import sys
from collections import Counter
from urllib.request import urlopen

from maas_model.schema_adapter import schema_to_document
from opensearchpy.helpers import bulk, scan
from pydantic import ValidationError

from documents.processor import Processor as ProcessorDocument
from schemas.processor import Processor
from opensearch_config import new_client
from setup_indices import setup

CONFIG_TOOL_URL = os.environ.get("CONFIG_TOOL_URL", "https://configuration.copernicus.eu")
INDEX = ProcessorDocument.Index.name


def fetch(url=CONFIG_TOOL_URL):
    with urlopen(f"{url.rstrip('/')}/rest/api/baseline/processors-releases", timeout=60) as response:
        return json.loads(json.load(response)["graph"])["processors_releases"]  # graph: a JSON string


def map_release(release):
    data = dict(release)
    # 30 releases hold a string ("S1A" or "S1A, S1C") instead of a list
    if isinstance(data["satellite_units"], str):
        data["satellite_units"] = [s.strip() for s in data["satellite_units"].split(",") if s.strip()]
    # 3 releases hold the Config Tool's "undefined" for a missing version:
    # store them like the other versionless entries ("S1_L1L2:")
    data["target_ipfs"] = [t.replace(":undefined", ":") for t in data["target_ipfs"] or []]
    # one representation for "missing" (dates: ApiDate already maps "" to None)
    for f in ("mission", "processing_baseline", "release_notes"):
        if data.get(f) == "":
            data[f] = None
    return data


def run(releases, client, apply=False):
    # an empty answer would delete every release
    if not releases:
        raise SystemExit("The Config Tool returned no releases: nothing written")
    setup(client, apply)
    actions, errors, examples = [], Counter(), {}
    for release in releases:
        data = map_release(release)
        try:
            item = Processor.model_validate(data)
        except ValidationError as ex:
            for err in ex.errors():
                field = ".".join(str(p) for p in err["loc"] if not isinstance(p, int))
                errors[(field, err["type"])] += 1
                examples.setdefault((field, err["type"]), (data["id"], err["input"]))
            continue
        document = schema_to_document(item, ProcessorDocument, document_id=data["id"])
        actions.append({"_op_type": "index", "_index": INDEX, "_id": data["id"], "_source": document.to_dict()})

    stored = {hit["_id"] for hit in scan(client, index=INDEX, query={"_source": False})}
    ids = {a["_id"] for a in actions}
    gone = stored - {release["id"] for release in releases}
    actions += [{"_op_type": "delete", "_index": INDEX, "_id": i} for i in sorted(gone)]

    print(f"{INDEX}: {len(releases)} releases in the Config Tool: {len(ids - stored)} new, "
          f"{len(ids & stored)} to update, {len(gone)} to delete, {sum(errors.values())} errors")
    for (field, kind), n in errors.most_common():
        print(f"  {n:5}  {field}  [{kind}]  e.g. {examples[(field, kind)]!r:.120}")
    for i in sorted(gone):
        print(f"  delete {i}")

    if errors:
        print("Validation errors: nothing written.")
        return
    if not apply:
        print("Dry run: pass --apply to write.")
        return

    written, failed = bulk(client, actions, raise_on_error=False, request_timeout=120)
    print(f"Written {written}, failed {len(failed)}")
    for e in failed[:5]:
        print("  ", e)
    client.indices.refresh(index=INDEX)
    print(f"  {INDEX}: {client.count(index=INDEX)['count']} documents")


if __name__ == "__main__":
    run(fetch(), new_client(), apply="--apply" in sys.argv)
