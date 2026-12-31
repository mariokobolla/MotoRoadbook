import type { Routepoint } from '../types/tour'
import { roadSurfaceClass, roadSurfaceLabels, roadSurfaceWarning } from '../lib/roadSurface'

export function RoadSurfaceBadge({ point, variant = 'badge' }: { point: Pick<Routepoint, 'roadSurface' | 'roadConditionNote' | 'sourceUrl' | 'sourceYear'>; variant?: 'badge' | 'dot' }) {
  const surface = point.roadSurface ?? 'unknown'
  const warning = roadSurfaceWarning(point)
  if (variant === 'dot') {
    const description = [roadSurfaceLabels[surface], point.roadConditionNote, warning].filter(Boolean).join(' · ')
    return <span className={`road-surface-dot ${roadSurfaceClass(surface)}`} role="img" aria-label={description} title={description} />
  }
  return <span className={`road-surface ${roadSurfaceClass(surface)}`}>
    {roadSurfaceLabels[surface]}
    {point.roadConditionNote && <span className="road-surface-note"> · {point.roadConditionNote}</span>}
    {point.sourceUrl && <> · <a href={point.sourceUrl} target="_blank" rel="noopener noreferrer">Quelle</a></>}
    {warning && <strong className="road-surface-stale"> · {warning}</strong>}
  </span>
}
