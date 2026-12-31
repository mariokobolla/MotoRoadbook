import type { Routepoint } from '../types/tour'
import { roadSurfaceClass, roadSurfaceLabels, roadSurfaceWarning } from '../lib/roadSurface'

export function RoadSurfaceBadge({ point }: { point: Pick<Routepoint, 'roadSurface' | 'roadConditionNote' | 'sourceUrl' | 'sourceYear'> }) {
  const surface = point.roadSurface ?? 'unknown'
  const warning = roadSurfaceWarning(point)
  return <span className={`road-surface ${roadSurfaceClass(surface)}`}>
    {roadSurfaceLabels[surface]}
    {point.roadConditionNote && <span className="road-surface-note"> · {point.roadConditionNote}</span>}
    {point.sourceUrl && <> · <a href={point.sourceUrl} target="_blank" rel="noopener noreferrer">Quelle</a></>}
    {warning && <strong className="road-surface-stale"> · {warning}</strong>}
  </span>
}
