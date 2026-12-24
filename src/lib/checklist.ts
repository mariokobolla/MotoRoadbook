import type { ChecklistContext, ChecklistGroup, ChecklistItem, ChecklistPhase } from '../types/tour'

export const checklistGroups: Record<ChecklistGroup, string> = {
  moto_check: 'Motorrad-Check', documents: 'Dokumente & Finanzen', tech: 'Technik',
  clothing: 'Bekleidung', camping: 'Camping', hygiene: 'Hygiene & Gesundheit', food: 'Essen & Trinken', other: 'Sonstiges',
}
export const checklistPhases: Record<ChecklistPhase, string> = { weeks_before: 'Wochen vorher', days_before: 'Tage vorher', departure_day: 'Abreisetag' }
export const checklistContexts: Record<ChecklistContext, string> = { always: 'Immer', camping: 'Camping', ferry: 'Fähre', non_eu: 'Nicht-EU' }
export interface ChecklistFilters {
  phase: ChecklistPhase | 'all'
  group: ChecklistGroup | 'all'
  context: ChecklistContext | 'all'
  hideCamping: boolean
}
export function filterChecklist(items: readonly ChecklistItem[], filters: ChecklistFilters) {
  return items.filter((item) =>
    (filters.phase === 'all' || item.phase === filters.phase) &&
    (filters.group === 'all' || item.group === filters.group) &&
    (filters.context === 'all' || item.context === filters.context) &&
    (!filters.hideCamping || (item.context !== 'camping' && item.group !== 'camping')),
  )
}
