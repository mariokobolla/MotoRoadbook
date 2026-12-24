import type { ChecklistItem } from '../types/tour'

type Template = Omit<ChecklistItem, 'id' | 'tripId' | 'checked'> & { key: string }
const templates: readonly Template[] = [
  { key: 'health', title: 'Impfungen und Reiseapotheke prüfen', group: 'hygiene', phase: 'weeks_before', context: 'always', note: 'Reisezielbezogene Beratung und persönliche Medikamente rechtzeitig organisieren.' },
  { key: 'bank', title: 'Kreditkarten-Länderfreigabe / Geo-Blocking bei der Bank prüfen', group: 'documents', phase: 'weeks_before', context: 'always', note: 'Reiseländer freigeben lassen, Limits / Gültigkeit und zweite Zahlungsmöglichkeit prüfen.' },
  { key: 'green-card', title: 'Grüne Versicherungskarte prüfen und 2× drucken', group: 'documents', phase: 'weeks_before', context: 'non_eu', note: 'Deckung, gestrichene Länderkürzel und örtliche Grenzversicherung prüfen; für Kosovo nicht auf Grüne Karte verlassen.' },
  { key: 'service', title: 'Motorrad-Inspektion organisieren', group: 'moto_check', phase: 'weeks_before', context: 'always' },
  { key: 'tires', title: 'Reifenprofil mit Reifenprofilmesser prüfen', group: 'moto_check', phase: 'weeks_before', context: 'always', note: 'Restlaufleistung für die ganze Tour, Schäden und örtliche Mindestanforderungen prüfen.' },
  { key: 'insurance', title: 'Auslandskrankenversicherung und ADAC / Schutzbrief prüfen', group: 'documents', phase: 'weeks_before', context: 'always' },
  { key: 'entry', title: 'Einreise, Passgültigkeit und Fahrzeugdokumente prüfen', group: 'documents', phase: 'weeks_before', context: 'non_eu' },
  { key: 'ferry-booking', title: 'Fährbuchung, Check-in und Fahrzeugmaße bestätigen', group: 'documents', phase: 'weeks_before', context: 'ferry' },
  { key: 'pressure', title: 'Reifen-Luftdruck kalt prüfen', group: 'moto_check', phase: 'days_before', context: 'always', note: 'Herstellerangaben für Beladung / Mitfahrer beachten.' },
  { key: 'suspension', title: 'Fahrwerk auf Beladung einstellen', group: 'moto_check', phase: 'days_before', context: 'always' },
  { key: 'luggage', title: 'Spanngurte und Kofferschrauben prüfen', group: 'moto_check', phase: 'days_before', context: 'always' },
  { key: 'brakes', title: 'Bremsen, Licht, Flüssigkeiten und Antrieb prüfen', group: 'moto_check', phase: 'days_before', context: 'always', note: 'Nur Arbeiten nach eigener Qualifikation / Handbuch; sicherheitsrelevante Mängel fachgerecht beheben lassen.' },
  { key: 'updates', title: 'Navigerät und App-Updates durchführen', group: 'tech', phase: 'days_before', context: 'always', note: 'Offline-Start, Karten und Route vor Abreise ohne Netz testen.' },
  { key: 'batteries', title: 'Akkus laden und Speicherkarten sichern / leeren', group: 'tech', phase: 'days_before', context: 'always', note: 'Dateien erst nach geprüftem Backup löschen.' },
  { key: 'cables', title: 'Ladekabel, Ladegeräte und Powerbank packen', group: 'tech', phase: 'days_before', context: 'always' },
  { key: 'roadbook', title: 'Roadbook A4 drucken und JSON-Backup sichern', group: 'documents', phase: 'days_before', context: 'always' },
  { key: 'clothing', title: 'Motorradbekleidung, Helm, Stiefel und Handschuhe packen', group: 'clothing', phase: 'days_before', context: 'always' },
  { key: 'rain', title: 'Regenzeug, warme Schichten und Wechselwäsche packen', group: 'clothing', phase: 'days_before', context: 'always' },
  { key: 'toolkit', title: 'Bordwerkzeug und passende Schlüssel packen', group: 'moto_check', phase: 'days_before', context: 'always' },
  { key: 'tape', title: 'Kabelbinder und Panzertape packen', group: 'moto_check', phase: 'days_before', context: 'always' },
  { key: 'puncture', title: 'Pannenset und Luftpumpe packen', group: 'moto_check', phase: 'days_before', context: 'always', note: 'Eignung für Reifen / Schläuche und sichere Anwendung vorher prüfen.' },
  { key: 'spare-key', title: 'Ersatzschlüssel getrennt unterbringen', group: 'moto_check', phase: 'days_before', context: 'always' },
  { key: 'washbag', title: 'Kulturbeutel, Sonnenschutz und Medikamente packen', group: 'hygiene', phase: 'days_before', context: 'always' },
  { key: 'tent', title: 'Zelt, Heringe und Unterlage packen', group: 'camping', phase: 'days_before', context: 'camping' },
  { key: 'sleep', title: 'Schlafsack und Isomatte packen', group: 'camping', phase: 'days_before', context: 'camping' },
  { key: 'stove', title: 'Gasbrenner und geeigneten Brennstoff packen', group: 'camping', phase: 'days_before', context: 'camping', note: 'Transportregeln von Fähre / Betreiber prüfen. Niemals im Zelt oder geschlossenen Raum betreiben.' },
  { key: 'coffee', title: 'Espressokocher, Kaffee und Geschirr packen', group: 'camping', phase: 'days_before', context: 'camping' },
  { key: 'torch', title: 'Stirnlampe und Camping-Kleinteile packen', group: 'camping', phase: 'days_before', context: 'camping' },
  { key: 'ferry-bag', title: 'Übernachtungstasche und Fährtickets griffbereit packen', group: 'other', phase: 'days_before', context: 'ferry' },
  { key: 'polarsteps', title: 'Polarsteps starten', group: 'tech', phase: 'departure_day', context: 'always' },
  { key: 'roaming', title: 'Datenroaming und Mailbox-Einstellung am Handy prüfen', group: 'tech', phase: 'departure_day', context: 'always', note: 'Nicht-EU-Netze und Grenznähe beachten; Tour-Wächter ersetzt keine Tarifprüfung.' },
  { key: 'water', title: '0,5 L Trinkwasser und Snacks griffbereit verstauen', group: 'food', phase: 'departure_day', context: 'always', note: 'Nur griffbereite Mindestreserve; tatsächlichen Bedarf an Strecke und Wetter anpassen.' },
  { key: 'papers', title: 'Fahrzeugpapiere, Pass, Führerschein und Bargeld einstecken', group: 'documents', phase: 'departure_day', context: 'always' },
  { key: 'walkaround', title: 'Letzten Rundgang und Gepäck-Sitzkontrolle machen', group: 'moto_check', phase: 'departure_day', context: 'always' },
]

export function standardChecklist(tripId: string): ChecklistItem[] {
  return templates.map(({ key, ...item }) => ({ ...item, id: `checklist:${tripId}:${key}`, tripId, checked: false }))
}
