import type { InkPoint } from '@lectern/model';

export type RecognizedShape =
  | { kind: 'line'; x1: number; y1: number; x2: number; y2: number }
  | { kind: 'circle'; cx: number; cy: number; r: number }
  | { kind: 'rect'; x: number; y: number; width: number; height: number };

export function recognizeShape(points: InkPoint[]): RecognizedShape | null {
  if (points.length < 6) return null;

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let pathLen = 0;

  for (let i = 0; i < points.length; i++) {
    const [x, y] = points[i];
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
    if (i > 0) {
      const [px, py] = points[i - 1];
      pathLen += Math.hypot(x - px, y - py);
    }
  }

  const width = maxX - minX;
  const height = maxY - minY;
  const diag = Math.hypot(width, height);
  if (diag < 25) return null;

  const [sx, sy] = points[0];
  const [ex, ey] = points[points.length - 1];
  const endDist = Math.hypot(ex - sx, ey - sy);

  // Straight line check: path length close to endpoint distance
  if (endDist > 25 && pathLen / endDist < 1.12) {
    return { kind: 'line', x1: sx, y1: sy, x2: ex, y2: ey };
  }

  // Closed shape check
  if (endDist < diag * 0.35 && width > 20 && height > 20) {
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    const avgR = (width + height) / 4;
    const radialVariance =
      points.reduce((acc, [x, y]) => acc + Math.abs(Math.hypot(x - cx, y - cy) - avgR), 0) /
      points.length;

    if (radialVariance / avgR < 0.22 && Math.abs(width - height) / Math.max(width, height) < 0.3) {
      return { kind: 'circle', cx, cy, r: avgR };
    }

    return { kind: 'rect', x: minX, y: minY, width, height };
  }

  return null;
}
