export function parseDrivingDuration(input: string) {
  if (!/^\d{1,3}:[0-5]\d$/.test(input.trim())) throw new Error('Kurviger-Fahrzeit im Format HH:MM eingeben, z. B. 05:20.')
  const [hours, minutes] = input.trim().split(':').map(Number)
  const total = hours! * 60 + minutes!
  if (total <= 0) throw new Error('Die Kurviger-Fahrzeit muss größer als 00:00 sein.')
  return total
}

export function averageSpeedFromDuration(distanceKm: number, duration: string) {
  const minutes = parseDrivingDuration(duration)
  if (!Number.isFinite(distanceKm) || distanceKm <= 0) throw new Error('Für die Fahrzeit-Berechnung wird eine positive Distanz benötigt.')
  const speed = distanceKm / minutes * 60
  if (!Number.isFinite(speed) || speed <= 0) throw new Error('Aus Distanz und Fahrzeit konnte keine gültige Geschwindigkeit berechnet werden.')
  return speed
}
