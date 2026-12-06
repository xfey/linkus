import type { GeoPoint } from '../../../shared/contracts';

const a = 6378245;
const eccentricitySquared = 0.006693421622965943;
const radians = Math.PI / 180;

// GCJ-02 is only applied within its customary mainland bounding box.
const outsideChina = ({ lng, lat }: GeoPoint) => lng < 72.004 || lng > 137.8347 || lat < 0.8293 || lat > 55.8271;

/** Storage and all public map callbacks remain WGS84. Never round inside a transform. */
export function wgs84ToGcj02(point: GeoPoint): GeoPoint {
  if (outsideChina(point)) return { ...point };
  const x = point.lng - 105, y = point.lat - 35;
  const wave = (20 * Math.sin(6 * x * Math.PI) + 20 * Math.sin(2 * x * Math.PI)) * 2 / 3;
  let dLat = -100 + 2 * x + 3 * y + 0.2 * y * y + 0.1 * x * y + 0.2 * Math.sqrt(Math.abs(x)) + wave;
  dLat += (20 * Math.sin(y * Math.PI) + 40 * Math.sin(y / 3 * Math.PI)) * 2 / 3;
  dLat += (160 * Math.sin(y / 12 * Math.PI) + 320 * Math.sin(y * Math.PI / 30)) * 2 / 3;
  let dLng = 300 + x + 2 * y + 0.1 * x * x + 0.1 * x * y + 0.1 * Math.sqrt(Math.abs(x)) + wave;
  dLng += (20 * Math.sin(x * Math.PI) + 40 * Math.sin(x / 3 * Math.PI)) * 2 / 3;
  dLng += (150 * Math.sin(x / 12 * Math.PI) + 300 * Math.sin(x / 30 * Math.PI)) * 2 / 3;
  const latitude = point.lat * radians;
  const magic = 1 - eccentricitySquared * Math.sin(latitude) ** 2;
  const root = Math.sqrt(magic);
  return {
    lat: point.lat + dLat / ((a * (1 - eccentricitySquared)) / (magic * root) * radians),
    lng: point.lng + dLng / (a / root * Math.cos(latitude) * radians),
  };
}

/** Iteratively invert the forward transform (1e-9 degrees is well below a millimetre). */
export function gcj02ToWgs84(point: GeoPoint): GeoPoint {
  if (outsideChina(point)) return { ...point };
  let result = { ...point };
  for (let iteration = 0; iteration < 16; iteration++) {
    const forward = wgs84ToGcj02(result);
    const dLat = forward.lat - point.lat, dLng = forward.lng - point.lng;
    result = { lat: result.lat - dLat, lng: result.lng - dLng };
    if (Math.max(Math.abs(dLat), Math.abs(dLng)) < 1e-9) break;
  }
  return result;
}
