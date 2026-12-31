import { fileStem } from './files'

export const ARCHIVE_FOLDER = 'MotoRoadbook-Archiv'
export const TRIP_FOLDER_NAMES = [
  '_Varianten',
  '01_Recherche',
  '02_GPX_Kurviger_Zumo',
  '03_Buchungen_Dokumente',
  '04_Roadbook_A4',
  '05_Polarsteps_Cover',
] as const

export function sanitizeFolderName(name: string) {
  if (!name.trim()) return 'Reise'
  const cleaned = fileStem(name)
    .replace(/[. ]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^(con|prn|aux|nul|com[1-9]|lpt[1-9])($|\.)/i, 'reise-$1$2')
  return cleaned || 'Reise'
}

export function getFolderStructure(tripName: string) {
  return {
    archive: ARCHIVE_FOLDER,
    backup: '00_Vollbackups',
    trip: sanitizeFolderName(tripName),
    tripFolders: TRIP_FOLDER_NAMES,
  }
}

interface DirectoryHandleLike {
  getDirectoryHandle(name: string, options?: { create?: boolean }): Promise<DirectoryHandleLike>
}

type DirectoryPickerWindow = Window & {
  showDirectoryPicker?: () => Promise<DirectoryHandleLike>
}

export function canCreateFoldersInBrowser() {
  return typeof (window as DirectoryPickerWindow).showDirectoryPicker === 'function'
}

export async function createOneDriveFolders(tripName: string) {
  const picker = (window as DirectoryPickerWindow).showDirectoryPicker
  if (!picker) throw new Error('Dieser Browser unterstützt keine Ordnerauswahl. Bitte den PowerShell-Befehl verwenden.')
  const base = await picker.call(window)
  const structure = getFolderStructure(tripName)
  const archive = await base.getDirectoryHandle(structure.archive, { create: true })
  await archive.getDirectoryHandle(structure.backup, { create: true })
  const trip = await archive.getDirectoryHandle(structure.trip, { create: true })
  for (const folder of structure.tripFolders) await trip.getDirectoryHandle(folder, { create: true })
  return structure
}

export function buildPowerShellFolderCommand(tripName: string) {
  const structure = getFolderStructure(tripName)
  const quote = (value: string) => `'${value.replace(/'/g, "''")}'`
  return `$archive = Join-Path (Get-Location) ${quote(structure.archive)}\n$trip = Join-Path $archive ${quote(structure.trip)}\nNew-Item -ItemType Directory -Path $archive -Force | Out-Null\nNew-Item -ItemType Directory -Path (Join-Path $archive ${quote(structure.backup)}) -Force | Out-Null\nNew-Item -ItemType Directory -Path $trip -Force | Out-Null\n${structure.tripFolders.map((folder) => `New-Item -ItemType Directory -Path (Join-Path $trip ${quote(folder)}) -Force | Out-Null`).join('\n')}`
}
