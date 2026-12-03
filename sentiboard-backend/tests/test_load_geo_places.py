"""load_geo_places.py: Natural Earth features to senti-geo-place documents. No OpenSearch."""

from unittest import mock

import pytest

import load_geo_places

SQUARE = {"type": "Polygon", "coordinates": [[[6, 47], [15, 47], [15, 55], [6, 55], [6, 47]]]}

COUNTRIES = {"features": [
    {"geometry": SQUARE, "properties": {
        "ADM0_A3": "DEU", "NAME": "Germany", "ADMIN": "Germany", "NAME_LONG": "Germany",
        "FORMAL_EN": "Federal Republic of Germany", "NAME_EN": "Germany", "NAME_DE": "Deutschland",
        "NAME_FR": "Allemagne", "NAME_ES": "Alemania", "NAME_IT": "Germania",
        "ISO_A2_EH": "DE", "ISO_A3_EH": "DEU",
    }},
    {"geometry": SQUARE, "properties": {
        "ADM0_A3": "KOS", "NAME": "Kosovo", "ADMIN": "Kosovo", "NAME_LONG": "Kosovo",
        "FORMAL_EN": "Republic of Kosovo", "NAME_EN": "Kosovo", "NAME_DE": "Kosovo",
        "NAME_FR": "Kosovo", "NAME_ES": "Kosovo", "NAME_IT": "Kosovo",
        "ISO_A2_EH": "-99", "ISO_A3_EH": "-99",
    }},
]}

CITIES = {"features": [
    {"geometry": {"type": "Point", "coordinates": [13.4, 52.52]}, "properties": {
        "ne_id": 1159151529, "name": "Berlin", "nameascii": "Berlin", "namealt": "",
        "iso_a2": "DE", "adm0_a3": "DEU", "adm1name": "Berlin", "pop_max": 3406000, "adm0cap": 1,
    }},
]}


def test_countries():
    places = dict(load_geo_places.countries(COUNTRIES))

    germany = places["DEU"]
    assert germany["type"] == "country" and germany["name"] == "Germany"
    assert germany["aliases"] == [
        "Alemania", "Allemagne", "Deutschland", "Federal Republic of Germany", "Germania",
    ]
    assert (germany["iso2"], germany["iso3"], germany["geometry"]) == ("DE", "DEU", SQUARE)
    # Natural Earth's "-99": no code
    assert (places["KOS"]["iso2"], places["KOS"]["iso3"]) == (None, None)


def test_cities():
    [(place_id, berlin)] = load_geo_places.cities(CITIES)

    assert place_id == "city-1159151529"
    assert berlin == {
        "type": "city", "name": "Berlin", "aliases": [], "iso2": "DE", "iso3": "DEU",
        "region": "Berlin", "population": 3406000, "capital": True,
        "geometry": {"type": "Point", "coordinates": [13.4, 52.52]},
    }


def test_dry_run_writes_nothing_and_duplicates_stop_the_load(monkeypatch):
    monkeypatch.setattr(load_geo_places, "setup", lambda client, apply: None)
    bulk = mock.Mock()
    monkeypatch.setattr(load_geo_places, "bulk", bulk)
    places = [*load_geo_places.countries(COUNTRIES), *load_geo_places.cities(CITIES)]

    load_geo_places.run(places, mock.Mock())
    with pytest.raises(SystemExit):
        load_geo_places.run(places + places[:1], mock.Mock(), apply=True)

    bulk.assert_not_called()
