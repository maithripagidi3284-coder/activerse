'use strict';

/**
 * Finds gyms and shops near a point using OpenStreetMap data (Overpass API).
 * The server asks on the user's behalf, so the browser never talks to the map service directly.
 * Location is used for the request only. It is never stored or logged.
 */

const OVERPASS_URL = process.env.OVERPASS_URL || 'https://overpass-api.de/api/interpreter';
const CACHE_MS = 10 * 60_000;
const cache = new Map();

const QUERIES = {
  gym: (r, lat, lng) => `
    node["leisure"="fitness_centre"](around:${r},${lat},${lng});
    way["leisure"="fitness_centre"](around:${r},${lat},${lng});
    node["amenity"="gym"](around:${r},${lat},${lng});`,
  store: (r, lat, lng) => `
    node["shop"~"^(supermarket|convenience|greengrocer|grocery|general|chemist)$"](around:${r},${lat},${lng});
    way["shop"~"^(supermarket|convenience|greengrocer|grocery|general|chemist)$"](around:${r},${lat},${lng});`
};

function validPoint(lat, lng) {
  return Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
}

function distanceMetres(lat1, lng1, lat2, lng2) {
  const R = 6371000;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(a)));
}

async function findNearby({ kind, lat, lng, radius = 2000 }) {
  if (!QUERIES[kind]) throw Object.assign(new Error('Choose gym or store.'), { status: 400 });
  if (!validPoint(lat, lng)) throw Object.assign(new Error('Location is not valid.'), { status: 400 });
  const r = Math.min(5000, Math.max(300, Math.round(radius)));
  // Round to about 100 m so nearby requests share cache entries without storing an exact location.
  const key = `${kind}:${lat.toFixed(3)}:${lng.toFixed(3)}:${r}`;
  const hit = cache.get(key);
  if (hit && hit.expires > Date.now()) return hit.places;

  const query = `[out:json][timeout:20];(${QUERIES[kind](r, lat, lng)});out center 60;`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 22_000);
  let data;
  try {
    const res = await fetch(OVERPASS_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'Activeverse/4.0 (fitness app)' },
      body: 'data=' + encodeURIComponent(query),
      signal: controller.signal
    });
    if (!res.ok) throw new Error('map status ' + res.status);
    data = await res.json();
  } catch (error) {
    throw Object.assign(new Error('The map service is busy right now. Please try again in a minute.'), { status: 502 });
  } finally {
    clearTimeout(timeout);
  }

  const places = (data.elements || []).map((el) => {
    const plat = el.lat ?? el.center?.lat;
    const plng = el.lon ?? el.center?.lon;
    if (!Number.isFinite(plat) || !Number.isFinite(plng)) return null;
    return {
      name: (el.tags && el.tags.name) || (kind === 'gym' ? 'Gym (name not listed)' : 'Shop (name not listed)'),
      lat: plat,
      lng: plng,
      distanceM: distanceMetres(lat, lng, plat, plng),
      mapUrl: `https://www.openstreetmap.org/?mlat=${plat}&mlon=${plng}#map=18/${plat}/${plng}`
    };
  }).filter(Boolean).sort((a, b) => a.distanceM - b.distanceM).slice(0, 20);

  cache.set(key, { places, expires: Date.now() + CACHE_MS });
  if (cache.size > 500) cache.delete(cache.keys().next().value);
  return places;
}

module.exports = { findNearby, validPoint, distanceMetres };
