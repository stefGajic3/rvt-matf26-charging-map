import json
import os
import urllib.parse
import urllib.request
from decimal import Decimal

from functions.db import table
from functions.towns import town_from_address

OCM_URL = "https://api.openchargemap.io/v3/poi"

MAX_RESULTS = 10000


def fetch_chargers():
    """Downloads every charger in Serbia from Open Charge Map, as a list of dicts."""
    params = {
        "key": os.environ["OCM_API_KEY"],
        "countrycode": "RS",
        "maxresults": MAX_RESULTS,
        "compact": "true",
        "verbose": "false",
    }
    url = f"{OCM_URL}?{urllib.parse.urlencode(params)}"
    request = urllib.request.Request(url, headers={"User-Agent": "ev-chargers-serbia/1.0"})
    with urllib.request.urlopen(request, timeout=30) as response:
        return json.load(response)


def to_decimal(value):
    """boto3 refuses Python floats: 45.236 -> Decimal('45.236'). None stays None."""
    return None if value is None else Decimal(str(value))


def to_item(charger):
    """One OCM charger (see docs/ocm-primer.json) -> one item for our DynamoDB table."""
    address = charger.get("AddressInfo") or {}
    item = {
        "chargerId": str(charger["ID"]),
        "town": town_from_address(address),
        "townRaw": address.get("Town"),
        "title": address.get("Title"),
        "addressLine1": address.get("AddressLine1"),
        "postcode": address.get("Postcode"),
        "latitude": to_decimal(address.get("Latitude")),
        "longitude": to_decimal(address.get("Longitude")),
        "numberOfPoints": charger.get("NumberOfPoints"),
        "isRecentlyVerified": bool(charger.get("IsRecentlyVerified")),
    }
    
    return {key: value for key, value in item.items() if value is not None and value != ""}


def handler(event, context):
    chargers = fetch_chargers()
    items = [to_item(charger) for charger in chargers]

    with table.batch_writer(overwrite_by_pkeys=["chargerId"]) as batch:
        for item in items:
            batch.put_item(Item=item)

    without_town = sum(1 for item in items if "town" not in item)
    result = {"written": len(items), "withoutTown": without_town}
    print(f"Synced chargers from Open Charge Map: {result}")
    return result
