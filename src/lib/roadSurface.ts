import type { Routepoint } from '../types/tour'

export const roadSurfaceLabels: Record<NonNullable<Routepoint['roadSurface']>, string> = {
  asphalt: 'Asphalt',
  mixed: 'Gemischt / schlecht',
  gravel: 'Schotter / Offroad – Warnung!',
  unknown: 'Belag unbekannt',
}

export function roadSurfaceWarning(point: Pick<Routepoint, 'roadSurface' | 'sourceYear'>, currentYear = new Date().getFullYear()) {
  return point.sourceYear !== undefined && currentYear - point.sourceYear >= 3
    ? `Quelle von ${point.sourceYear} – Belag vor der Reise erneut prüfen.`
    : undefined
}

export function roadSurfaceClass(surface: Routepoint['roadSurface']) {
  return surface === 'asphalt' ? 'road-surface-asphalt'
    : surface === 'mixed' ? 'road-surface-mixed'
      : surface === 'gravel' ? 'road-surface-gravel'
        : 'road-surface-unknown'
}
