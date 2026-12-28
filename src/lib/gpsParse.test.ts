import { describe, expect, it } from 'vitest'
import { coordinateInputError, parseCoordinateInput, SHORT_MAPS_LINK_GUIDANCE } from './gpsParse'

describe('smart GPS input', () => {
  it('accepts precise signed decimal pairs with clipboard separators without rounding', () => {
    for (const input of ['42.70009806979638, 22.32701192904902', ' 42.70009806979638 ; 22.32701192904902 ', '42.70009806979638\n22.32701192904902', '42.70009806979638  22.32701192904902']) {
      expect(parseCoordinateInput(input), input).toEqual({ lat: 42.70009806979638, lon: 22.32701192904902 })
    }
    expect(parseCoordinateInput('-90; +180')).toEqual({ lat: -90, lon: 180 })
    expect(parseCoordinateInput('90,-180')).toEqual({ lat: 90, lon: -180 })
    expect(parseCoordinateInput('0,0')).toEqual({ lat: 0, lon: 0 })
    expect(parseCoordinateInput('-.5\t+.25')).toEqual({ lat: -0.5, lon: 0.25 })
    expect(parseCoordinateInput('43,3332116, 17,8125916')).toEqual({ lat: 43.3332116, lon: 17.8125916 })
  })
  it('extracts Maps query / q coordinates, encoded pairs and viewport positions without confusing zoom with longitude', () => {
    for (const input of [
      'https://www.google.com/maps/@42.7,22.3,16z',
      'https://www.google.de/maps/place/See/@42.7,22.3,1500m/data=!3m1',
      'https://www.google.com/maps/search/?api=1&query=42.7%2C%2022.3&hl=de',
      'https://maps.google.com/maps?q=42.7,22.3&z=16',
      'www.google.com/maps?query=42.7;22.3',
      'https://www.google.co.uk/maps/@42.7,22.3/',
    ]) expect(parseCoordinateInput(input), input).toEqual({ lat: 42.7, lon: 22.3 })
    expect(parseCoordinateInput('https://www.google.com/maps/@40,20,10z?query=-42.7,-22.3')).toEqual({ lat: -42.7, lon: -22.3 })
  })
  it('rejects invalid ranges, ambiguous decimals, extra values, malformed / unrelated URLs and unresolved short links', () => {
    for (const input of [
      '', ' ', '91,22', '-90.01,0', '0,180.001', '0,-181', 'NaN,17', 'Infinity,0', '1e2,1',
      '42,7,22,3,10', '42.7,,22.3', '42.7', '42.7,22.3,10', 'Text 42.7,22.3', '42.7° N,22.3° E',
      'https://www.google.com/maps/@91,22,16z', 'https://www.google.com/maps?query=42,181',
      'https://www.google.com/maps/@42,22oops', 'https://www.google.com/maps/%GG/@42,22',
      'https://www.google.com/maps?query=See', 'https://maps.app.goo.gl/example',
      'https://evil.example/maps/@42,22', 'https://www.google.com.evil.example/maps?query=42,22',
      'https://www.google.com/search?query=42,22', 'javascript:42,22',
    ]) expect(parseCoordinateInput(input), input).toBeNull()
    expect(coordinateInputError('https://maps.app.goo.gl/example')).toBe(SHORT_MAPS_LINK_GUIDANCE)
    expect(coordinateInputError('https://goo.gl/maps/example')).toBe(SHORT_MAPS_LINK_GUIDANCE)
  })
})
