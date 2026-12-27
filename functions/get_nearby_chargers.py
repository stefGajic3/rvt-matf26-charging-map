import math

from functions.db import table
from functions.geo import distance_km
from functions.responses import json_response

ALLOWED_RADII_KM = (10, 20, 30, 50)
DEFAULT_RADIUS_KM = 20


def _parse_coordinate(params, name, min_value, max_value):
    raw = params.get(name)
    if raw is None or raw == "":
        raise ValueError(f"Missing required query parameter '{name}'")
    try:
        value = float(raw)
    except ValueError:
        raise ValueError(f"Query parameter '{name}' must be a valid number")
    if not math.isfinite(value) or value < min_value or value > max_value:
        raise ValueError(f"Query parameter '{name}' must be between {min_value} and {max_value}")
    return value


def _parse_radius(params):
    raw = params.get("radius")
    if raw is None or raw == "":
        return DEFAULT_RADIUS_KM
    try:
        radius = int(raw)
    except ValueError:
        raise ValueError(f"Query parameter 'radius' must be one of {list(ALLOWED_RADII_KM)}")
    if radius not in ALLOWED_RADII_KM:
        raise ValueError(f"Query parameter 'radius' must be one of {list(ALLOWED_RADII_KM)}")
    return radius


def scan_all_chargers():
    """Reads every charger from DynamoDB, following pagination if the table exceeds 1 MB."""
    items = []
    response = table.scan()
    items.extend(response.get("Items", []))
    while "LastEvaluatedKey" in response:
        response = table.scan(ExclusiveStartKey=response["LastEvaluatedKey"])
        items.extend(response.get("Items", []))
    return items


def handler(event, context):
    params = event.get("queryStringParameters") or {}
    try:
        lat = _parse_coordinate(params, "lat", -90, 90)
        lng = _parse_coordinate(params, "lng", -180, 180)
        radius = _parse_radius(params)
    except ValueError as error:
        return json_response(400, {"error": str(error)})

    items = scan_all_chargers()
    matches = []
    for item in items:
        item_lat = item.get("latitude")
        item_lng = item.get("longitude")
        if item_lat is None or item_lng is None:
            continue
        dist = distance_km(lat, lng, item_lat, item_lng)
        if dist <= radius:
            matches.append((dist, {**item, "distanceKm": round(dist, 2)}))

    matches.sort(key=lambda pair: pair[0])
    nearby = [charger for _, charger in matches]

    print(f"Nearby ({lat:.5f}, {lng:.5f}) radius={radius}km Count: {len(nearby)} Scanned: {len(items)}")
    return json_response(
        200,
        {
            "lat": lat,
            "lng": lng,
            "radius": radius,
            "count": len(nearby),
            "chargers": nearby,
        },
    )
