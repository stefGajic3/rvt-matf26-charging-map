# Projekat: EV punjači u Srbiji

Web aplikacija koja na interaktivnoj mapi prikazuje punjače za električna vozila u Srbiji.
Podaci se preuzimaju sa javnog servisa [Open Charge Map](https://openchargemap.org) (OCM) i čuvaju u
DynamoDB tabeli, a aplikacija se pokreće lokalno na AWS emulatoru
**[MiniStack](https://github.com/ministackorg/ministack)** (pravi AWS nalog nije potreban).

Opis zadatka nalazi se u dokumentu [projekat.pdf](projekat.pdf).

## Kako aplikacija radi

Aplikacija se sastoji iz sledećih delova:

1. **`syncChargers` (zakazana Lambda, `rate(5 minutes)`)** — preuzima sve punjače u Srbiji sa OCM API-ja,
   normalizuje i određuje grad za svaki punjač i upisuje ih u DynamoDB tabelu `chargers-local`.
2. **`getChargers` (`GET /chargers?town=...`)** — vraća punjače u zadatom gradu upitom po GSI indeksu
   `TownIndex`, bez skeniranja cele tabele.
3. **`getNearbyChargers` (`GET /chargers/nearby?lat=...&lng=...&radius=...`)** — vraća punjače u krugu od
   10, 20, 30 ili 50 km od zadate tačke, sa izračunatom udaljenošću (`distanceKm`), sortirane od najbližeg.
4. **Web stranica u S3 bucket-u (`web/`)** — interaktivna Leaflet mapa sa pretragom po gradu, grupisanjem
   markera i bočnim panelom za punjače u blizini.

![Arhitektura projekta](docs/architecture.png)

### Implementirana proširenja (odeljak 5 u `projekat.pdf`)

- **Bolji grad** ([functions/towns.py](functions/towns.py), [functions/geo.py](functions/geo.py)) — grad se
  određuje po prioritetu: poluprečnik jednog od 59 gradova Srbije (Haversine udaljenost), normalizovano OCM
  polje `Town` (ćirilica → latinica, bez dijakritika, uklanjanje viška reči poput `Municipality` i
  `Gradska opština`, aliasi `belgrade`/`belgrad` → `beograd`), poštanski broj `11xxx` → `beograd`, i na kraju
  najbliži grad na udaljenosti do 30 km.
- **Grupisanje markera** ([web/index.html](web/index.html), [web/app.js](web/app.js)) — bliski punjači se
  pomoću `Leaflet.markercluster` grupišu u klaster sa brojem punjača koji se razdvaja pri kliku ili uveličavanju.
- **Punjači u blizini** ([functions/get_nearby_chargers.py](functions/get_nearby_chargers.py),
  [web/app.js](web/app.js)) — klikom na mapu ili dugmetom *Moja lokacija* bira se centar i poluprečnik (10,
  20, 30 ili 50 km), iscrtava se krug na mapi, a sa strane lista punjača poređanih po udaljenosti; klik na
  stavku zumira do markera (razbijajući klaster po potrebi) i otvara popup sa udaljenošću.

## Sadržaj repozitorijuma

```
├── bin/          pomoćne skripte: node, npm i sls se pokreću u Docker-u, pa Node ne morate da instalirate
├── docs/         šema arhitekture i primer odgovora OCM API-ja (ocm-primer.json)
├── functions/
│   ├── db.py                  DynamoDB klijent i tabela
│   ├── geo.py                 Haversine formula za udaljenost u km
│   ├── towns.py               normalizacija i određivanje grada (Bolji grad)
│   ├── responses.py           JSON odgovori i konverzija Decimal -> broj
│   ├── sync_chargers.py       sinhronizacija punjača sa OCM-a
│   ├── get_chargers.py        GET /chargers?town=...
│   └── get_nearby_chargers.py GET /chargers/nearby?lat=...&lng=...&radius=...
├── scripts/
│   ├── setup.js               kompletno postavljanje (deploy + sync + upload + URL)
│   └── upload-web.js          postavljanje stranice u S3 bucket (npm run upload)
├── web/          web stranica (index.html, style.css, app.js)
├── serverless.yml       definicija Lambdi, API Gateway-a, CORS-a, IAM dozvola, tabele i S3 bucket-a
├── docker-compose.yml   MiniStack (localhost:4566) i StackDeck (localhost:4577)
├── package.json         Serverless Framework i npm skripte
└── .env.example         šablon za .env sa OCM API ključem
```

## Šta vam treba

- **Docker** sa Compose v2 (`docker compose version` treba da radi)
  - macOS / Windows: [Docker Desktop](https://www.docker.com/products/docker-desktop/)
  - Linux: Docker Engine i paket `docker-compose-plugin`
- **Chrome ili Firefox**. Adrese tipa `*.localhost` (stranica i API) Safari ne otvara.
- **OCM API ključ** (besplatan, vidi korak 3 ispod)

Node.js, npm, Python, AWS CLI i AWS nalog **ne trebaju**: sve radi u kontejnerima.

## Pokretanje od početka

Na Windows-u pišite `bin\npm` umesto `./bin/npm`.

1. **Pokrenite MiniStack i StackDeck:**

   ```sh
   docker compose up -d
   ```

   StackDeck (web konzola nalik AWS Console-u) je na http://localhost:4577.

2. **Instalirajte npm pakete** (samo prvi put):

   ```sh
   ./bin/npm install
   ```

   Upozorenja `deprecated` i `vulnerabilities` su očekivana (Serverless v3) i bezopasna. **Ne pokrećite**
   `npm audit fix --force`.

3. **Podesite OCM API ključ u `.env`** (samo prvi put):

   1. Registrujte se na https://openchargemap.org (*Sign In* gore desno).
   2. *My Profile* → *My Apps* → *Register an application* i kopirajte ključ.
   3. Napravite `.env` iz šablona i zamenite `your-key-here` svojim ključem:

      ```sh
      cp .env.example .env
      ```

   `.env` je u `.gitignore` i **nikad ne ide u git**.

4. **Postavite i pokrenite celu aplikaciju jednom komandom:**

   ```sh
   ./bin/npm run setup
   ```

   Ova skripta automatski radi `deploy`, pokreće inicijalnu sinhronizaciju (`syncChargers`), postavlja
   stranicu u S3 (`upload`) i na kraju ispisuje gotov link za otvaranje u browseru:

   ```
   http://ev-chargers-web-local.s3-website.localhost:4566/index.html?api=http://<id>.execute-api.localhost:4566
   ```

   *(Isto to možete pokrenuti i korak po korak: `./bin/npm run deploy`,
   `./bin/npm run invoke -- syncChargers`, `./bin/npm run upload`, `./bin/npm run url`.)*

5. **Otvorite ispisani link u Chrome-u ili Firefox-u.**

## Komande

| Komanda | Šta radi |
|---|---|
| `docker compose up -d` / `docker compose down` | Pokreće / zaustavlja MiniStack i StackDeck |
| `./bin/npm run setup` | Kompletno postavljanje: `deploy`, inicijalni `syncChargers`, `upload` i ispis linka |
| `./bin/npm run deploy` | Deployuje sve iz `serverless.yml` |
| `./bin/npm run invoke -- <funkcija>` | Ručno pokreće Lambdu, npr. `./bin/npm run invoke -- syncChargers` |
| `./bin/npm run logs -- <funkcija>` | Šta je Lambda ispisala (`print`) u poslednjih 10 minuta |
| `./bin/npm run url` | Adrese API-ja, u obliku koji radi sa MiniStack-om |
| `./bin/npm run upload` | Postavlja `web/` u S3 bucket (`scripts/upload-web.js`) |
| `./bin/npm run info` | Šta je deployovano |
| `docker compose down` pa `up -d` | Sve iz početka. (`npm run remove` sa MiniStack-om javlja `UnknownError`, pa ga ne koristite) |

Primeri poziva API-ja iz terminala (pod navodnicima zbog `?` i `&`):

```sh
curl "http://<id>.execute-api.localhost:4566/chargers?town=Beograd"
curl "http://<id>.execute-api.localhost:4566/chargers/nearby?lat=44.8125&lng=20.4612&radius=20"
```

## `node`, `npm`, `npx` i `sls` bez instaliranja Node-a

Skripte u `bin/` pokreću komandu u `node` kontejneru. Možete ih aktivirati jednom po terminalu, **iz foldera
projekta**, pa onda kucati samo `npm ...`:

| Shell | Aktiviranje | Poništavanje |
|---|---|---|
| macOS / Linux (bash, zsh) | `source bin/activate` | `deactivate_node` |
| Windows PowerShell | `.\bin\activate.ps1` | zatvorite prozor |
| Windows cmd.exe | `bin\activate.cmd` | zatvorite prozor |

## Važno o MiniStack-u

- **Sve je u memoriji.** Posle `docker compose down` nema više tabele, Lambdi ni bucket-a. Posle
  `docker compose up -d` ponovo pokrenite `./bin/npm run setup`.
- **API dobija novi ID** posle svakog restarta MiniStack-a (`http://<id>.execute-api.localhost:4566`). Novu
  adresu vidite u izlazu `setup` ili sa `./bin/npm run url`.
- Na macOS-u Docker „spava“ zajedno sa računarom, pa i zakazane Lambde tada ne rade.

## Rešavanje problema

| Problem | Rešenje |
|---|---|
| `Cannot connect to the Docker daemon` | Pokrenite Docker Desktop (Linux: `sudo systemctl start docker`) |
| `port is already allocated` (4566 ili 4577) | Nešto drugo koristi port (npr. MiniStack sa vežbi iz drugog foldera). Zaustavite ga |
| ``Inaccessible host: `ministack'`` | MiniStack ne radi: `docker compose up -d` |
| `Variables resolution errored ... env:OCM_API_KEY` | Nema `.env` fajla ili u njemu nema `OCM_API_KEY` |
| `Error: Failed to fetch`, a konzola kaže *blocked by CORS policy* | Proverite da stranicu otvarate preko S3 adrese (`http://ev-chargers-web-local.s3-website.localhost:4566/index.html?api=...`), ne direktno iz foldera |
| `{"message":"Not Found"}` | Pogrešan API ID (MiniStack je restartovan) ili putanja — proverite sa `./bin/npm run url` |
| `This site can't be reached` za `*.localhost` | Koristite Chrome ili Firefox |
| Serverless ispisuje *deprecation* upozorenja | Očekivano za Serverless v3, bezopasno |
