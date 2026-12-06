import type { GeoPoint } from './domain';

/** Shared orientation anchors, not an external geocoding service. */
export const SHANGHAI_PLACES = [
  { name: '武康 / 安福', district: '徐汇', coordinate: { lng: 121.435, lat: 31.211 } },
  { name: '静安', district: '静安', coordinate: { lng: 121.451, lat: 31.228 } },
  { name: '北苏州河', district: '虹口 / 静安', coordinate: { lng: 121.480, lat: 31.247 } },
  { name: '陆家嘴', district: '浦东', coordinate: { lng: 121.505, lat: 31.237 } },
  { name: '西岸滨江', district: '徐汇滨江', coordinate: { lng: 121.465, lat: 31.180 } },
  { name: '愚园路', district: '长宁 / 静安', coordinate: { lng: 121.427, lat: 31.225 } },
] as const;

export function nearestShanghaiPlace(point: GeoPoint) {
  const distance = (place: typeof SHANGHAI_PLACES[number]) => ((place.coordinate.lng - point.lng) * Math.cos(point.lat * Math.PI / 180)) ** 2 + (place.coordinate.lat - point.lat) ** 2;
  return SHANGHAI_PLACES.reduce((nearest, place) => distance(place) < distance(nearest) ? place : nearest);
}
