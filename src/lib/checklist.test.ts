import { describe, expect, it } from 'vitest'
import { filterChecklist, type ChecklistFilters } from './checklist'
import type { ChecklistItem } from '../types/tour'

const filters: ChecklistFilters = { phase: 'all', group: 'all', context: 'all', hideCamping: false }
const items: ChecklistItem[] = [
  { id: 'bank', tripId: 'trip', title: 'Bank', group: 'documents', phase: 'weeks_before', context: 'always', checked: true },
  { id: 'insurance', tripId: 'trip', title: 'Versicherung', group: 'documents', phase: 'weeks_before', context: 'non_eu', checked: false },
  { id: 'tent', tripId: 'trip', title: 'Zelt', group: 'camping', phase: 'days_before', context: 'camping', checked: false },
  { id: 'lamp', tripId: 'trip', title: 'Lampe', group: 'tech', phase: 'days_before', context: 'camping', checked: false },
  { id: 'stove', tripId: 'trip', title: 'Kocher', group: 'camping', phase: 'days_before', context: 'always', checked: false },
  { id: 'ferry', tripId: 'trip', title: 'Ticket', group: 'documents', phase: 'departure_day', context: 'ferry', checked: false },
]
describe('checklist filters', () => {
  it('combines phase, group and exact context without changing original checks or order', () => {
    expect(filterChecklist(items, filters)).toEqual(items)
    expect(filterChecklist(items, { ...filters, phase: 'weeks_before', group: 'documents', context: 'non_eu' }).map((item) => item.id)).toEqual(['insurance'])
    expect(filterChecklist(items, { ...filters, phase: 'departure_day', context: 'ferry' }).map((item) => item.id)).toEqual(['ferry'])
    expect(filterChecklist(items, { ...filters, phase: 'days_before', group: 'documents' })).toEqual([])
    expect(items[0]?.checked).toBe(true)
  })
  it('hides both camping-context and camping-group items for hotel travel, without deleting anything', () => {
    expect(filterChecklist(items, { ...filters, hideCamping: true }).map((item) => item.id)).toEqual(['bank', 'insurance', 'ferry'])
    expect(filterChecklist(items, { ...filters, hideCamping: true, context: 'camping' })).toEqual([])
    expect(items).toHaveLength(6)
    expect(filterChecklist([], filters)).toEqual([])
  })
})
