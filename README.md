# MotoRoadbook

Offline-fähige Motorrad-Reiseplanung mit React, TypeScript, Vite, Tailwind CSS,
Lucide und Dexie (IndexedDB). GPX/KML verarbeitet `fast-xml-parser` lokal.
Kein Backend, kein Konto und keine externen Fonts.
Leaflet lädt in Kartenansichten online OpenStreetMap-Kacheln; Planung und
Koordinaten bleiben offline nutzbar. Standard ist **Deutsch (OSM.de)**;
**Kartensprache → Lokal (OSM.org)** wechselt zur lokalen Beschriftung.
Deutsche / lateinische Namen hängen von den verfügbaren Kartendaten ab.

## Version 1.2.0

Ziele können Straßenbelag, Zustandsnotiz, Quellenlink und Quellenjahr speichern.
Schotter-/Offroad-Ziele werden in der Planung gewarnt; ältere Quellen werden
nach drei Jahren als prüfbedürftig markiert. Neue Ziele lassen sich in der
Perlenkette standardmäßig an der Stelle mit dem kleinsten Umweg einfügen.
Abschnittsprofile berechnen geschätzte Fahrzeiten mit ihrem eigenen Tempo.

## Starten

Voraussetzung: Node.js 22.12+ (oder eine andere von Vite unterstützte Version)
und npm.

```powershell
npm.cmd install
npm.cmd run dev
```

In PowerShell wird hier `npm.cmd` verwendet, da die lokale
Ausführungsrichtlinie `npm.ps1` blockiert. In anderen Terminals genügt `npm`.
Die Abhängigkeiten wurden bereits installiert; `install` ist erst nach einem
frischen Checkout oder einer Änderung der Abhängigkeiten erneut nötig.

```powershell
npm.cmd test
npm.cmd run lint
npm.cmd run build
npm.cmd run preview
```

Der echte Offline-Neustart inklusive Notizspeicherung und JSON-Download
ist zusätzlich als Browsertest ausführbar:

```powershell
npm.cmd run test:e2e
```

Unter Windows verwendet dieser Test einen installierten Microsoft Edge.
Auf anderen Systemen einmalig `npx playwright install chromium` ausführen.
Der Test baut die App und startet seine eigene kurzlebige Vorschau auf
Port 4175; das Netzwerk wird danach im isolierten Browserkontext abgeschaltet.
Eine eventuell bereits laufende Vite-Produktionsvorschau vorher beenden,
da Vite parallele Preview-Prozesse desselben Projekts sperrt.

Der Entwicklungsserver läuft üblicherweise auf `http://localhost:5173`,
die Produktionsvorschau auf `http://localhost:4173`. Vite meldet den tatsächlich
verwendeten Port, falls ein Port belegt ist.

TypeScript bleibt für die Kompatibilität mit typescript-eslint auf der
6.0-Reihe. `package-lock.json` hält die aufgelösten Abhängigkeiten fest.

## Offline und Installation

### Zielposition korrigieren

**Position justieren** ist bei Zielen im Ziele-Pool, Etappen-Planer und in
der Perlenkette erreichbar. Der blasse Punkt bleibt an der bisherigen Stelle;
„Neu“ lässt sich ziehen oder durch einen Karten-Klick versetzen. Die Anzeige
nennt die Luftlinien-Verschiebung. Erst **Position speichern** ändert das Ziel
atomar und mit Undo; Abbrechen verwirft den Entwurf. Die Änderung gilt überall
für dieselbe Ziel-ID, nicht für separat gespeicherte Unterkunftskoordinaten.
Etappen-km und importiertes GPX werden nicht automatisch neu berechnet.

**Smart GPS Paste** in diesem Dialog sowie in Ziel-/Unterkunftsformularen
erkennt `42.700098, 22.327012`, Semikolon, Leerzeichen, Zeilenumbrüche sowie
Google-Maps-URLs mit `query=`, `q=` oder `@lat,lon`. Dezimalpunkt verwenden.
Kurzlinks werden nicht online aufgelöst. `@` bezeichnet oft nur den
Kartenausschnitt, nicht die genaue POI-Position. **Aus Zwischenablage einfügen**
liest nur nach Klick und Browserfreigabe; manuelles Einfügen bleibt möglich.

**POIs im Umkreis suchen (2 km)** fragt erst nach Klick Overpass ab:
Aussichtspunkte, Parkplätze, Cafés, Restaurants und Tankstellen. Treffer
erscheinen als Marker und als tastaturbedienbare Liste. Auswahl und
Koordinatenübernahme sind getrennt; Hinweise / Öffnungszeiten / Quelle lassen
sich optional an die aktuelle Beschreibung anhängen. Flächenmittelpunkte sind
keine bestätigten Einfahrten, Angaben und Zufahrten ungeprüft. Keine automatische
Straßenanpassung. Übernommene Daten sind lokal und im normalen JSON-Backup.

Die Leaflet-Karte lädt online deutsche OSM-Kacheln (IP / Kartenausschnitt).
Die eingeklappte **Google-Maps-Vorschau** lädt erst per zusätzlichem Button
ein externes Satelliten-iframe (Koordinaten / IP, inoffizielle Embed-URL ohne
Funktionsgarantie). Neue Positionen werden nicht automatisch an Google gesendet;
Aktualisieren ist ein weiterer bewusster Klick. Die Vorschau lässt sich schließen.
Offline bleiben GPS-Eingabe und lokale Speicherung nutzbar; keine Offline-Kacheln.

### Recherche-Notizen und Karten-Regionen

Unter **Recherche-Notizen** lassen sich Markdown-Notizen mit Tabellen, Themen,
Ländern und verknüpften Zielen lokal speichern. Verknüpfte GPS-Ziele bestimmen
eine Region automatisch; alternativ kann eine Position per Smart-GPS-Eingabe
und ein Umkreis festgelegt werden. Notiz-Regionen sind auf Online-Karten und
Offline-Skizzen antippbar, per Schalter ausblendbar und in V4-Backups sowie
Einzelreise-JSON enthalten. Änderungen und Löschen lassen sich rückgängig machen.

### App installieren

1. `npm.cmd run build` und `npm.cmd run preview` ausführen.
2. Die Vorschau einmal online vollständig öffnen. Auf den Hinweis
   **„Deine App ist jetzt offline verfügbar“** warten.
3. Im Browser den Offline-Modus aktivieren und die Seite neu laden:
   Navigation, Reise, Etappen, Ziele, KI-JSON-Import, Perlenkette,
   Etappen-Schneider, Länderinfos, Buchungen, Notizen, Datei-Import/-Export
   Packliste mit Zeitphasen, Notfallkarte, gespeicherte Wetterprognosen,
   Umplanungs-Prompts, Cover-Stichpunkte und A4-Roadbook funktionieren weiterhin.
4. Android/Chrome: Browsermenü → **App installieren**.
   iPhone/Safari: Teilen → **Zum Home-Bildschirm**.

Service Worker sind nur im Produktionsbuild aktiv. Für die Installation auf
einem echten Smartphone muss die App über **HTTPS** ausgeliefert werden.
Eine unverschlüsselte LAN-Adresse ist dafür nicht ausreichend; `localhost`
ist lediglich auf dem jeweiligen Gerät eine Entwicklungs-Ausnahme.

App-Shell, Icons und alle gebündelten Dateien werden durch vite-plugin-pwa
vorgehalten. Aktualisierungen werden angeboten und erst nach Bestätigung
aktiviert. Die Manifest-Konfiguration einschließlich maskierbarer PNG-Icons
liegt in `vite.config.ts`. Das Manifest wird beim Build erzeugt.
Reiseformulare, Packliste und Story-Ansicht werden bei Bedarf geladen, bleiben
im Produktionsbuild aber vollständig im Offline-Cache enthalten.
Die Vendor-Bibliotheken Leaflet, Dexie, Lucide und fast-xml-parser liegen in
getrennten Build-Chunks, die ebenfalls vollständig vorgehalten werden.

**Offline-Grenze:** Es gibt keine Offline-Kartenkacheln, Navigation
oder heruntergeladenen Webseiten. Marker, Zielreihenfolge und bereits lokal
gespeicherte Straßenrouten bleiben offline lesbar; nicht berechnete Abschnitte
werden als Luftlinie × 1,35 geschätzt. Google Maps, Wikipedia, Kurviger,
Buchungsseiten und das Auswärtige Amt öffnen extern und benötigen Internet.
Die eigenen Beschreibungen, Links und GPS-Koordinaten bleiben lokal lesbar.

### Straßenrouting der Perlenkette (7A-2)

**Echte Straßenroute berechnen** startet nur nach ausdrücklichem Klick eine
abschnittsweise Online-Abfrage bei BRouter. Für Motorradplanung stehen
„Motorrad flüssig“, „Gebirge / Nebenstraßen“, „Transit / Anreise“ und „Enduro“
mit passenden Richtgeschwindigkeiten sowie Vermeiden-Schaltern für Autobahn,
Maut, Fähren, unbefestigte Wege und Orts-/Ampelbereiche bereit. Einzelne
Abschnitte können ein abweichendes Profil erhalten. Die Orts-/Ampel-Strafe
wird mit einem übertragenen BRouter-Remote-Profil angefragt. Antwortet BRouter
mit einem Profilfehler, wird ein passendes eingebautes `car-eco`- oder
`trekking`-Profil versucht. Bei Zeitüberschreitung oder Serverfehlern übernimmt
OSRM (`router.project-osrm.org`); diese Ersatzroute hat keine BRouter-
Ortsvermeidung. Die App zeigt die verwendete Quelle an.

Der Abruf überträgt für die jeweilige Verbindung Start- und Zielkoordinaten an
BRouter und gegebenenfalls OSRM. Ergebnisse, Geometrien und Profileinstellungen
werden lokal in `Trip.pearlChain` gespeichert (Dexie V4, keine Migration).
Geänderte Koordinaten, Profile oder Optionen machen den betreffenden Cache
ungültig; „Berechnung abbrechen“ beendet die laufende Abschnittsfolge. Karten
und Etappenschnitt verwenden echte Straßenkilometer, wo ein gültiger Cache
vorliegt, und kennzeichnen die übrigen Abschnitte als Schätzung. Die Zeitwerte
sind Planungsrichtwerte: Verkehr, Pausen unterwegs, Grenzen, Baustellen und
Fahrstil werden nicht vorhergesagt. Vor der Fahrt Strecke und Abzweigungen
prüfen; finales Kurven-Tuning weiterhin über
[kurviger.de](https://kurviger.de/).

## Etappen-Wetter und Notfall-Koffer (4B)

- **Etappen-Wetter:** Ziel-Unterkunft mit GPS, sonst letztes geordnetes
  Etappenziel, sonst Start-Unterkunft. Erst **Wetter laden** überträgt Koordinaten
  und IP-Adresse an die kostenlose, keyfreie Open-Meteo-API. Kein automatischer
  Abruf. Prognosehorizont: heute plus 15 weitere Kalendertage. Modellwerte können
  trotzdem fehlen; fehlende Werte werden niemals als trocken / windstill gewertet.
- Letzter Abruf inklusive Zeitstempel, Koordinaten, Zeitzone, Tages- und
  Stundenwerten liegt als optionales Etappenfeld in Dexie V4 und im JSON-Backup.
  Offline bleibt er lesbar, ist aber keine aktuelle Messung. Bei geändertem
  Zielort wird ein alter Cache ausdrücklich nicht als passende Prognose angezeigt.
  Open-Meteo verwendet bei ISO-Ortszeiten den UTC-Versatz zum Abrufzeitpunkt;
  spätere Sommerzeitwechsel im Prognosezeitraum können Stundenangaben verschieben.
- Windy öffnet das Regen-/Windradar an exakten Koordinaten. WetterOnline bekommt
  einen Ortsnamen-Slug; bei Hotels und Sehenswürdigkeiten den passenden Ort dort
  gegebenenfalls suchen. Externe Links benötigen Internet.
- **Notfall-Koffer A:** GPS bewusst übernehmen, Ziel einer Etappe wählen oder
  Koordinaten manuell eingeben. Ein übernommener GPS-Punkt bewegt sich nicht
  automatisch mit. 150/300 km sind Luftlinie, keine erreichbaren Straßenkilometer.
  Ein einziger Batch-Abruf vergleicht acht Zielpunkte. Diese können im Meer oder
  unzugänglichen Gelände liegen und sind keine vorgeschlagenen Fluchtziele.
- Für volle 48 Niederschlagsintervalle werden 49 UTC-Stundenstempel abgerufen:
  Niederschlag am ersten Stempel gehört zur vorigen Stunde und wird nicht addiert.
  Alle Richtungen müssen dasselbe vollständige Zeitfenster haben.
  Ranking: `10 × Niederschlag_mm + Böen_kmh + 8 × max(0, 5 − Temperaturminimum_°C)`;
  kleinere Werte zuerst, Wunschrichtung nur bei Gleichstand. Unvollständige Reihen
  stehen hinten. Das ist eine offengelegte Heuristik, **keine Sicherheitsbewertung**.
- Der letzte Richtungsvergleich bleibt optional an der Reise in V4/Backup
  gespeichert. Ein Vergleich für andere Koordinaten / anderen Radius wird nicht
  in den aktuellen KI-Prompt übernommen. Datengrundlage:
  [Open-Meteo](https://open-meteo.com/en/docs), CC BY 4.0, Modellprognosen statt
  Messdaten; alte Prognosen können überholt sein. Neue Daten benötigen Internet.
- **Notfall-Koffer B:** Anlass, Hindernis, Wunschziel und Startdatum eingeben.
  Der Offline-Prompt enthält exakte Bike-/Kofferangaben und ausschließlich die
  passenden tatsächlich abgerufenen Prognosewerte samt Quelle und Zeitfenster;
  ohne Cache wird das Fehlen ausdrücklich benannt. Direkter Gemini-Abruf nur
  mit eigenem Key und gesonderter Zustimmung. Freitext, Profil und Standort
  werden dann an Google gesendet, nie die Policen-/Notfallnotizen.
- KI-Ergebnisse sind **ungeprüfte Planung**, keine Navigation, amtliche
  Evakuierung oder Bestätigung freier Straßen. Bei Gefahr Schutz suchen und
  Behörden/Rettung verständigen, in der EU 112. Nie Hochwasser oder Sperrungen
  durchfahren. Bei Technikproblemen zuerst Pannendienst.
- **Notfall-Koffer C:** aktive Länder-Notrufnummern, Versicherung / ADAC und
  Auswärtiges Amt offline gesammelt. Eigene Notizen sind ausdrücklich lokal,
  **unverschlüsselt und Bestandteil des JSON-Backups**. Keine Zugangsdaten
  eintragen; Backups vertraulich behandeln. Nummern und Deckung offiziell prüfen.

### Additiver Notfall-Import

Der bestehende KI-Ziele-Importer unterstützt im Notfall-Modus zusätzlich
das separate Format `motoroadbook-emergency` (Version 1):

```json
{
  "format": "motoroadbook-emergency",
  "version": 1,
  "routepoints": [
    { "name": "Mostar", "category": "other", "lat": 43.3373, "lon": 17.8148,
      "stayMinutes": 60, "description": "UNGEPRÜFT: Schutzpause vor Ort prüfen." }
  ],
  "stages": [
    { "date": "2026-09-21", "title": "Schutzpause prüfen", "type": "rest",
      "averageSpeedKmh": 0, "estimatedDistanceKm": 0, "pointIndexes": [0],
      "notes": "Amtliche Warnungen / Unterkunft vor Ort prüfen." }
  ]
}
```

`pointIndexes` verweist ab 0 auf das Ziele-Array, in Fahrreihenfolge.
Optionale Felder: Ziel `wikipediaUrl`, Etappe `departureTime` / `sunsetTime`
(`HH:mm`; keine Sonnenzeit erfinden). Etappen stehen chronologisch.
Die Vorschau zeigt Ziele mit Maps-Check und sämtliche zusätzlichen Etappen
einschließlich Datumsüberschneidungen. Erst die ausdrückliche Bestätigung hängt
neue Ziele und neu nummerierte Etappen **atomar** an. Bestehende Etappen,
Unterkünfte und Buchungen bleiben unverändert; Unterkünfte der neuen Etappen
bleiben offen. Reisezeitraum wird bei Bedarf erweitert, nicht verkürzt.
Überschneidungen anschließend manuell auflösen. Schreibfehler rollen alles zurück.
Dies ist **nicht** der vollständige Backup-Import: Dieser ersetzt weiterhin
nach eigener Bestätigung die gesamte Datenbank.

### Visuelle Cover-Stichpunkte

Der Nano-Banana-Bereich extrahiert lokal bis zu acht kurze visuelle Vorschläge
aus gewählten Zieltiteln/-beschreibungen, Etappennotizen und den aktuellen,
auch ungespeicherten Story-Anekdoten. Kurzes Material wird nicht künstlich auf
vier Begriffe aufgefüllt. Chips an-/abwählen oder eigene Begriffe ergänzen:
Nur die aktiven Begriffe werden neben Format und exaktem Bike-/Kofferprofil
als Motive in den kopierbaren Prompt übernommen, nicht erneut die vollständigen
Zielbeschreibungen. Auswahl und eigene Chips gelten für die geöffnete Ansicht;
sie werden nicht gespeichert. Neue Bilder bleiben bewusst manuell / zustimmungspflichtig.

## Tour-Wächter (GPS)

**Tour-Wächter (GPS)** in der Kopfzeile startet die Browser-Standortfreigabe
erst nach einem Klick; erneut klicken oder **GPS ausschalten** beendet die
Messung. HTTPS bzw. localhost und eine Browser-/Systemfreigabe sind nötig.
Nach jedem Neuladen ist GPS aus. Positionen bleiben flüchtig, ohne Verlauf,
Dexie-/localStorage-Speicherung oder Aufnahme ins JSON-Backup. Ausnahme:
Wer einen GPS-Ausgangspunkt ausdrücklich in den Notfall-Koffer übernimmt
und den Wettervergleich startet, speichert damit den letzten Wetter-Ausgangspunkt
auch lokal und im JSON-Backup; weiterhin keine laufende GPS-Historie.

Die Auswertung erfolgt offline: grobe handgerundete Länderumrisse und
Grenz-Referenzpunkte decken BIH, Montenegro, Albanien, Serbien, Kosovo und
Nordmazedonien sowie die EU-Nachbarn Kroatien, Slowenien, Griechenland,
Bulgarien und Rumänien sowie zusätzliche Nicht-EU-Warnskizzen für die
Schweiz, Türkei, Georgien, Großbritannien (einschließlich einer Nordirland-
Skizze) und Marokko ab. Nicht alle Gebiete / Inseln sind abgedeckt.
Innerhalb einer Warnskizze oder weniger als 15 km
zu deren Rand / Referenzpunkten erscheinen Roaming-/Dokumentenhinweise.
Dies sind **keine exakten Grenzen und keine Mobilfunk-Netzerkennung**.
Die interne WZ3-Warnstufe ist bei den Ergänzungen vorsorglich und keine
bestätigte Anbieter-Tarifzone:
Fehlwarnungen und verpasste Warnungen sind möglich, auch vor der tatsächlichen
Grenze kann das Handy im teuren Nachbarnetz landen. Außerhalb dieser Abdeckung
gibt es ausdrücklich keine Entwarnung. Tarif, Netz, Versicherung und aktuelle
Einreisebedingungen selbst prüfen. Die App schaltet Roaming/Mailbox nicht ab.

Das Banner zeigt das nächste Ziel der aktiven Reise mit **Luftlinienabstand**
und verlinkt dessen Etappe bzw. den Ziele-Pool. Bei mehrfacher Zuordnung wird
die erste Etappe nach Tag-Nummer genommen, nicht der Reisefortschritt erkannt.
Ohne Ziele dient die nächste Unterkunft mit GPS als Ersatz. In Etappenkarte
und Perlenkette erscheint ein blauer Standortpunkt samt Genauigkeit;
**Meinen Standort anzeigen** zentriert die Karte ausdrücklich erneut.
Warnungen lassen sich über die vorhandene lokale deutsche Stimme vorlesen.

**Nur bei geöffneter, laufender App:** iOS pausiert im Standby; verlässliches
Hintergrund-Geofencing ist im Browser nicht möglich. Über 60 Sekunden alte
Fixes werden als veraltet markiert; alte Warnungen und Standortmarker
verschwinden. Nach Rückkehr auf einen frischen Fix achten. Ein GPS-Fix kann
offline länger dauern oder geräteabhängig ausbleiben. Die App sendet den
Standort nicht an einen Geocoding-Dienst; Browser-/Systemortung kann eigene
Netzdienste verwenden. Online lädt OSM wie bisher Kacheln zum Kartenausschnitt,
auch wenn dieser auf den Standort zentriert wurde. Hohe Genauigkeit braucht
Akku. Ausschließlich im sicheren Stand bedienen.

## Struktur

```text
src/
  types/tour.ts              Reisedaten und Beziehungen
  db/database.ts            Dexie-Schema V4, Migration, Backup-Snapshot
  db/backup.ts              Backup-Validierung und atomare Wiederherstellung
  db/transfers.ts           Unterkunfts-Zuordnung und GPX-Übernahme
  db/seed.ts                Balkan-Beispielreise und Sonnenzeit-Richtwerte
  db/countries.ts           Europa-/Mittelmeer-/Kaukasus-Referenzkatalog
  db/checklistSeed.ts       Idempotente Pack- und Motorrad-Checkvorlage
  db/planning.ts            Atomarer Import, CRUD und Etappenübernahme
  db/database.test.ts       Migration, Erstbefüllung, Persistenz und Export
  lib/format.ts             Kalenderdatum, Fahrzeit und Zielreihenfolge
  lib/format.test.ts         Planungsberechnungen und Sortierung
  lib/sunset.ts             Ankunft und Sonnenuntergangs-Puffer
  lib/polarsteps.ts         Offline-Prompt und Fotobuch-Längencheck
  lib/gemini.ts             Optionaler, expliziter Gemini-REST-Abruf
  lib/ideaImport.ts         Master-Prompt und validierter KI-JSON-Parser
  lib/geo.ts                Haversine, Straßen-Schätzung, Nearest Neighbor
  lib/stageCutter.ts        Automatische / manuelle Tagesschnitte und Vorschau
  lib/routeExport.ts        Kurviger-Links und GPX-/KML-Import/-Export
  lib/tourValidation.ts     Typisierte Laufzeitvalidierung der Reisedaten
  lib/booking.ts            Booking-Suchlinks und lokales Tagesdatum
  lib/cover.ts              Offline-Bild-Prompt und Cover-Formate
  lib/travelerProfile.ts    Vorbelegtes Fahrer-/Motorradprofil
  lib/checklist.ts          Zeitphasen, Gruppen, Kontexte und Filter
  lib/tourGuardian.ts       Offline-Länderskizzen, Grenznähe und nächstes Ziel
  hooks/useTourGuardian.ts  Expliziter GPS-Watch, Freigabe und Fix-Alter
  components/TourGuardianBanner.tsx Roaming-Alarm und Ziel-/Etappensprung
  test/e2e/offline.spec.ts   Offline-Neustart, Story, Export und KI-Mock
  test/e2e/transfers.spec.ts Offline-Dateiaustausch, Buchungen und A4-PDF
  components/TravelViews.tsx Ansichten und wiederverwendbare Reisekarten
  components/PolarstepsStory.tsx Story-Editor und lokale KI-Einstellungen
  components/RouteMap.tsx    Wiederverwendbare Leaflet-/OpenStreetMap-Karte
  components/IdeaImporter.tsx JSON-Vorschau und optionaler KI-Ideenabruf
  components/RoutepointForm.tsx Ziele anlegen und bearbeiten
  components/StageForm.tsx   Etappen anlegen und bearbeiten
  components/PearlChain.tsx  Geografisches Ordnen und Etappen-Schneider
  components/AccommodationForm.tsx Unterkünfte und Buchungen bearbeiten
  components/BackupImporter.tsx JSON-Dateiprüfung und Ersatzbestätigung
  components/StageRouteActions.tsx Kurviger- und Garmin-Brücke
  components/KmlExchange.tsx Google-MyMaps-Punktmarkierungen austauschen
  components/RoadbookPrint.tsx A4-Deckblatt und getrennte Etappenseiten
  components/AccessibilitySettings.tsx Globale Schriftgröße und Kontrast
  components/SpeakButton.tsx Lokales deutsches Start-/Stopp-Vorlesen
  components/TravelerProfileForm.tsx Reisebezogenes Tour-Profil
  components/CoverGenerator.tsx Bild-Prompt, API-Vorschau und Download
  components/BookingSearch.tsx Geplante oder spontane Unterkunftssuche
  components/TripManager.tsx Reisen anlegen, bearbeiten und sicher löschen
  components/ChecklistView.tsx Zeitphasen, Fortschritt und Checklisten-CRUD
  App.tsx                   Navigation, Live-Daten, Theme und PWA-Status
  main.tsx                  Datenbankstart und sichtbare Fehlerbehandlung
  index.css                 Tailwind und responsives Light-/Dark-Design
public/
  favicon.svg
  icons/                    Lokale PNG- und maskierbare App-Icons
```

## Datenmodell

Alle Entitäten besitzen eine stabile String-ID. `Trip.countryCodes` enthält
Ländercodes; `CountryInfo` gehört mit `tripId` und `countryCode` zur Reise.
Etappen, Unterkünfte und Ziele referenzieren die Reise über `tripId`.
Start- und Ziel-Unterkunft werden per ID zugeordnet. `Stage.routepointIds`
hält die geplante Reihenfolge; Ziele ohne Zuordnung bleiben im Ziele-Pool.
Ein Ziel kann in mehreren Etappen verwendet werden.

`Trip.travelerProfile` enthält optional Begrüßung, Verabschiedung und
Fahrer-/Motorradbeschreibung. Das unindizierte Feld benötigt keinen weiteren
Schema-Wechsel für sich allein. Alte Daten/Backups ohne Profil funktionieren
mit den vorbelegten Angaben; eigene Profile werden validiert und mitgesichert.
Kilometer werden überall mit maximal einer deutschen Nachkommastelle angezeigt.
Gespeicherte Distanzen, GPX-Geometrie und Berechnungen behalten ihre volle Präzision.

Daten verwenden lokale Kalenderdaten (`YYYY-MM-DD`) und lokale Uhrzeiten
(`HH:mm`) statt UTC-Zeitstempeln. Fährdaten und Buchungsangaben sind optional,
damit Ideen ohne fertige Reservierung erfasst werden können.
Fahrzeiten sind Schätzungen aus Distanz und Durchschnittsgeschwindigkeit,
ohne Aufenthalte, Grenzen oder Fährüberfahrten.

Die Datenbank `MotoRoadbook` hat sechs Tabellen:
`trips`, `countryInfos`, `stages`, `accommodations`, `routepoints`, `checklistItems`.
Version 2 ergänzt `Stage.sunsetTime`, den optionalen `polarstepsDraft` und
strukturierte Länderhinweise. Die Migration behält IDs, Reisedaten, eigene
Ländernotizen, bisherige Mautangaben und Etappen bei. Neue Felder werden nur
ergänzt, nicht über bestehende Werte geschrieben. Sonnenzeiten werden nur
für datumsidentische Beispiel-Etappen ergänzt.

Der Länder-Referenzkatalog liegt ebenfalls in `countryInfos`, unter dem
reservierten `tripId`-Bereich `__country_reference__`. Das ist keine zusätzliche
Reise. Die drei eigentlichen Reiseländer bleiben separat; weitere Länder sind
in „Länder-Referenz“ aufklappbar und verändern die Reisestatistik nicht.
Bestehende ISO-Kürzel wie BA/ME bleiben erhalten und werden beim Nachschlagen
BIH/MNE zugeordnet. Bei unbekannten migrierten Ländern bleiben `roamingZone`
und `greenCardRequired` offen, statt eine falsche Entwarnung zu speichern.

Die Beispielreise wird nur beim erstmaligen Anlegen der Datenbank in einer
Transaktion eingefügt, nicht bei jedem App-Start. Änderungen und geleerte
Tabellen werden beim Neustart nicht überschrieben.

Die optionale `Trip.pearlChain` speichert Zielauswahl, Reihenfolge, feste
Endpunkte, Schnittmarken und Richtwerte. Dafür sind keine neuen Tabellen oder
Indizes notwendig. Vor einem
Ansichtswechsel „Perlenkette speichern“ wählen. Die Übernahme als Etappen
speichert die Perlenkette ebenfalls und erweitert den Reisezeitraum bei Bedarf.

**Version 3** ergänzt `Stage.importedTrack` mit Segmenten, Koordinaten,
optionalen Höhenwerten, Quelle, Importzeitpunkt und Haversine-Distanz.
Das Feld wird nicht indiziert; der verlustfreie Schema-Wechsel verändert
keine bestehenden Datensätze, Buchungen oder Story-Entwürfe und befüllt
keine bereits vorhandene Datenbank erneut.

**Version 4** ergänzt `checklistItems` mit Reise-, Zeitphasen-, Gruppen- und
Kontext-Indizes. Vorhandene Reisen, Ziele, Buchungen, GPX und Storys bleiben
unverändert. Die Migration ergänzt nur fehlende Referenzländer sowie
`CountryInfo.creditCardAndCash`, ohne eigene Notizen / Bankhinweise zu
überschreiben. Checklisten starten leer und werden ausdrücklich geladen.

## Reisen und Länder verwalten

Neben der Reiseauswahl stehen **Neue Reise anlegen**, **Reise bearbeiten**
und **Reise löschen** bereit. Formulare enthalten Metadaten, lokale Datumsangaben,
Länderauswahl, Notizen und ein Start-Tour-Profil. Eigene Kürzel mit 1–3
Buchstaben sind möglich; bekannte ISO-Aliasse werden normalisiert. Für
unbekannte Kürzel entstehen ausdrücklich ungeklärte Länderinfos, keine
erfundene Maut-/Roaming-Auskunft.

Datumsänderungen verschieben keine vorhandenen Etappen. Abgewählte
Länderinfos bleiben zur Sicherheit gespeichert und im Backup enthalten,
werden aber nicht mehr als aktive Reiseländer angezeigt. Bei erneuter
Auswahl erscheinen die eigenen Infos unverändert wieder. Löschen erfordert
eine ausdrückliche Bestätigung und entfernt atomar die Reise und alle
zugehörigen Einträge aus den anderen fünf Tabellen. Referenzkatalog und
andere Reisen bleiben erhalten. Nach der letzten Reise bleibt die App leer;
**Neue Reise anlegen** und Backup-Import funktionieren weiterhin, ohne
ungefragtes Wiederanlegen der Beispielreise.

Der Katalog ergänzt Spanien, Portugal, Frankreich, Italien, Schweiz,
Norwegen, Großbritannien, Türkei, Georgien, Armenien, Marokko, Tunesien,
Malta und Zypern. Alle Zusatzinfos sind **ungeprüfte Planungsnotizen**.
EU-/EWR-Roaming (auch Norwegen) ist nicht dasselbe wie EU-Mitgliedschaft;
bei anderen Ländern sind teure Tarife möglich, aber keine pauschalen
Anbieter-Weltzonen oder Preise bestätigt. Bei allen Ländern:
**Kreditkarten-Länderfreigabe / Geo-Blocking rechtzeitig bei der Bank prüfen**,
Akzeptanz / Gebühren bestätigen und Bargeldreserve einplanen.
Der aktuelle Auswahlkatalog bleibt auch nach Import eines älteren Backups
verfügbar; gespeicherte Referenzänderungen haben Vorrang.

## Packliste & Check

Die neue Ansicht gliedert in **Wochen vorher**, **Tage vorher** und
**Abreisetag**. **Standard-Packliste & Moto-Check laden** ergänzt fehlende
Vorlagen-Punkte über stabile reisebezogene IDs. Geänderte Titel, Notizen,
Zuordnungen und Häkchen werden nicht überschrieben; gelöschte Vorlagen-Punkte
können beim erneuten Laden zurückkehren. Eigene Punkte bleiben unabhängig.

Zeitphase, Gruppe und Kontext werden als UND-Filter kombiniert.
**Camping-Items ausblenden** blendet sowohl die Gruppe Camping als auch den
Kontext Camping aus, ohne etwas zu löschen. Der Fortschrittsbalken zählt
immer die gesamte Reise; die Filter zeigen zusätzlich ihren eigenen
sichtbaren Erledigt-/Gesamtstand. Hinzufügen, Abhaken, Bearbeiten und
bestätigtes Löschen funktionieren offline und sind im V4-Backup enthalten.
Die Vorlage ist eine anpassbare Planungshilfe, keine vollständige
Wartungsanleitung oder individuelle medizinische Beratung.

## Rückgängig & Auto-Save (Meilenstein 5A)

**Rückgängig** in der Kopfzeile zeigt die letzte Aktion. **Strg+Z / Cmd+Z**
funktioniert außerhalb von Eingabefeldern; innerhalb bleibt die native
Textbearbeitung erhalten. Bis zu **zehn Schritte** werden nur im
Arbeitsspeicher dieser App-Sitzung gehalten, ohne Redo. Ziele, Etappen,
Unterkünfte, Checklisten, Imports, GPX und Perlenketten-Übernahmen werden
einschließlich betroffener Zuordnungen atomar wiederhergestellt.
Das Löschen einer Unterkunft entfernt ihre Start-/Ziel-Zuordnungen aus
allen Etappen; Rückgängig stellt beides gemeinsam wieder her.
Unabhängige neuere Felder bleiben erhalten. Bei widersprüchlichen Änderungen
(etwa aus einem anderen Tab) bricht Undo vollständig mit einer Meldung ab,
statt fremde Änderungen zu überschreiben. Neuladen, Reise-Löschen und
erfolgreicher vollständiger Backup-Ersatz leeren den Verlauf.
Reise-Löschen selbst ist nicht per Undo rückgängig zu machen.

Reisenotizen, tägliche Polarsteps-Entwürfe, Prolog, Planungs-Log und
Unterwegs-Notizen speichern nach **800 ms Eingabepause** automatisch lokal.
Der Status meldet ausstehende Speicherung, Erfolg oder Fehler. Manuelle
Speicherbuttons sichern sofort. Vor Ansichts-/Etappen-/Reisewechseln und
Undo werden offene Auto-Saves abgeschlossen; während eines solchen Wechsels
ist die bisherige Ansicht kurz nicht bedienbar, damit Eingaben nicht
versehentlich noch der vorherigen Etappe zugeordnet werden.
Fehler lassen die Eingaben im Sitzungsspeicher bestehen und blockieren den
Wechsel: erneut versuchen, Text sichern oder ausdrücklich verwerfen.
Verstecken / Verlassen versucht ebenfalls zu sichern bzw. warnt bei offenen
Eingaben. Ein abruptes Beenden durch Betriebssystem oder Akkuverlust kann
trotzdem ungesicherte Änderungen verlieren. Ziele-/Etappen-/Buchungsformulare
und Perlenketten-Entwürfe behalten ihre ausdrücklichen Speicherbuttons.

## Optionales Reisetagebuch & Polarsteps-Prolog

Das standardmäßig eingeklappte Panel **Reisetagebuch & Prolog** in Übersicht
und Etappen-Planer enthält datierte, bearbeitbare Meilensteine.
**Wichtige Planungs-Änderungen automatisch ins Log schreiben** ist
standardmäßig **aus**. Nach Aktivierung werden z. B. Etappenänderungen,
Unterkunftsbuchungs-Änderungen, Notfallplan-Anhängen und Etappenübernahmen
mit der Aktion gespeichert und zusammen mit ihr rückgängig gemacht.
Solche App-Einträge bestätigen keine tatsächliche Buchung oder Befahrung.

Jede Etappe hat eine freiwillige **Unterwegs-Notiz** für ihre Tagesgeschichte.
Unter **Polarsteps-Story → Beitragstyp** erstellt
**Prolog aus Planungs-Log generieren** einen Offline-Prompt mit chronologischem
Log, Begrüßung, Verabschiedung und den echten Motorrädern aus dem Tour-Profil.
Der separat gespeicherte Prolog überschreibt keine Tagesgeschichte.
Optionaler Gemini-Direktabruf nur nach Zustimmung; der sichtbare Prompt wird
übertragen. Keine Policen, Buchungscodes oder vertraulichen Angaben eintragen.

`Trip.journalEntries`, `Trip.logPlanningChanges`, `Trip.prologDraft` und
`Stage.dayNotes` sind optionale, nicht indizierte Felder. Die Datenbank bleibt
verlustfrei bei **V4**; alte Bestände benötigen keine Neuanlage. Vollständige
Backups validieren und erhalten diese Felder. Der flüchtige Undo-Verlauf
und ungespeicherte Eingaben sind dagegen nicht Teil eines Backups.

## Hilfe & aktuelle Länderprüfung

**Hilfe** bietet offline verständliche Anleitungen zu Schnellstart,
Perlenkette, OneDrive, Kurviger/Zumo, Tour-Wächter und iPhone.
**Hilfe-Kontext + Frage kopieren** kombiniert ausschließlich FAQ und die
selbst eingegebene Frage, keine automatisch ausgelesenen Reise-/GPS-Daten
oder privaten Notizen. Optional kann Gemini nach Zustimmung antworten.

Jedes Land hat **Aktuelle Maut & Vorschriften prüfen** mit Links zu
Auswärtigem Amt und ADAC sowie, wo vorhanden, Betreibern / Bip&Go.
Direktlinks sind Einstiege, keine Garantie für unveränderte Seitenadressen.
Der Prüf-Prompt funktioniert offline ohne Key. Der freiwillige Direktabruf
verwendet Google Gemini mit `tools: [{ google_search: {} }]` und kann neben
Modellkosten auch Suchkosten verursachen. Eine Antwort ohne vollständigen
Text und belegte Webquellen wird **nicht** als aktuelle Prüfung übernommen.
Abrufdatum, Quellenlinks und ggf. isoliert dargestellte Google-Suchvorschläge
werden angezeigt. Bei Fehlern bleibt das vorherige erfolgreiche Ergebnis.
**Prüfung in Ländernotizen speichern** hängt die datierte Zusammenfassung
mit Quellen an, ohne vorhandene eigene Notizen zu ersetzen. Sie ist danach
offline und im Backup verfügbar. Abrufdatum ist kein Gültigkeitsnachweis;
Regeln, Fahrzeugklasse und Originalquellen vor der Fahrt kontrollieren.

Frankreich, Spanien, Portugal und Italien enthalten nun einen
**Bip&Go-Mautbox**-Hinweis. Bereits gespeicherte eigene Mautangaben werden
nicht überschrieben; der Hinweis wird ggf. ergänzend angezeigt.
Motorrad-Nutzung, Länder-/Vertragsfreischaltung, Montage, Spurwahl und
örtliche Fahrzeugklassen beim Anbieter prüfen. Die französische Klasse 5
gilt nicht pauschal in anderen Ländern. Offizielle Einstiege:
[Bip&Go für Motorräder](https://www.bipandgo.com/de/neuigkeiten/mautbox-motorraeder)
und [Bip&Go-Spurwahl](https://www.bipandgo.com/de/hilfe/elektronische-maut-entdecken/welche-fahrspur).

## Offline-Skizze, Tour-Taktung & OSM-POIs (Meilenstein 5B)

**Kartenmodus → Automatisch** schaltet ohne Netz oder bei Kachelfehlern auf
eine vollständig lokal berechnete SVG-Skizze. **Offline-Skizze** erzwingt sie,
**Online-Karte** erlaubt einen bewussten Versuch mit Leaflet trotz
Kachelfehlern. Es werden keine Kacheln heruntergeladen oder offline
gespeichert. Die Skizze enthält nummerierte Ziele mit Maps-Links, verfügbare
Unterkunfts-GPS-Punkte (H), separate GPX-Segmente und den aktiven GPS-Standort.
Nord ist oben, der Maßstab gilt näherungsweise in Kartenmitte. Die lokale
Projektion berücksichtigt den Datumsmeridian, ist aber keine Straßenkarte
und bei sehr großen Gebieten / Polnähe verzerrt. Die Legende ist auch ohne
präzises Antippen eines SVG-Markers nutzbar.

Im **Etappen-Planer → Tour-Taktung & OSM-Stopps** gelten pro Etappe
standardmäßig **10:00 Kaffee / 12:00 Mittag / 14:00 Nachmittag**,
Wunsch-Ankunft **18:00** und Abend-Tankstopp **an**.
Änderungen mit **Tagesregeln speichern** sichern; Undo und V4-Backup sind
integriert. `Stage.dayRules` ist optional und nicht indiziert, deshalb
ist keine neue Datenbankversion nötig. Bestehende Etappen verwenden die
Defaults ohne Datenänderung.

Ankerpositionen verwenden Abfahrt, geplante Kilometer, Durchschnitt und
vorhandene Verweildauern. Ohne GPX sind gültige GPS-Koordinaten beider
Unterkünfte nötig. Auf GPX werden geordnete Stopps näherungsweise projiziert;
bei mehr als 5 km Abstand werden keine Pausenkoordinaten erfunden.
Segmentlücken werden nicht verbunden und enthalten keine zusätzliche
Fahrzeit. Vor Abfahrt / nach Ankunft sowie für Ruhe-/Fährtage
werden keine Straßen-Pausenpositionen vorgeschlagen.
Die Ankunftsprüfung umfasst keine Grenzen, Staus, Zeitzonenwechsel oder
Fährdauer. **Anker fügen selbst keine zusätzliche Pause hinzu.**

**Pausen-POIs in OSM suchen** fragt Cafés, Restaurants, Fast Food,
Aussichtspunkte und Attraktionen ab; **Tankstellen in OSM suchen** sucht
um die GPS-Position der Ziel-Unterkunft. Umkreis wahlweise 5 oder 10 km,
Luftlinie, keine Fahrstrecke. Nur nach Klick wird
zuerst der öffentliche OSM-Mirror `https://overpass.private.coffee/api/interpreter`
ohne Key kontaktiert, als Form-POST. Bei Zeitlimit oder HTTP 5xx folgt genau
ein Versuch über `https://overpass-api.de/api/interpreter`, jeweils mit
15 Sekunden Abfrage- und Client-Zeitlimit (insgesamt maximal etwa 30 Sekunden).
Auch eine als HTTP 200 gemeldete Overpass-Timeout-Antwort löst den Wechsel aus.
Keine Hintergrundabfragen; bei HTTP 429 / sonstigen 4xx, Netzwerkfehlern,
ungültigen Daten oder Nutzerabbruch kein weiterer Versuch.
Suchzentrum, Radius, Typ und IP-Adresse gehen an den jeweiligen öffentlichen
geteilten Dienst, bei Failover an beide; bitte sparsam verwenden.
Es werden gezielt Nodes und Ways, keine Relationen abgefragt, mit `out center 25;`:
maximal 25 Treffer, innerhalb dieser nach Luftlinie sortiert, **nicht garantiert
die 25 nächsten und keine vollständige Umgebungssuche**.
Abbruch beim Schließen / Positionswechsel.
HTTP-Fehler, Überlastung, ungültige und unvollständige Antworten werden
sichtbar gemeldet, ohne ältere erfolgreiche Ergebnisse als neue auszugeben.
Ein Fehler zeigt zusätzlich **Stattdessen in Google Maps suchen** für das
berechnete Suchzentrum (`hl=de`); erst dieser Klick übermittelt Daten an Google.
Dieselbe Mirror-/Limit-Logik gilt für den 2-km-POI-Snap beim Position-Justieren.

Ergebnisse zeigen vorhandene OSM-Tags zu Marke, Betreiber, Öffnungszeiten,
Belag, Zugang und Parken. Fehlende Angaben bleiben unbekannt.
`gravel` / `unpaved` führen zu einem Hinweis; selbst `asphalt` am POI ist
**kein Nachweis einer asphaltierten Zufahrt**. Flächenmittelpunkte sind
keine bestätigten Eingänge, Öffnungszeiten werden nicht als „jetzt geöffnet“
interpretiert. **Öffnungszeiten & Straße in Google Maps prüfen** öffnet die
exakten Koordinaten; auch diese externe Quelle selbst kontrollieren.

**Als Etappenziel übernehmen** speichert Ort, OSM-Quelle und eigene
Verweildauer atomar, passend vor dem nächsten geplanten Ziel; Abend-Tanken
wird als letzter Stopp vor der Unterkunft eingefügt.
Erneutes Übernehmen desselben OSM-Objekts in derselben Etappe wird abgefangen.
Eine erfolgreiche Übernahme leert Suchtreffer bei geänderter Taktung und
berechnet die neuen Anker, ohne erneut das Netz abzufragen.
**Umwege und GPX werden nicht automatisch neu berechnet.** Die Etappennotiz
erinnert daran: Kurviger / echte Route prüfen und ggf. neue GPX übernehmen.
Nur übernommene POIs samt Infos bleiben dauerhaft offline und im Backup;
übrige Ergebnisse bestehen nur in der geöffneten Ansicht.
Daten: © OpenStreetMap-Mitwirkende, ODbL. Keine Vollständigkeits-,
Öffnungs- oder Befahrbarkeitsgarantie.

### Hotelsuche unterwegs und Kurviger-Fahrzeit

Automatische Unterkunfts-Platzhalter werden auf den tatsächlichen Suchort
gekürzt, etwa „Unterkunft bei Lovćen-Nationalpark noch auswählen.“ auf
„Lovćen-Nationalpark“. Neben Booking stehen **Google Hotels öffnen** und
**Suchort kopieren** bereit. Fängt die Booking-App einen Link mit einer alten
Suche ab: Link gedrückt halten → Im Browser öffnen. Google Hotels erhält nur
den Suchort und die deutsche Sprache, keine automatische Datums-/Personenauswahl.

Beim GPX-Import und im Etappenformular kann optional die reine
**Kurviger-Fahrzeit (HH:MM)** ohne Stopps eingegeben werden.
Der Durchschnitt wird aus GPX-/Etappenkilometern und dieser Dauer ungerundet
gespeichert; Import von Spur, Distanz und Durchschnitt ist atomar und per Undo
rückgängig. Leer lassen behält den bisherigen Durchschnitt.
Durchgehend gültige, nicht rückläufige GPX-Zeitstempel zeigen eine Zeitspanne
(Summe innerhalb der Segmente, ohne Segmentlücken). Sie können Standzeiten
enthalten und werden deshalb nicht ungefragt als reine Fahrzeit übernommen.
Fehlende/ungültige Zeitstempel verhindern den Geometrie-Import nicht.
Vorhandene Ziel-Verweildauern kommen zur Fahrzeit hinzu.
Taktung, Ankunft und Sonnenuntergangs-Puffer verwenden den neuen Durchschnitt;
dies bleibt eine gleichmäßige Durchschnittsplanung, keine Übernahme einzelner
Kurviger-Segmentfahrzeiten, Verkehrsdaten oder Umweg-Neuberechnung.

## Funktionsumfang

- Reise-Übersicht mit sieben Tagesetappen, drei Ländern und neun Zielen
- Reise-CRUD mit Länderauswahl, Start-Tour-Profil und atomarem kaskadierendem Löschen
- Zeitlich gegliederte Packliste und Motorrad-Check mit Filtern und Fortschritt
- Etappendetails einschließlich Rundtour, Fähre und Ruhetag
- Durchsuchbarer Ziele-Pool mit Kategorien und Etappenzuordnung
- Länderinfos mit antippbaren Notrufnummern
- Auto-Save für Reisenotizen, Storys und optionales Tagebuch / Prolog
- Sitzungs-Undo für bis zu zehn Planungsaktionen mit Strg+Z
- Offline-Hilfe und freiwilliger quellenbasierter Maut-/Vorschriften-Check
- Vollständiger JSON-Export aller Tabellen mit Schema-Version und Exportzeit
- Anfrage für dauerhaften Browserspeicher
- Responsive Navigation, große Touch-Ziele, Light-/Dark-Umschalter
- Erweiterte Referenzinfos für Europa, Mittelmeer und Kaukasus mit Roaming-, Versicherungs- und Bankhinweisen
- Sonnenuntergangs-Check mit mindestens 30 Minuten empfohlenem Tageslicht-Puffer
- Polarsteps-Story: Offline-Prompt, Editor, Entwurfsspeicherung und Kopierbuttons
- Optionaler Gemini-Direktabruf nach ausdrücklicher Zustimmung
- KI-Ideen-Import mit Markdown-Codeblock-Unterstützung, Vorschau und Maps-Check
- Ziele und Etappen lokal anlegen, bearbeiten und nach Bestätigung löschen
- Nummerierte Leaflet-Karten mit Popups und geordneter Verbindungslinie
- Perlenkette mit freier Zielauswahl, festen Endpunkten und Hoch-/Runter-Steuerung
- Nearest-Neighbor-Sortierung und automatischer / manueller Etappen-Schneider
- Bestätigter, atomarer JSON-Backup-Import aller sechs Tabellen
- Unterkünfte bearbeiten / neu zuordnen, mit Buchungsstatus und Buchungscode
- Kurviger-Planlinks, Garmin-GPX pro Etappe / Tour und GPX-Spurübernahme
- KML-Punktimport / -export für den Ziele-Pool und Google MyMaps
- A4-Roadbook mit Länder-Quickcheck und getrennten Etappenseiten

Echte Straßen-Routenberechnung ist weiterhin nicht enthalten.

## OneDrive-Dateiaustausch und Wiederherstellung

1. Unter **Export / Backup** den aktuellen JSON-Stand herunterladen.
2. Die Datei selbst in OneDrive ablegen und auf dem anderen Gerät verfügbar
   machen; das ist keine automatische Cloud-Anbindung.
3. Unter **JSON-Backup importieren** die Datei auswählen. Die App prüft Format
   `motoroadbook`, Schema-Version, Felder, IDs und Beziehungen und zeigt
   Reisen, Etappen, Ziele, Unterkünfte und Checklisten-Punkte vorab als Zusammenfassung.
4. Erst nach ausdrücklicher Bestätigung ersetzt eine Dexie-Transaktion alle
   sechs Tabellen. Bei einem Fehler wird die gesamte Transaktion zurückgerollt.

**Kein Merge:** Änderungen auf beiden Geräten werden nicht zusammengeführt.
Auch zusätzliche lokale Reisen, Buchungen und Notizen werden ersetzt.
Vor jedem Import einen separaten aktuellen Backup-Stand sichern und zwischen
Laptop und Handy möglichst nur einen führenden Stand bearbeiten.
Unterstützt werden vollständige Backups der Schema-Versionen **2, 3 und 4**;
Version 1 und zukünftige Versionen werden mit Fehlermeldung abgewiesen.
V4 verlangt eine Checklisten-Tabelle im Backup. Bei V2/V3 ohne diese Tabelle
werden leere Checklisten importiert: Auch lokale Checklisten werden durch
den bestätigten Vollersatz entfernt. Vorher sichern.
API-Keys und Browser-Einstellungen aus localStorage sind nicht Teil des
Backups und bleiben unverändert.

### Einzelreisen und Varianten (7C)

**Einzelreise exportieren** schreibt genau eine Reise mit zugehörigen Etappen,
Zielen, Unterkünften, Länderinfos und Checkliste als `motoroadbook-trip`
Version 1. Die kurze Versionsnotiz wird als Commit-Message gespeichert; die
Versionsnummer kann beim Export erhöht werden. **Variante abzweigen** erstellt
in Dexie eine vollständige Kopie mit neuen IDs und merkt Vorgänger, Version und
Zeitpunkt. Der bestehende Reisebestand bleibt erhalten.

Beim Archivscan können mehrere JSON-Dateien oder ein unterstützter Desktop-
Ordner gewählt werden. Gelesen wird nur im Browser-RAM. Eine einzelne Variante
lässt sich additiv mit neu gemappten IDs importieren oder – nach Bestätigung –
nur dann ersetzen, wenn ihre Original-ID lokal vorhanden ist. Vollbackups
ersetzen weiterhin den gesamten Datenbestand. Die empfohlene OneDrive-
Ordnerstruktur in der App trennt Vollbackups, Varianten und Begleitmaterial.
Varianten sind vollständige Kopien, kein automatisches Zusammenführen oder
Konfliktauflösen zwischen parallelen Bearbeitungen.

## Unterkünfte, Kurviger, Garmin und KML

Im Etappen-Planer lassen sich Start-/Ziel-Unterkünfte bearbeiten oder neue
Unterkünfte anlegen und zuordnen. Bearbeiten einer gemeinsam verwendeten
Unterkunft wirkt auf alle Etappen mit derselben ID. **Neue Unterkunft
zuordnen** ändert nur den gewählten Endpunkt; alte Buchungen bleiben erhalten.
GPS darf fehlen, muss aber bei Eingabe aus einem gültigen lat/lon-Paar bestehen.

Unter den Unterkünften öffnet **Auf Booking.com suchen** eine Online-Suche
für die Zieladresse oder einen selbst eingegebenen Ort. Wählbar sind das
Etappendatum und **Heute Abend / Spontan** (lokales Gerätedatum), jeweils
eine Nacht, zwei Erwachsene und ein Zimmer. Der Link bucht nichts automatisch;
er übermittelt Suchbegriff und Reisedatum an Booking.com.

**In Kurviger planen** verwendet exakt Start-Unterkunft → Etappenziele in
gespeicherter Reihenfolge → Ziel-Unterkunft. Fehlende Unterkunfts-Koordinaten
werden gemeldet statt unbemerkt ausgelassen. Garmin-Downloads enthalten
Standard-GPX 1.1 mit Wegpunkten/Beschreibungen, Routen und gegebenenfalls
importierten Tracks. Buchungscodes werden nicht in GPX geschrieben.
Die Tour-Datei enthält alle Etappen; die Etappendatei nur den gewählten Tag.
Kein direkter USB-/Garmin-Transfer und keine gerätespezifischen Erweiterungen:
Das Zumo kann Routen neu berechnen. Geräte-/Punktlimits und Verlauf vor der
Fahrt prüfen; ein echtes Zumo XT wurde nicht getestet.

Eine Kurviger-GPX wird zunächst mit Punktzahl, Segmenten und Kilometern
angezeigt. Nach Übernahme ersetzt sie Geometrie und Kilometer der Etappe,
nicht deren kuratierte Ziele, Beschreibungen, Unterkünfte oder Story.
Tracks werden gegenüber vereinfachten Routen bevorzugt. Die Distanz ist die
Haversine-Summe innerhalb der Segmente, ohne Verbindung über Segmentlücken,
ohne 1,35-Faktor und ohne Höhenkorrektur. Sie ist nur so genau wie die
gelieferten Stützpunkte, keine neue Straßenberechnung.

Die Karte zeigt importierte GPX-Geometrie und unabhängig davon die geplanten
Zielmarker. Spätere Änderungen an Zielen oder Unterkunfts-GPS ändern die Spur
nicht automatisch: Route bei Bedarf neu importieren. Für manuelle
Kilometeränderungen zuerst die GPX-Spur entfernen; der letzte Kilometerwert
bleibt dabei erhalten. Ankunftszeiten bleiben Schätzungen.

**Ziele-Pool → KML · Google MyMaps Import / Export** exportiert alle Pool-Ziele
oder importiert Punktmarkierungen nach Maps-Check und Bestätigung zusätzlich.
Name, Beschreibung und GPS werden übernommen; eigene Exporte erhalten
Kategorie, Aufenthaltsdauer und Wikipedia-Link als ExtendedData.
Fremde Punkte ohne diese Angaben erhalten „Sonstiges“ und 0 Minuten.
Linien/Polygone werden gemeldet und übersprungen; reine Geometrie-Dateien,
KMZ und NetworkLinks werden nicht importiert.

## A4-Roadbook / PDF

In Reise-Übersicht oder Etappen-Planer **A4-Roadbook drucken** öffnen und dann
**Jetzt drucken / als PDF speichern** wählen. Das A4-Hochformat enthält ein
Deckblatt mit Länder-Quickcheck und danach jede Etappe auf einer neuen Seite,
einschließlich Unterkunfts-/Buchungsdaten, Zeiten, Sonnenwarnung, Fähre und
Zieltabelle. Navigation und Bedienelemente werden nicht gedruckt.
Browser-Kopf-/Fußzeilen im Druckdialog bei Bedarf ausschalten.
Lange eigene Inhalte dürfen auf weitere Seiten fließen; sie werden nicht
abgeschnitten. PDF und Ausdruck enthalten private Buchungsinformationen.

## Hinweise zu Beispieldaten und Datensicherheit

Die vorhandene Reisevorlage bleibt unverändert. Daraus übernommene
Planungsthemen sind **nicht als aktuelle Reiseberatung verifiziert**.
Tarifpreise und Versicherungsangaben sind als ungeprüfte Angaben aus der
Vorlage gekennzeichnet (September 2026 / Tarifstand Mai 2026).
Insbesondere 12 €/MB, Mailboxkosten, SIM-Pakete, Mautpreise und die
Grüne-Karte-Nachweispflicht vor Abfahrt aktuell bestätigen. Die Vorlage ist
keine allgemeine HUK24-Deckungszusage. Eine Montenegro-Tourist-SIM enthält
nicht automatisch das gesamte Inlandsvolumen für jedes Westbalkan-Land.
Unterkünfte und Fährzeiten sind Beispiele,
keine Reservierungen oder bestätigten Fahrpläne.

IndexedDB gehört zum jeweiligen Browser und Ursprung (Protokoll, Host, Port).
Ein anderer Port oder Browser zeigt daher eine andere lokale Datenbank.
Privater Modus, Browserbereinigung, Speicherknappheit oder Geräteverlust können
Daten löschen. Dauerhafter Speicher wird nicht von jedem Browser gewährt und
ersetzt keine Backups. JSON-Dateien können später private Reise- und
Buchungsinformationen enthalten; sicher aufbewahren. Es gibt keine automatische
Synchronisation zwischen Laptop und Smartphone.

## GitHub Pages

Der Workflow `.github/workflows/deploy.yml` baut bei jedem Push auf `main`
mit Node.js 22 und `npm ci && npm run build` und deployt das Build-Artefakt
über die offiziellen Pages-Actions. Im Repository einmal unter
**Settings → Pages → Build and deployment → Source: GitHub Actions** wählen.
Ein tatsächlicher Remote-Deploy muss nach dem Push im eigenen Repository
ausgeführt werden.

`GITHUB_ACTIONS` aktiviert die Basis `/MotoRoadbook/`, sonst gilt `/`.
Manifest-ID, Start-URL, Scope und Icon-Pfade sind relativ; HTML-Icons verwenden
Vites `BASE_URL`. Bei einem anders benannten Repository muss die Basis
entsprechend angepasst werden. Es gibt keine History-Router-Unterseiten, die
eine serverseitige Rewrite-Regel benötigen.

Lokal lässt sich der Pages-Build inklusive Offline-Browsertest prüfen:

```powershell
$env:GITHUB_ACTIONS = 'true'
npm.cmd run test:e2e
Remove-Item Env:\GITHUB_ACTIONS
```

Anschließend für eine lokale Root-Vorschau ohne gesetztes `GITHUB_ACTIONS`
erneut bauen. Ein Wechsel zu GitHub Pages kopiert keine Browserdaten vom
bisherigen Ursprung; vorher JSON-Backup exportieren. Ein früher auf der Domain
mit Root-Scope installierter Service Worker kann weiterhin andere Projekte
beeinflussen; die neue Installation ist auf `/MotoRoadbook/` beschränkt.

## Sonnenuntergangs-Check

Ankunft = Abfahrtszeit + geschätzte Fahrzeit + **alle** Verweildauern der Etappe,
auf volle Minuten aufgerundet. Bei weniger als 30 Minuten verbleibendem
Tageslicht (auch exakt am oder nach dem Sonnenuntergang) wird gewarnt;
exakt 30 Minuten gelten als ausreichend. Eine Ankunft nach Mitternacht
wird mit Tagesversatz angezeigt und nicht in den vorherigen Tag zurückgerechnet.
Fehlende/ungültige Zeiten, Fahrparameter oder Stopps ergeben ausdrücklich
„Nicht berechenbar“, keine Entwarnung.

Die Beispielzeiten 18:45 (Bosnien) und 18:43 (Montenegro) stammen aus der
Vorlage für Ende September. Keine astronomische Berechnung oder Garantie:
Gelände, Wetter, Zeitzonenwechsel, Grenzen, Verkehr und Fährwarte-/Überfahrtszeit
sind nicht enthalten.

## Schriftgröße, Sonnen-Kontrast und Vorlesen

Das Barrierefreiheits-Symbol in der Kopfzeile öffnet **Anzeige &
Barrierefreiheit**. Normal / Groß / Extra groß setzen die Root-Schriftgröße
auf 16 / 18 / 20 px; die App-Typografie verwendet relative `rem`-Einheiten.
Hoher Kontrast ist mit hellem und dunklem Design kombinierbar.
Die Auswahl liegt nur im localStorage dieses Browsers, nicht im Reise-Backup.
Speicherfehler werden angezeigt; Änderungen gelten dann nur vorübergehend.

**Vorlesen** steht an Zielbeschreibungen, Roaming-Warnungen und dem
Polarsteps-Ergebnis bereit; derselbe Button stoppt die Wiedergabe.
Eine neue Wiedergabe beendet die vorherige, ein Ansichtswechsel stoppt sie.
Verwendet werden ausschließlich deutsche Systemstimmen mit `localService`,
keine Online-Stimmen. Eine geeignete Offline-Stimme muss auf dem Gerät
installiert sein. Fehlende Unterstützung/Stimmen werden erklärt; es gibt
keinen stillen Online-Fallback. Auf iPhones heißen die Optionen je nach
iOS-Version „Gesprochene Inhalte“ oder „Lesen & Sprechen“ unter Bedienungshilfen.
Die Browser-Tests simulieren Stimmen; die tatsächliche Audioausgabe hängt
vom Betriebssystem und Browser ab.

## Tour-Profil und Cover-Bild (Nano Banana)

In **Polarsteps-Story → Tour-Profil · Fahrer & Motorräder** lassen sich
Begrüßung, Verabschiedung und beide Fahrer-/Motorradbeschreibungen einschließlich
Koffern bearbeiten und pro Reise speichern. Die gewünschten Angaben für
Sandy und Mario sind vorbelegt. Das gespeicherte Profil wird automatisch in
Story- und Bild-Prompts übernommen; leere Begrüßung/Verabschiedung lassen diese
weg. Freiwillige Angaben im einzelnen Story-Entwurf ergänzen das Profil.

**Cover-Bild (Nano Banana)** nutzt die gewählte Etappe, dieselbe Highlight-Auswahl
wie der Story-Prompt und das gespeicherte Motorradprofil. WhatsApp Status
(9:16), Polarsteps Cover (16:9), Fotobuch (4:3) und Quadrat (1:1) stehen bereit.
Der detaillierte Bild-Prompt und „Bild-Prompt kopieren“ funktionieren offline
und ohne Key. Änderungen lösen niemals automatisch einen API-Abruf aus.

Mit eigenem Gemini-Key erscheint **Bild direkt generieren**. Erst nach
separater Bild-Zustimmung werden der sichtbare Prompt, Profil und ausgewählte
GPS-Orte an Google übertragen. Verwendet wird
`gemini-nano-banana-2.1:generateContent` mit `responseModalities: ["IMAGE"]`,
gewähltem `aspectRatio` und `imageSize: "1K"`. Internet und aktiviertes
Google Cloud Billing sind erforderlich. Richtwert ca. 3–4 Cent pro 1K-Bild,
zuzüglich möglicher Eingabekosten, Wechselkurs und Steuern; keine Kostengarantie.
Aktuelle Konditionen: [offizielle Modelldokumentation](https://aistudio.google.com/docs/models/gemini-nano-banana-2.1).

Das Ergebnis lässt sich als Bilddatei herunterladen. Die Vorschau liegt nur
im Arbeitsspeicher und ist **nicht im JSON-Backup**: vor Ansichts-/Etappenwechsel
herunterladen. Fehler (z. B. Billing, Modellzugriff, ungültige Bilddaten)
werden angezeigt; eine vorherige erfolgreiche Vorschau bleibt erhalten.
KI-Bilder sind Illustrationen, keine echten Reisefotos; Modelle, Farben und
Koffer vor Verwendung prüfen. Tests verwenden nur API-Mocks, keine bezahlten
Bildabrufe. Unter **Export / Backup → Hilfe für Mitfahrer** stehen einfache
iPhone-, Backup- und optionale Key-Anleitungen.

## Polarsteps-Story und optionale KI

1. Über den Tab „Polarsteps-Story“ oder direkt aus den Etappendetails öffnen.
2. Etappe und Stopps wählen, 1–2 echte Anekdoten und optional Motorrad/Mitfahrer
   ergänzen. Stil wählen: Magazin mit Humor (~220 Wörter), Fotobuch (~120 Wörter)
   oder Kurven-/Pässe-Report.
3. Der Prompt aktualisiert sich vollständig offline. Er enthält nur
   ausgewählte Stopps in Etappenreihenfolge, GPS und Hintergrundbeschreibungen.
   Die Zeitplanung verwendet weiterhin alle geplanten Stopps.
4. Prompt kopieren, extern verwenden oder den Text selbst schreiben.
   Titel und Artikel lassen sich bearbeiten. Der Zähler verwendet 180
   Wörter/Minute; „ideal“ bedeutet 180–260 Wörter (Magazin/Report) bzw.
   90–140 Wörter (Kurztext). Das ist eine Empfehlung, kein Polarsteps-Limit.
5. **Vor Etappen- oder Ansichtswechsel „Entwurf speichern“ wählen.**
   Auswahl, Stil, Anekdoten, freiwillige Angaben, Titel, Text und Speicherzeit
   liegen dann in `Stage.polarstepsDraft` und sind im JSON-Backup enthalten.
   „Für Polarsteps kopieren“ kopiert Titel und Text.

In den lokalen Einstellungen kann ein eigener Gemini-API-Key hinterlegt und
wieder entfernt werden. Er liegt **unverschlüsselt in localStorage**, nicht
im Quellcode, in Dexie oder im Backup. Nur auf vertrauenswürdigen Geräten
verwenden. Alle Anwendungen desselben Ursprungs können grundsätzlich darauf
zugreifen – auch andere Projekte auf derselben GitHub-Pages-Domain.
Key in Google AI Studio auf die benötigte API und Website einschränken.

Nur nach gesetzter Zustimmung und Klick auf „Text direkt mit KI generieren“
wird der sichtbare Prompt an Google übertragen. Keine automatische Übertragung,
keine Reservierungs-/Ticketnummern, keine allgemeine Reisenotiz und kein
KI-Cache im Service Worker. Keine vertraulichen Angaben in den Prompt aufnehmen.
Es gelten Googles Kosten-, Datenschutz- und Nutzungsbedingungen; Internet
ist erforderlich. Offline bleiben Prompt, Kopieren, Editor und Speichern nutzbar.

Verwendet wird der REST-Endpunkt `generateContent` mit dem laut
[Modelldokumentation](https://aistudio.google.com/docs/models/gemini-helium)
stabilen Modell `gemini-helium` und strukturierter Titel-/Text-Antwort.
Fehler, Blockierungen, leere/unvollständige Antworten und Zeitlimits werden
sichtbar gemeldet und überschreiben den bisherigen Artikel nicht.
Die Tests simulieren Gemini ausschließlich – es wird kein echter Key benutzt
und kein kostenpflichtiger KI-Aufruf durchgeführt.

## KI-Ideen, Karte und Perlenkette (Meilenstein 3A)

1. Im **Ziele-Pool → KI-Ideen importieren** den Master-Prompt kopieren und
   eigene Reiseideen ergänzen. Ein JSON-Array oder ein einzelner
   `json`-Markdown-Codeblock mit optionalem Begleittext wird akzeptiert.
   Zahlen und eindeutige numerische Zeichenketten mit Dezimalpunkt sind erlaubt.
   Ungültige Kategorien, GPS, Aufenthaltszeiten oder Wikipedia-Links blockieren
   den gesamten Import; keine Teilimporte oder ungeprüften KI-IDs.
2. Vorschau und **Maps-Check für jeden Ort** ansehen. Ein gültiger GPS-Wert
   garantiert nicht, dass die KI den richtigen Ort gefunden hat.
   Erst der Import-Button speichert alle Ziele gemeinsam in Dexie.
   Maps-Check steht danach in jeder Zielkarte weiter zur Verfügung.
3. Optional lässt sich mit dem unter Polarsteps gespeicherten Key ein eigener
   Freitext direkt strukturieren. Erst Zustimmung und Klick senden den
   sichtbaren Master-Prompt plus diesen Freitext an Gemini; keine Reise,
   Unterkünfte oder Buchungen. Auch dann folgt zuerst nur eine lokale Vorschau.
4. In **Perlenkette** Ziele auswählen, Start und optional ein anderes festes
   Ziel setzen. „Geografisch sortieren“ nutzt Nearest Neighbor und
   Haversine-Luftlinien; es garantiert weder ein globales Optimum noch die
   Befahrbarkeit. Hoch/Runter verschiebt die freien Zwischenpunkte.
5. Kilometer **oder** reine Fahrzeit als Tagesrichtwert wählen, dazu
   Durchschnittsgeschwindigkeit, Abfahrt und Sonnenuntergang/Puffer.
   „Automatisch in Tage schneiden“ setzt Grenzen nach Richtwert und Tageslicht.
   Manuelle Scheren zwischen Punkten setzen/entfernen zusätzliche Grenzen.
   Änderungen der Zielauswahl/Reihenfolge löschen Schnittmarken mit Hinweis;
   nach Richtwertänderungen bei Bedarf erneut automatisch schneiden.
6. Vorschau prüfen und **Als Etappen in Reise übernehmen** wählen. Bestehende
   Etappen samt Story-Entwürfen werden nur nach ausdrücklicher Bestätigung
   ersetzt. Zwischenzeitliche Etappenänderungen verhindern ein Überschreiben.
   Vorher ein JSON-Backup exportieren. Alte Unterkünfte und Buchungen sowie
   alle Ziele bleiben erhalten; neue Unterkünfte sind klar als ungebuchte
   Planungsplatzhalter gekennzeichnet.

**Schätzmodell:** Jede Verbindung ist Haversine × **1,35**, keine Straßenroute.
Wasser, Grenzen, Bergstraßen und tatsächliche Unterkunftswege fehlen.
Fahrzeit = Kilometer / Durchschnitt; Ankunft enthält zusätzlich Verweildauern.
Sonnenuntergang ist ein einziger manuell geprüfter Ortszeit-Richtwert für
alle Tage, keine astronomische Berechnung. Die Warnung unter 30 Minuten bleibt
auch bei einem kleineren Wunsch-Puffer aktiv.

Ein Schnitt **nach** Punkt B beendet den Tag bei B; die Verbindung B → C
gehört zum Folgetag. B wird dessen Start-Unterkunft, nicht erneut ein Besuch
mit Aufenthalt. Jeder Punkt und jede Verbindung werden insgesamt einmal
gezählt. Ein Schnitt direkt nach dem ersten Punkt kann einen 0-km-Tag erzeugen.
Eine zu lange Einzelverbindung bleibt mit Warnung bestehen; zusätzliche
Zwischenziele ermöglichen feinere Schnitte. Die neuen Tage beginnen am
Reisestart, erhalten fortlaufende Daten und **N+1 Platzhalter-Unterkünfte**:
Ende Tag N und Start Tag N+1 referenzieren exakt dieselbe Unterkunfts-ID.
Alles wird gemeinsam in einer Dexie-Transaktion gespeichert.

**Bearbeiten und Löschen:** Zieländerungen verändern nicht automatisch
gespeicherte Etappen-Distanzen. Das Löschen eines Ziels bereinigt
Etappen-Zuordnungen, Story-Auswahlen und Perlenkette; bereits geschriebene
Story-Texte bleiben als Erinnerungen erhalten. Distanzen, Unterkunftszuordnung
und bestehende Texte anschließend prüfen. Das Löschen einer Etappe entfernt
ihren Story-Entwurf, nicht Ziele oder Buchungen, und nummeriert andere Tage
nicht um. Ein manuell erweiterter Reisezeitraum wird nicht automatisch verkürzt.

**Karten und Datenschutz:** Leaflet und sein CSS werden lokal gebündelt und
vom Service Worker vorgehalten. OSM-Kacheln werden nur online geladen,
nicht vom Service Worker zwischengespeichert oder massenhaft heruntergeladen.
Beim Online-Öffnen einer Karte erhält standardmäßig `tile.openstreetmap.de`,
nach bewusster Sprachumschaltung alternativ `tile.openstreetmap.org`, die
IP-Adresse und angefragte Kartenausschnitte. Der Wechsel lädt Kacheln des
gewählten Anbieters; in der Offline-Skizze wird keiner angefragt. Attribution,
[Hinweise des deutschen Kartenanbieters](https://www.openstreetmap.de/karte/)
und die
[OSM-Kachelnutzungsregeln](https://operations.osmfoundation.org/policies/tiles/)
beachten. Ohne Netz oder bei Kachelfehlern erscheint:
**„Kartenkacheln nur online – Reihenfolge & Koordinaten bleiben offline verfügbar“**.
Marker, Popups, Linie und die danebenstehende Koordinatenliste funktionieren
trotzdem. Alle generierten Maps-Check-Links öffnen Google Maps erst nach
Klick und enthalten `hl=de` für die deutsche Sprachvorgabe.

Unit-Tests decken Parser, Haversine/1,35-Faktor, Endpunkte, Sortierung,
Schnittgrenzen, Aufenthalte, Warnungen und atomare Datenoperationen ab.
Die Edge-Browsertests prüfen zusätzlich Import → Karte/Kachelfehler →
Sortieren/Schneiden → bestätigte Etappenübernahme → CRUD → Offline-Neustart,
sowie 320-/390-/1280-Pixel-Layouts. OSM und Gemini werden dabei simuliert;
keine echten API-Keys, bezahlten KI-Aufrufe oder Karten-Downloads.
