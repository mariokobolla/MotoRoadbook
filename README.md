# MotoRoadbook

Offline-fähige Motorrad-Reiseplanung mit React, TypeScript, Vite, Tailwind CSS,
Lucide und Dexie (IndexedDB). Kein Backend, kein Konto, keine externen Fonts
oder Karten-Requests beim Öffnen.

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

1. `npm.cmd run build` und `npm.cmd run preview` ausführen.
2. Die Vorschau einmal online vollständig öffnen. Auf den Hinweis
   **„Deine App ist jetzt offline verfügbar“** warten.
3. Im Browser den Offline-Modus aktivieren und die Seite neu laden:
   Navigation, Reise, Etappen, Ziele, Länderinfos, Notizen und Export
   funktionieren weiterhin.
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

**Offline-Grenze:** Es gibt in diesem Schritt keine Offline-Karten, Navigation
oder heruntergeladenen Webseiten. Google Maps, Wikipedia, Kurviger,
Buchungsseiten und das Auswärtige Amt öffnen extern und benötigen Internet.
Die eigenen Beschreibungen, Links und GPS-Koordinaten bleiben lokal lesbar.

## Struktur

```text
src/
  types/tour.ts              Reisedaten und Beziehungen
  db/database.ts            Dexie-Schema, Erstbefüllung, Backup-Snapshot
  db/seed.ts                Fiktive Balkan-Beispielreise
  db/database.test.ts        Erstbefüllung, Persistenz und Export
  lib/format.ts             Kalenderdatum, Fahrzeit und Zielreihenfolge
  lib/format.test.ts         Planungsberechnungen und Sortierung
  test/e2e/offline.spec.ts   Offline-Neustart im echten Browser
  components/TravelViews.tsx Ansichten und wiederverwendbare Reisekarten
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

Daten verwenden lokale Kalenderdaten (`YYYY-MM-DD`) und lokale Uhrzeiten
(`HH:mm`) statt UTC-Zeitstempeln. Fährdaten und Buchungsangaben sind optional,
damit Ideen ohne fertige Reservierung erfasst werden können.
Fahrzeiten sind Schätzungen aus Distanz und Durchschnittsgeschwindigkeit,
ohne Aufenthalte, Grenzen oder Fährüberfahrten.

Die Datenbank `MotoRoadbook` hat fünf Tabellen:
`trips`, `countryInfos`, `stages`, `accommodations`, `routepoints`.
Die Beispielreise wird nur beim erstmaligen Anlegen der Datenbank in einer
Transaktion eingefügt, nicht bei jedem App-Start. Änderungen und geleerte
Tabellen werden beim Neustart nicht überschrieben.

## Umfang dieses ersten Schritts

- Reise-Übersicht mit sieben Tagesetappen, drei Ländern und neun Zielen
- Etappendetails einschließlich Rundtour, Fähre und Ruhetag
- Durchsuchbarer Ziele-Pool mit Kategorien und Etappenzuordnung
- Länderinfos mit antippbaren Notrufnummern
- Lokal bearbeitbare und explizit speicherbare Reisenotizen
- Vollständiger JSON-Export aller Tabellen mit Schema-Version und Exportzeit
- Anfrage für dauerhaften Browserspeicher
- Responsive Navigation, große Touch-Ziele, Light-/Dark-Umschalter

Formulare zum Anlegen/Bearbeiten von Reisen, Etappen und Zielen, Backup-Import,
GPX-Export und echte Routenberechnung gehören noch nicht zu diesem Schritt.
Ein JSON-Backup lässt sich derzeit exportieren, aber noch nicht über die App
wiederherstellen.

## Hinweise zu Beispieldaten und Datensicherheit

Die vorhandene Reisevorlage bleibt unverändert. Daraus übernommene
Planungsthemen sind **nicht als aktuelle Reiseberatung verifiziert**.
Tarifpreise und pauschale Versicherungsaussagen wurden bewusst nicht als
verlässliche Fakten übernommen. Unterkünfte und Fährzeiten sind Beispiele,
keine Reservierungen oder bestätigten Fahrpläne.

IndexedDB gehört zum jeweiligen Browser und Ursprung (Protokoll, Host, Port).
Ein anderer Port oder Browser zeigt daher eine andere lokale Datenbank.
Privater Modus, Browserbereinigung, Speicherknappheit oder Geräteverlust können
Daten löschen. Dauerhafter Speicher wird nicht von jedem Browser gewährt und
ersetzt keine Backups. JSON-Dateien können später private Reise- und
Buchungsinformationen enthalten; sicher aufbewahren. Es gibt keine automatische
Synchronisation zwischen Laptop und Smartphone.
