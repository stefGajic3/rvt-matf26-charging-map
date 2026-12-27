import re
import unicodedata

from functions.geo import distance_km

CYRILLIC_TO_LATIN = {
    "а": "a", "б": "b", "в": "v", "г": "g", "д": "d", "ђ": "dj", "е": "e", "ж": "z",
    "з": "z", "и": "i", "ј": "j", "к": "k", "л": "l", "љ": "lj", "м": "m", "н": "n",
    "њ": "nj", "о": "o", "п": "p", "р": "r", "с": "s", "т": "t", "ћ": "c", "у": "u",
    "ф": "f", "х": "h", "ц": "c", "ч": "c", "џ": "dz", "ш": "s", "đ": "dj",
}

# Words OCM adds around a town name: "Novi Sad Municipality", "Градска општина Гроцка".
NOISE_WORDS = ("urban municipality", "municipality", "gradska opstina")

TOWN_ALIASES = {"belgrade": "beograd", "belgrad": "beograd", "nish": "nis"}

# Serbian postal codes 11000-11999 belong to the City of Belgrade.
BELGRADE_POSTCODE_PREFIX = "11"

# Max distance (km) when falling back to the nearest city if Town and Postcode are missing.
FALLBACK_MAX_DISTANCE_KM = 30

# Known cities/towns in Serbia: (normalized_name, latitude, longitude, radius_km).
CITIES = (
    ("beograd", 44.8125, 20.4612, 20),
    ("novi sad", 45.2671, 19.8335, 12),
    ("nis", 43.3209, 21.8958, 12),
    ("kragujevac", 44.0128, 20.9114, 10),
    ("subotica", 46.1005, 19.6651, 10),
    ("zrenjanin", 45.3816, 20.3829, 9),
    ("pancevo", 44.8708, 20.6403, 8),
    ("cacak", 43.8914, 20.3497, 8),
    ("krusevac", 43.5800, 21.3339, 8),
    ("kraljevo", 43.7259, 20.6896, 8),
    ("novi pazar", 43.1367, 20.5122, 8),
    ("smederevo", 44.6628, 20.9276, 8),
    ("leskovac", 42.9981, 21.9461, 8),
    ("uzice", 43.8556, 19.8425, 8),
    ("valjevo", 44.2751, 19.8982, 8),
    ("vranje", 42.5514, 21.9003, 8),
    ("sabac", 44.7489, 19.6908, 8),
    ("sombor", 45.7742, 19.1122, 8),
    ("pozarevac", 44.6213, 21.1878, 8),
    ("pirot", 43.1531, 22.5861, 7),
    ("zajecar", 43.9036, 22.2738, 7),
    ("kikinda", 45.8297, 20.4653, 7),
    ("sremska mitrovica", 44.9764, 19.6122, 7),
    ("jagodina", 43.9771, 21.2612, 7),
    ("vrsac", 45.1167, 21.3036, 7),
    ("bor", 44.0749, 22.0959, 7),
    ("prokuplje", 43.2342, 21.5881, 7),
    ("loznica", 44.5333, 19.2258, 7),
    ("backa palanka", 45.2508, 19.3919, 6),
    ("indjija", 45.0482, 20.0816, 6),
    ("stara pazova", 44.9850, 20.1608, 6),
    ("ruma", 45.0081, 19.8222, 6),
    ("vrbas", 45.5714, 19.6408, 6),
    ("becej", 45.6163, 20.0333, 6),
    ("senta", 45.9275, 20.0772, 6),
    ("kula", 45.6106, 19.5289, 6),
    ("apatin", 45.6711, 18.9847, 6),
    ("backa topola", 45.8152, 19.6318, 6),
    ("sid", 45.1283, 19.2264, 6),
    ("arandjelovac", 44.3069, 20.5586, 6),
    ("gornji milanovac", 44.0260, 20.4615, 6),
    ("paracin", 43.8608, 21.4078, 6),
    ("cuprija", 43.9275, 21.3700, 5),
    ("velika plana", 44.3347, 21.0769, 6),
    ("smederevska palanka", 44.3655, 20.9589, 6),
    ("obrenovac", 44.6549, 20.2002, 6),
    ("lazarevac", 44.3831, 20.2556, 6),
    ("mladenovac", 44.4364, 20.6939, 6),
    ("vrnjacka banja", 43.6231, 20.8964, 6),
    ("zlatibor", 43.7294, 19.7003, 7),
    ("kopaonik", 43.2856, 20.8086, 7),
    ("sokobanja", 43.6439, 21.8739, 6),
    ("knjazevac", 43.5664, 22.2570, 6),
    ("negotin", 44.2264, 22.5308, 6),
    ("kladovo", 44.6064, 22.6136, 6),
    ("prijepolje", 43.3886, 19.6500, 6),
    ("pozega", 43.8458, 20.0369, 6),
    ("aleksinac", 43.5383, 21.7047, 6),
    ("dimitrovgrad", 43.0167, 22.7833, 6),
)


def normalize_town(text):
    """'  Београд ', 'Belgrade', 'BEOGRAD' -> 'beograd'. Used both when writing and when searching."""
    text = (text or "").strip().lower()
    text = "".join(CYRILLIC_TO_LATIN.get(char, char) for char in text)
    text = "".join(char for char in unicodedata.normalize("NFKD", text) if not unicodedata.combining(char))
    for word in NOISE_WORDS:
        # Whole words only, so a town that merely contains the text stays intact.
        text = re.sub(rf"\b{re.escape(word)}\b", " ", text)
    text = " ".join(text.split())
    return TOWN_ALIASES.get(text, text)


def _coordinates(address):
    latitude = address.get("Latitude")
    longitude = address.get("Longitude")
    if latitude is None or longitude is None:
        return None
    try:
        return float(latitude), float(longitude)
    except (TypeError, ValueError):
        return None


def city_from_coordinates(latitude, longitude, max_distance_km=None):
    """
    Finds the closest city in CITIES for (latitude, longitude).
    When max_distance_km is None, only considers cities whose own radius contains the point.
    When max_distance_km is set, considers all cities within max_distance_km.
    """
    best_name = None
    best_distance = None
    for name, city_lat, city_lng, radius_km in CITIES:
        distance = distance_km(latitude, longitude, city_lat, city_lng)
        limit = radius_km if max_distance_km is None else max_distance_km
        if distance <= limit and (best_distance is None or distance < best_distance):
            best_name = name
            best_distance = distance
    return best_name


def town_from_address(address):
    """Determines the normalized town for a charger using coordinates, OCM Town text, and postcode."""
    coords = _coordinates(address)

    # 1. Coordinates inside a known city's radius (closest if radii overlap).
    if coords is not None:
        city = city_from_coordinates(*coords)
        if city:
            return city

    # 2. Normalized OCM Town text.
    town = normalize_town(address.get("Town"))
    if town:
        return town

    # 3. Belgrade postal code fallback (11xxx).
    if str(address.get("Postcode") or "").strip().startswith(BELGRADE_POSTCODE_PREFIX):
        return "beograd"

    # 4. Nearest known city within FALLBACK_MAX_DISTANCE_KM (30 km).
    if coords is not None:
        city = city_from_coordinates(*coords, max_distance_km=FALLBACK_MAX_DISTANCE_KM)
        if city:
            return city

    return ""
