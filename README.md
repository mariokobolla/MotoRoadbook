# MotoRoadbook

Offline-fähige Motorrad-Reiseplanung mit React, TypeScript, Vite, Tailwind CSS,
Lucide und Dexie (IndexedDB). Kein Backend, kein Konto und keine externen Fonts.
Leaflet lädt in Kartenansichten online OpenStreetMap-Kacheln; Planung und
Koordinaten bleiben offline nutzbar.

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
   Navigation, Reise, Etappen, Ziele, KI-JSON-Import, Perlenkette,
   Etappen-Schneider, Länderinfos, Notizen und Export funktionieren weiterhin.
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

**Offline-Grenze:** Es gibt keine Offline-Kartenkacheln, Navigation
oder heruntergeladenen Webseiten. Marker, Verbindungslinie und Zielreihenfolge
werden weiterhin aus lokalen Daten gezeichnet. Google Maps, Wikipedia, Kurviger,
Buchungsseiten und das Auswärtige Amt öffnen extern und benötigen Internet.
Die eigenen Beschreibungen, Links und GPS-Koordinaten bleiben lokal lesbar.

## Struktur

```text
src/
  types/tour.ts              Reisedaten und Beziehungen
  db/database.ts            Dexie-Schema V2, Migration, Backup-Snapshot
  db/seed.ts                Balkan-Beispielreise und Sonnenzeit-Richtwerte
  db/countries.ts           Balkan-/Baltikum-/Transit-Referenzkatalog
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
  test/e2e/offline.spec.ts   Offline-Neustart, Story, Export und KI-Mock
  components/TravelViews.tsx Ansichten und wiederverwendbare Reisekarten
  components/PolarstepsStory.tsx Story-Editor und lokale KI-Einstellungen
  components/RouteMap.tsx    Wiederverwendbare Leaflet-/OpenStreetMap-Karte
  components/IdeaImporter.tsx JSON-Vorschau und optionaler KI-Ideenabruf
  components/RoutepointForm.tsx Ziele anlegen und bearbeiten
  components/StageForm.tsx   Etappen anlegen und bearbeiten
  components/PearlChain.tsx  Geografisches Ordnen und Etappen-Schneider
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
Indizes notwendig; Dexie bleibt verlustfrei auf **Version 2**. Vor einem
Ansichtswechsel „Perlenkette speichern“ wählen. Die Übernahme als Etappen
speichert die Perlenkette ebenfalls und erweitert den Reisezeitraum bei Bedarf.

## Funktionsumfang

- Reise-Übersicht mit sieben Tagesetappen, drei Ländern und neun Zielen
- Etappendetails einschließlich Rundtour, Fähre und Ruhetag
- Durchsuchbarer Ziele-Pool mit Kategorien und Etappenzuordnung
- Länderinfos mit antippbaren Notrufnummern
- Lokal bearbeitbare und explizit speicherbare Reisenotizen
- Vollständiger JSON-Export aller Tabellen mit Schema-Version und Exportzeit
- Anfrage für dauerhaften Browserspeicher
- Responsive Navigation, große Touch-Ziele, Light-/Dark-Umschalter
- Referenzinfos für Balkan, Transit und Baltikum, mit WZ3-/Versicherungshinweisen
- Sonnenuntergangs-Check mit mindestens 30 Minuten empfohlenem Tageslicht-Puffer
- Polarsteps-Story: Offline-Prompt, Editor, Entwurfsspeicherung und Kopierbuttons
- Optionaler Gemini-Direktabruf nach ausdrücklicher Zustimmung
- KI-Ideen-Import mit Markdown-Codeblock-Unterstützung, Vorschau und Maps-Check
- Ziele und Etappen lokal anlegen, bearbeiten und nach Bestätigung löschen
- Nummerierte Leaflet-Karten mit Popups und geordneter Verbindungslinie
- Perlenkette mit freier Zielauswahl, festen Endpunkten und Hoch-/Runter-Steuerung
- Nearest-Neighbor-Sortierung und automatischer / manueller Etappen-Schneider

Formulare zum Anlegen/Bearbeiten von Reisen selbst, Backup-Import,
GPX-Export und echte Routenberechnung gehören noch nicht zu diesem Schritt.
Ein JSON-Backup lässt sich derzeit exportieren, aber noch nicht über die App
wiederherstellen.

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
Beim Öffnen einer Karte erhält `tile.openstreetmap.org` die IP-Adresse und
angefragte Kartenausschnitte; Attribution und
[OSM-Kachelnutzungsregeln](https://operations.osmfoundation.org/policies/tiles/)
beachten. Ohne Netz oder bei Kachelfehlern erscheint:
**„Kartenkacheln nur online – Reihenfolge & Koordinaten bleiben offline verfügbar“**.
Marker, Popups, Linie und die danebenstehende Koordinatenliste funktionieren
trotzdem. Maps-Check öffnet Google Maps erst nach Klick.

Unit-Tests decken Parser, Haversine/1,35-Faktor, Endpunkte, Sortierung,
Schnittgrenzen, Aufenthalte, Warnungen und atomare Datenoperationen ab.
Die Edge-Browsertests prüfen zusätzlich Import → Karte/Kachelfehler →
Sortieren/Schneiden → bestätigte Etappenübernahme → CRUD → Offline-Neustart,
sowie 320-/390-/1280-Pixel-Layouts. OSM und Gemini werden dabei simuliert;
keine echten API-Keys, bezahlten KI-Aufrufe oder Karten-Downloads.
