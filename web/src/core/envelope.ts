// Velocity envelope helpers. Mirrors the audio processor / envelope editor in
// Source/PluginProcessor.cpp and Source/UI/VelocityEnvelopeComponent.cpp.

export interface EnvelopePoint {
  x: number;
  y: number;
}

export const numSteps = 16;
export const defaultVelocity = 100;

function clamp01(value: number): number {
  if (Number.isNaN(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

export function velocityForLevel(y: number): number {
  return Math.min(127, Math.max(1, 1 + Math.round(y * 126)));
}

export function levelForVelocity(v: number): number {
  return (v - 1) / 126;
}

export function defaultEnvelope(): EnvelopePoint[] {
  const level = levelForVelocity(defaultVelocity);
  return [
    { x: 0, y: level },
    { x: 1, y: level },
  ];
}

export function clampPoint(p: EnvelopePoint): EnvelopePoint {
  return { x: clamp01(p.x), y: clamp01(p.y) };
}

export function normalizeEnvelope(points: EnvelopePoint[]): EnvelopePoint[] {
  const sorted = points.map(clampPoint).sort((a, b) => a.x - b.x);
  return sorted.length > 0 ? sorted : defaultEnvelope();
}

export function evaluateEnvelope(points: EnvelopePoint[], x: number): number {
  if (points.length === 0) return levelForVelocity(defaultVelocity);
  if (x <= points[0].x) return points[0].y;
  if (x >= points[points.length - 1].x) return points[points.length - 1].y;

  for (let i = 1; i < points.length; ++i) {
    const a = points[i - 1];
    const b = points[i];
    if (x < b.x) {
      const span = b.x - a.x;
      return span <= 0 ? b.y : a.y + ((b.y - a.y) * (x - a.x)) / span;
    }
  }
  return points[points.length - 1].y;
}

export function stepVelocities(points: EnvelopePoint[]): number[] {
  const result: number[] = [];
  for (let i = 0; i < numSteps; ++i) {
    result.push(velocityForLevel(evaluateEnvelope(points, (i + 0.5) / numSteps)));
  }
  return result;
}

export function shapeFlat(): EnvelopePoint[] {
  return defaultEnvelope();
}

export function shapeRampUp(): EnvelopePoint[] {
  return [
    { x: 0, y: levelForVelocity(40) },
    { x: 1, y: levelForVelocity(127) },
  ];
}

export function shapeRampDown(): EnvelopePoint[] {
  return [
    { x: 0, y: levelForVelocity(127) },
    { x: 1, y: levelForVelocity(40) },
  ];
}

// "Accent every beat" from VelocityEnvelopeComponent::showShapesMenu (case 4).
export function shapeAccentEveryBeat(): EnvelopePoint[] {
  const points: EnvelopePoint[] = [];
  const level127 = levelForVelocity(127);
  const level80 = levelForVelocity(80);
  for (let beat = 0; beat < 4; ++beat) {
    const start = beat / 4;
    points.push({ x: start, y: level127 });
    points.push({ x: start + 1 / numSteps, y: level127 });
    points.push({ x: start + 1 / numSteps, y: level80 });
    points.push({ x: start + 1 / 4, y: level80 });
  }
  return points;
}
