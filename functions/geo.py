import math

EARTH_RADIUS_KM = 6371

def distance_km(latitude1, longitude1, latitude2, longitude2):
    lat1, lng1, lat2, lng2 = (math.radians(float(value)) for value in (latitude1, longitude1, latitude2, longitude2))
    a = math.sin((lat2 - lat1) / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin((lng2 - lng1) / 2) ** 2
    return 2 * EARTH_RADIUS_KM * math.asin(math.sqrt(a))
    