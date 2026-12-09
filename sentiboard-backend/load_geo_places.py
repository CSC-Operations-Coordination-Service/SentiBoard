"""Load countries and cities into senti-geo-place, for searches by place (e.g. the acquisition
plans over Germany: a geo_shape query on senti-footprint with the indexed shape of DEU).

Source: Natural Earth (public domain), release v5.1.2, GeoJSON:

    https://raw.githubusercontent.com/nvkelso/natural-earth-vector/v5.1.2/geojson/ne_50m_admin_0_countries.geojson
    https://raw.githubusercontent.com/nvkelso/natural-earth-vector/v5.1.2/geojson/ne_10m_populated_places_simple.geojson

Sets up the indices first (see setup_indices.py). Writes nothing unless --apply is given. Safe to
re-run: documents are replaced by id.

    python load_geo_places.py <countries.geojson> <places.geojson>            # dry run
    python load_geo_places.py <countries.geojson> <places.geojson> --apply    # write
"""

import json
import sys

from opensearchpy.helpers import bulk

from opensearch_config import new_client
from setup_indices import setup

INDEX = "senti-geo-place"


def _code(value):
    # Natural Earth writes "-99" for a missing code
    return None if value in (None, "", "-99") else value


def _aliases(name, *names):
    return sorted({n for n in names if n and n != name})


def countries(collection):
    for feature in collection["features"]:
        p = feature["properties"]
        yield p["ADM0_A3"], {
            "type": "country",
            "name": p["NAME"],
            "aliases": _aliases(
                p["NAME"], p["ADMIN"], p["NAME_LONG"], p["FORMAL_EN"], p["NAME_EN"],
                p["NAME_DE"], p["NAME_FR"], p["NAME_ES"], p["NAME_IT"],
            ),
            "iso2": _code(p["ISO_A2_EH"]),
            "iso3": _code(p["ISO_A3_EH"]),
            "geometry": feature["geometry"],
        }


def cities(collection):
    for feature in collection["features"]:
        p = feature["properties"]
        yield f"city-{p['ne_id']}", {
            "type": "city",
            "name": p["name"],
            "aliases": _aliases(p["name"], p["nameascii"], *(p["namealt"] or "").split("|")),
            "iso2": _code(p["iso_a2"]),
            "iso3": _code(p["adm0_a3"]),
            "region": p["adm1name"] or None,
            "population": p["pop_max"],
            "capital": p["adm0cap"] == 1,
            "geometry": feature["geometry"],
        }


def run(places, client, apply=False):
    setup(client, apply)
    ids = [place_id for place_id, _ in places]
    if len(set(ids)) != len(ids):
        raise SystemExit("duplicate place ids: nothing written")

    kinds = [doc["type"] for _, doc in places]
    print(f"{INDEX}: {kinds.count('country')} countries, {kinds.count('city')} cities")
    if not apply:
        print("Dry run: pass --apply to write them.")
        return

    actions = ({"_index": INDEX, "_id": place_id, "_source": doc} for place_id, doc in places)
    written, errors = bulk(client, actions, raise_on_error=False, request_timeout=120)
    print(f"Written {written}, failed {len(errors)}")
    for error in errors[:5]:
        print("  ", str(error)[:300])
    client.indices.refresh(index=INDEX)
    print(f"  {INDEX}: {client.count(index=INDEX)['count']} documents")


def read(path):
    with open(path, encoding="utf-8") as f:
        return json.load(f)


if __name__ == "__main__":
    places = [*countries(read(sys.argv[1])), *cities(read(sys.argv[2]))]
    run(places, new_client(), apply="--apply" in sys.argv)
