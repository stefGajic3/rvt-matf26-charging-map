// The page doesn't know where the API is: it comes from the address, ?api=http://...
const API_URL = new URLSearchParams(location.search).get("api");
const SERBIA_CENTER = [44.0165, 21.0059];

const status = document.querySelector("#status");
const radiusSelect = document.querySelector("#radius");
const myLocationButton = document.querySelector("#my-location");
const nearbyHint = document.querySelector("#nearby-hint");
const nearbyList = document.querySelector("#nearby-list");

const DEFAULT_NEARBY_HINT = "Klikni na mapu ili izaberi svoju lokaciju za pretragu u krugu.";

// The map of Serbia, with OpenStreetMap tiles. Markers are grouped into clusters when close together.
const map = L.map("map").setView(SERBIA_CENTER, 7);
L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
  attribution: "&copy; OpenStreetMap contributors",
}).addTo(map);
const markers = L.markerClusterGroup().addTo(map);
const nearbyOverlay = L.layerGroup().addTo(map);

let selectedPoint = null;
let markerById = new Map();
let activeRequestId = 0;

const orNA = (value) => (value === undefined || value === null || value === "" ? "N/A" : value);

const formatDistance = (distanceKm) => `${Number(distanceKm).toFixed(1)} km`;

const popupFor = (charger) => {
  const popup = document.createElement("div");
  const townAndPostcode = [charger.townRaw ?? charger.town, charger.postcode].filter(Boolean).join(" ");
  const verified =
    charger.isRecentlyVerified === undefined ? undefined : charger.isRecentlyVerified ? "da" : "ne";
  const rows = [
    ["Naziv", orNA(charger.title)],
    ["Adresa", orNA(charger.addressLine1)],
    ["Grad", orNA(townAndPostcode)],
    ["Broj priključaka", orNA(charger.numberOfPoints)],
    ["Verifikovan", orNA(verified)],
    ["ID", orNA(charger.chargerId)],
  ];

  if (charger.distanceKm !== undefined && charger.distanceKm !== null) {
    rows.push(["Udaljenost", formatDistance(charger.distanceKm)]);
  }

  for (const [label, value] of rows) {
    const row = document.createElement("div");
    row.textContent = `${label}: ${value}`;
    popup.append(row);
  }

  return popup;
};

const renderMarkers = (chargers) => {
  markers.clearLayers();
  markerById = new Map();
  const points = [];

  for (const charger of chargers) {
    if (charger.latitude === undefined || charger.longitude === undefined) continue;
    const marker = L.marker([charger.latitude, charger.longitude]).bindPopup(popupFor(charger));
    marker.addTo(markers);
    markerById.set(String(charger.chargerId), marker);
    points.push([charger.latitude, charger.longitude]);
  }

  return points;
};

const clearNearby = () => {
  selectedPoint = null;
  nearbyOverlay.clearLayers();
  nearbyList.replaceChildren();
  nearbyHint.textContent = DEFAULT_NEARBY_HINT;
};

const showChargers = (data) => {
  clearNearby();
  const points = renderMarkers(data.chargers);
  if (points.length > 0) {
    map.fitBounds(points, { padding: [40, 40] });
  }
  status.textContent = `Prikazano ${data.count} punjača`;
};

const fetchJson = async (url) => {
  if (!API_URL) throw new Error("nedostaje ?api=<URL iz npm run url> u adresi stranice");
  const response = await fetch(url);
  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error || `HTTP ${response.status}`);
  }
  return data;
};

const loadChargers = async (town) => {
  const requestId = ++activeRequestId;
  status.textContent = "Učitavam...";
  const data = await fetchJson(`${API_URL}/chargers?${new URLSearchParams({ town })}`);
  if (requestId !== activeRequestId) return;
  showChargers(data);
};

const focusCharger = (chargerId, activeButton) => {
  const marker = markerById.get(String(chargerId));
  if (!marker) return;

  for (const button of nearbyList.querySelectorAll(".nearby-item.active")) {
    button.classList.remove("active");
  }
  activeButton.classList.add("active");

  markers.zoomToShowLayer(marker, () => {
    marker.openPopup();
  });
};

const renderNearbyList = (data) => {
  nearbyList.replaceChildren();

  if (data.count === 0) {
    nearbyHint.textContent = `Nema punjača u krugu od ${data.radius} km.`;
    return;
  }

  nearbyHint.textContent = `Pronađeno ${data.count} punjača u krugu od ${data.radius} km:`;

  for (const charger of data.chargers) {
    const li = document.createElement("li");
    const button = document.createElement("button");
    button.type = "button";
    button.className = "nearby-item";

    const top = document.createElement("div");
    top.className = "nearby-item-top";

    const title = document.createElement("span");
    title.className = "nearby-item-title";
    title.textContent = orNA(charger.title);

    const distance = document.createElement("span");
    distance.className = "nearby-item-distance";
    distance.textContent = formatDistance(charger.distanceKm);

    top.append(title, distance);

    const address = document.createElement("div");
    address.className = "nearby-item-address";
    const addressParts = [charger.addressLine1, charger.townRaw ?? charger.town].filter(Boolean);
    address.textContent = addressParts.length > 0 ? addressParts.join(", ") : "N/A";

    button.append(top, address);
    button.addEventListener("click", () => focusCharger(charger.chargerId, button));

    li.append(button);
    nearbyList.append(li);
  }
};

const drawNearbyOverlay = (lat, lng, radiusKm) => {
  nearbyOverlay.clearLayers();
  const circle = L.circle([lat, lng], {
    radius: radiusKm * 1000,
    color: "#1f6f50",
    fillColor: "#1f6f50",
    fillOpacity: 0.12,
    weight: 2,
    interactive: false,
  }).addTo(nearbyOverlay);

  L.circleMarker([lat, lng], {
    radius: 7,
    color: "#ffffff",
    weight: 2,
    fillColor: "#d9381e",
    fillOpacity: 1,
    interactive: false,
  }).addTo(nearbyOverlay);

  return circle;
};

const loadNearbyChargers = async (lat, lng) => {
  if (!API_URL) throw new Error("nedostaje ?api=<URL iz npm run url> u adresi stranice");

  const requestId = ++activeRequestId;
  const radius = Number(radiusSelect.value);
  selectedPoint = { lat, lng };

  const circle = drawNearbyOverlay(lat, lng, radius);
  map.fitBounds(circle.getBounds(), { padding: [20, 20] });
  status.textContent = "Tražim punjače u blizini...";
  nearbyHint.textContent = "Učitavam punjače u blizini...";

  const params = new URLSearchParams({
    lat: lat.toFixed(6),
    lng: lng.toFixed(6),
    radius: String(radius),
  });
  try {
    const data = await fetchJson(`${API_URL}/chargers/nearby?${params}`);
    if (requestId !== activeRequestId) return;

    renderMarkers(data.chargers);
    renderNearbyList(data);
    status.textContent = `Prikazano ${data.count} punjača (u krugu od ${data.radius} km)`;
  } catch (error) {
    if (requestId === activeRequestId) {
      nearbyHint.textContent = "Greška pri učitavanju punjača u blizini.";
    }
    throw error;
  }
};

const reportError = (error) => {
  status.textContent = `Greška: ${error.message}. Detalji su u konzoli browsera.`;
};

document.querySelector("#search").addEventListener("submit", (event) => {
  event.preventDefault();
  loadChargers(document.querySelector("#town").value).catch(reportError);
});

map.on("click", (event) => {
  loadNearbyChargers(event.latlng.lat, event.latlng.lng).catch(reportError);
});

radiusSelect.addEventListener("change", () => {
  if (!selectedPoint) return;
  loadNearbyChargers(selectedPoint.lat, selectedPoint.lng).catch(reportError);
});

const fetchApproxIpLocation = async () => {
  const response = await fetch("https://get.geojs.io/v1/ip/geo.json");
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const data = await response.json();
  const lat = Number(data.latitude);
  const lng = Number(data.longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    throw new Error("neispravne koordinate iz IP lokacije");
  }
  return { lat, lng };
};

myLocationButton.addEventListener("click", () => {
  if (!navigator.geolocation) {
    status.textContent = "Greška: ovaj browser ne podržava određivanje lokacije.";
    return;
  }

  myLocationButton.disabled = true;
  status.textContent = "Tražim vašu lokaciju...";

  navigator.geolocation.getCurrentPosition(
    (position) => {
      myLocationButton.disabled = false;
      loadNearbyChargers(position.coords.latitude, position.coords.longitude).catch(reportError);
    },
    async (error) => {
      if (error.code === 1) {
        myLocationButton.disabled = false;
        status.textContent = "Greška: pristup lokaciji je odbijen.";
        return;
      }

      // Desktop browsers on Linux often lack GPS/network geolocation (timeout / unavailable),
      // so fall back to approximate IP-based coordinates.
      status.textContent = "Browser nije našao lokaciju, određujem približnu lokaciju po IP adresi...";
      try {
        const { lat, lng } = await fetchApproxIpLocation();
        myLocationButton.disabled = false;
        await loadNearbyChargers(lat, lng);
      } catch {
        myLocationButton.disabled = false;
        const messages = {
          2: "lokacija trenutno nije dostupna",
          3: "isteklo je vreme za određivanje lokacije",
        };
        status.textContent = `Greška: ${messages[error.code] || error.message}.`;
      }
    },
    { enableHighAccuracy: false, timeout: 6000, maximumAge: 300000 },
  );
});

if (!API_URL) {
  status.textContent = "Dodaj ?api=<URL iz npm run url> na kraj adrese stranice.";
}
