// Reach and distance between token documents, without the canvas: the GM's client matches
// reactions for combats on scenes it may not be viewing, so only document data is used.

import { gridReachDistanceFeet } from "../rules/canvas-geometry.js";

function numeric(value, fallback) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

export function sceneMetrics(scene) {
  const pixelSize = numeric(scene?.grid?.size, 100) || 100;
  const sceneDistance = numeric(scene?.grid?.distance, 5) || 5;
  return { pixelSize, sceneDistance, pixelsPerFoot: pixelSize / sceneDistance };
}

// A token document's footprint in pixels; `position` stands it somewhere else.
export function tokenRect(token, position = null) {
  const { pixelSize } = sceneMetrics(token?.parent);
  return {
    x: numeric(position?.x ?? token?.x, 0),
    y: numeric(position?.y ?? token?.y, 0),
    width: Math.max(1, numeric(token?.width, 1)) * pixelSize,
    height: Math.max(1, numeric(token?.height, 1)) * pixelSize,
  };
}

// Feet between two tokens the way reach is counted: adjacent is 5, overlapping is 0.
export function feetBetween(tokenA, tokenB, { positionA = null } = {}) {
  if (!tokenA || !tokenB) return Infinity;
  if (tokenA.parent && tokenB.parent && tokenA.parent !== tokenB.parent && tokenA.parent.id !== tokenB.parent.id) return Infinity;
  const metrics = sceneMetrics(tokenA.parent ?? tokenB.parent);
  const planar = gridReachDistanceFeet(tokenRect(tokenA, positionA), tokenRect(tokenB), metrics);
  const rise = Math.abs(numeric(tokenA.elevation, 0) - numeric(tokenB.elevation, 0));
  return Math.max(planar, rise);
}

// Every square-sized stop along the path, so a long straight drag is checked square by square.
function pathStops(path, pixelSize) {
  const stops = [];
  for (let index = 0; index < path.length; index += 1) {
    const point = path[index];
    if (index > 0) {
      const previous = path[index - 1];
      const steps = Math.max(1, Math.round(Math.max(Math.abs(point.x - previous.x), Math.abs(point.y - previous.y)) / pixelSize));
      for (let step = 1; step < steps; step += 1) {
        stops.push({ x: previous.x + ((point.x - previous.x) * step) / steps, y: previous.y + ((point.y - previous.y) * step) / steps });
      }
    }
    stops.push({ x: point.x, y: point.y });
  }
  return stops;
}

/**
 * Whether the mover went from inside the reactor's reach to outside it (D&D 5e): it stood within
 * reach at some stop and beyond it at a later one. Walking past a creature counts, as does walking
 * away; moving around inside its reach, or only walking up to it, does not.
 */
export function pathLeavesReach(moverToken, path, reactorToken, reachFeet) {
  if (!moverToken || !reactorToken || !Array.isArray(path) || path.length < 2) return false;
  const { pixelSize } = sceneMetrics(moverToken.parent ?? reactorToken.parent);
  const feet = pathStops(path, pixelSize).map((stop) => feetBetween(moverToken, reactorToken, { positionA: stop }));
  const inside = feet.findIndex((distance) => distance <= reachFeet);
  return inside >= 0 && feet.slice(inside + 1).some((distance) => distance > reachFeet);
}

/**
 * Whether the mover left a square inside the reactor's reach: it stood within reach at some stop
 * other than its last. Walking up to a creature provokes nothing; walking away or past it does.
 */
export function pathPassesWithin(moverToken, path, reactorToken, reachFeet) {
  if (!moverToken || !reactorToken || !Array.isArray(path) || path.length < 2) return false;
  const { pixelSize } = sceneMetrics(moverToken.parent ?? reactorToken.parent);
  const stops = pathStops(path, pixelSize);
  return stops.slice(0, -1).some((stop) => feetBetween(moverToken, reactorToken, { positionA: stop }) <= reachFeet);
}
