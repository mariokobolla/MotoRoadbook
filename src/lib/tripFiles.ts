import type { RoadbookTripFile } from '../db/backup'
import { fileStem } from './files'

function slug(value: string) {
  const normalized = value.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/ß/g, 'ss')
  return fileStem(normalized.toLowerCase()).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'tour'
}

export function tripFileName(file: RoadbookTripFile) {
  const date = file.exportedAt.slice(0, 10)
  const message = file.commitMessage ? `_${slug(file.commitMessage)}` : ''
  return `${slug(file.tripName)}_v${file.version}${message}_${date}.json`
}
