// The page doesn't know where the API is: it comes from the address, ?api=http://...
const API_URL = new URLSearchParams(location.search).get("api");
const SERBIA_CENTER = [44.0165, 21.0059];

const status = document.querySelector("#status");

// The map of Serbia, with OpenStreetMap tiles. Markers are grouped into clusters when close together.
const map = L.map("map").setView(SERBIA_CENTER, 7);
L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
  attribution: "&copy; OpenStreetMap contributors",
}).addTo(map);
const markers = L.markerClusterGroup().addTo(map);

// TODO: the popup for one charger: naziv, adresa, grad i poštanski broj, broj priključaka, verifikovan, ID.
//       Write "N/A" when a value is missing. Use textContent, not innerHTML: the text comes from OCM.
const orNA = (value) => (value === undefined || value === null || value === "" ? "N/A" : value);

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

  for (const [label, value] of rows) {
    const row = document.createElement("div");
    row.textContent = `${label}: ${value}`;
    popup.append(row);
  }

  return popup;
};

// TODO: one marker per charger, L.marker([latitude, longitude]).bindPopup(...).addTo(markers),
//       zoom the map to them (map.fitBounds) and write "Prikazano N punjača" into status.
const showChargers = (data) => {
  markers.clearLayers();
  for (const charger of data.chargers) {
    if (charger.latitude === undefined || charger.longitude === undefined) continue;
    L.marker([charger.latitude, charger.longitude]).bindPopup(popupFor(charger)).addTo(markers)
  }

  if (data.count > 0){
    const points = data.chargers
      .filter((charger) => charger.latitude !== undefined && charger.longitude !== undefined)
      .map((charger) => [charger.latitude, charger.longitude]);
    if (points.length > 0) map.fitBounds(points, { padding: [40, 40] });
  }

  status.textContent = `Prikazano ${data.count} punjača`;

};

const loadChargers = async (town) => {
  if (!API_URL) throw new Error("nedostaje ?api=<URL iz npm run url> u adresi stranice");
  status.textContent = "Učitavam...";
  const response = await fetch(`${API_URL}/chargers?${(new URLSearchParams({town}))}`)
  const data = await response.json()
  if(!response.ok){
    throw new Error(data.error);
  }
  showChargers(data);
};

document.querySelector("#search").addEventListener("submit", (event) => {
  event.preventDefault();
  loadChargers(document.querySelector("#town").value).catch((error) => {
    status.textContent = `Greška: ${error.message}. Detalji su u konzoli browsera.`;
  });
});

if (!API_URL) {
  status.textContent = "Dodaj ?api=<URL iz npm run url> na kraj adrese stranice.";
}
