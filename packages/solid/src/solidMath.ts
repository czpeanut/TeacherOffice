export type SolidKind =
  | 'cube'
  | 'triangular-prism'
  | 'hexagonal-prism'
  | 'square-pyramid'
  | 'tetrahedron'
  | 'octahedron';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface SolidMesh {
  name: string;
  vertices: Vec3[];
  edges: Array<[number, number]>;
  faces: number[][];
}

export function createBuiltInSolid(kind: SolidKind): SolidMesh {
  if (kind === 'cube') {
    const s = 1;
    return {
      name: '正方體',
      vertices: [
        { x: -s, y: -s, z: -s },
        { x: s, y: -s, z: -s },
        { x: s, y: s, z: -s },
        { x: -s, y: s, z: -s },
        { x: -s, y: -s, z: s },
        { x: s, y: -s, z: s },
        { x: s, y: s, z: s },
        { x: -s, y: s, z: s },
      ],
      edges: [
        [0, 1], [1, 2], [2, 3], [3, 0],
        [4, 5], [5, 6], [6, 7], [7, 4],
        [0, 4], [1, 5], [2, 6], [3, 7],
      ],
      faces: [
        [0, 3, 2, 1],
        [4, 5, 6, 7],
        [0, 1, 5, 4],
        [2, 3, 7, 6],
        [1, 2, 6, 5],
        [0, 4, 7, 3],
      ],
    };
  }

  if (kind === 'triangular-prism' || kind === 'hexagonal-prism') {
    const n = kind === 'triangular-prism' ? 3 : 6;
    const r = 1.1;
    const h = 1.1;
    const vertices: Vec3[] = [];
    const edges: Array<[number, number]> = [];
    const faces: number[][] = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      vertices.push({ x: Math.cos(a) * r, y: -h, z: Math.sin(a) * r });
    }
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      vertices.push({ x: Math.cos(a) * r, y: h, z: Math.sin(a) * r });
    }
    const bottom: number[] = [];
    const top: number[] = [];
    for (let i = 0; i < n; i++) {
      const next = (i + 1) % n;
      edges.push([i, next], [n + i, n + next], [i, n + i]);
      faces.push([i, next, n + next, n + i]);
      bottom.push(n - 1 - i);
      top.push(n + i);
    }
    faces.push(bottom, top);
    return { name: kind === 'triangular-prism' ? '三角柱' : '六角柱', vertices, edges, faces };
  }

  if (kind === 'square-pyramid') {
    const s = 1.1;
    return {
      name: '四角錐',
      vertices: [
        { x: -s, y: -1, z: -s },
        { x: s, y: -1, z: -s },
        { x: s, y: -1, z: s },
        { x: -s, y: -1, z: s },
        { x: 0, y: 1.2, z: 0 },
      ],
      edges: [
        [0, 1], [1, 2], [2, 3], [3, 0],
        [0, 4], [1, 4], [2, 4], [3, 4],
      ],
      faces: [
        [0, 3, 2, 1],
        [0, 1, 4],
        [1, 2, 4],
        [2, 3, 4],
        [3, 0, 4],
      ],
    };
  }

  if (kind === 'octahedron') {
    const s = 1.3;
    return {
      name: '正八面體',
      vertices: [
        { x: s, y: 0, z: 0 },
        { x: -s, y: 0, z: 0 },
        { x: 0, y: s, z: 0 },
        { x: 0, y: -s, z: 0 },
        { x: 0, y: 0, z: s },
        { x: 0, y: 0, z: -s },
      ],
      edges: [
        [2, 0], [2, 1], [2, 4], [2, 5],
        [3, 0], [3, 1], [3, 4], [3, 5],
        [0, 4], [4, 1], [1, 5], [5, 0],
      ],
      faces: [
        [2, 4, 0], [2, 0, 5], [2, 5, 1], [2, 1, 4],
        [3, 0, 4], [3, 5, 0], [3, 1, 5], [3, 4, 1],
      ],
    };
  }

  // tetrahedron
  return {
    name: '正四面體',
    vertices: [
      { x: 1, y: 1, z: 1 },
      { x: -1, y: -1, z: 1 },
      { x: -1, y: 1, z: -1 },
      { x: 1, y: -1, z: -1 },
    ],
    edges: [
      [0, 1], [0, 2], [0, 3],
      [1, 2], [2, 3], [3, 1],
    ],
    faces: [
      [0, 2, 1],
      [0, 3, 2],
      [0, 1, 3],
      [1, 2, 3],
    ],
  };
}

export function rotateVec3(v: Vec3, yaw: number, pitch: number): Vec3 {
  // Yaw around Y
  const cy = Math.cos(yaw);
  const sy = Math.sin(yaw);
  const x1 = v.x * cy - v.z * sy;
  const z1 = v.x * sy + v.z * cy;
  // Pitch around X
  const cp = Math.cos(pitch);
  const sp = Math.sin(pitch);
  const y2 = v.y * cp - z1 * sp;
  const z2 = v.y * sp + z1 * cp;
  return { x: x1, y: y2, z: z2 };
}

export function renderSolidToWireframeSvg(
  mesh: SolidMesh,
  options: {
    yaw: number;
    pitch: number;
    showHiddenLines?: boolean;
    showVertexLabels?: boolean;
    sliceY?: number | null;
    size?: number;
  },
): string {
  const size = options.size ?? 280;
  const scale = size * 0.25;
  const cx = size / 2;
  const cy = size / 2;

  const rotated = mesh.vertices.map((v) => rotateVec3(v, options.yaw, options.pitch));

  // Determine which faces are front-facing (normal.z > 0)
  const edgeVisible = new Map<string, boolean>();
  for (const face of mesh.faces) {
    if (face.length < 3) continue;
    const a = rotated[face[0]];
    const b = rotated[face[1]];
    const c = rotated[face[2]];
    const ux = b.x - a.x;
    const uy = b.y - a.y;
    const vx = c.x - a.x;
    const vy = c.y - a.y;
    const nz = ux * vy - uy * vx;
    const isFront = nz > 0;
    for (let i = 0; i < face.length; i++) {
      const u = face[i];
      const v = face[(i + 1) % face.length];
      const key = u < v ? `${u}-${v}` : `${v}-${u}`;
      if (isFront || !edgeVisible.has(key)) {
        edgeVisible.set(key, Boolean(edgeVisible.get(key)) || isFront);
      }
    }
  }

  const linesSvg = mesh.edges
    .map(([u, v]) => {
      const key = u < v ? `${u}-${v}` : `${v}-${u}`;
      const visible = edgeVisible.get(key) ?? true;
      if (!visible && options.showHiddenLines === false) return '';
      const p1 = rotated[u];
      const p2 = rotated[v];
      const x1 = (cx + p1.x * scale).toFixed(1);
      const y1 = (cy - p1.y * scale).toFixed(1);
      const x2 = (cx + p2.x * scale).toFixed(1);
      const y2 = (cy - p2.y * scale).toFixed(1);
      const dash = visible ? '' : ' stroke-dasharray="5,4" stroke-opacity="0.55"';
      return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#111827" stroke-width="1.8" stroke-linecap="round"${dash} />`;
    })
    .join('');

  // Optional horizontal cross-section polygon in model space (y = sliceY)
  let sliceSvg = '';
  if (typeof options.sliceY === 'number') {
    const pts: Vec3[] = [];
    for (const [u, v] of mesh.edges) {
      const a = mesh.vertices[u];
      const b = mesh.vertices[v];
      if ((a.y <= options.sliceY && b.y >= options.sliceY) || (b.y <= options.sliceY && a.y >= options.sliceY)) {
        if (Math.abs(b.y - a.y) > 1e-5) {
          const t = (options.sliceY - a.y) / (b.y - a.y);
          pts.push({
            x: a.x + (b.x - a.x) * t,
            y: options.sliceY,
            z: a.z + (b.z - a.z) * t,
          });
        }
      }
    }
    if (pts.length >= 3) {
      const center = pts.reduce(
        (acc, p) => ({ x: acc.x + p.x / pts.length, y: p.y, z: acc.z + p.z / pts.length }),
        { x: 0, y: 0, z: 0 },
      );
      pts.sort(
        (p1, p2) =>
          Math.atan2(p1.z - center.z, p1.x - center.x) -
          Math.atan2(p2.z - center.z, p2.x - center.x),
      );
      const polyPts = pts
        .map((p) => {
          const rp = rotateVec3(p, options.yaw, options.pitch);
          return `${(cx + rp.x * scale).toFixed(1)},${(cy - rp.y * scale).toFixed(1)}`;
        })
        .join(' ');
      sliceSvg = `<polygon points="${polyPts}" fill="#4f46e5" fill-opacity="0.22" stroke="#4f46e5" stroke-width="2" />`;
    }
  }

  const labelsSvg = options.showVertexLabels
    ? rotated
        .map((p, i) => {
          const lx = (cx + p.x * scale + 6).toFixed(1);
          const ly = (cy - p.y * scale - 4).toFixed(1);
          const ch = String.fromCharCode(65 + i);
          return `<text x="${lx}" y="${ly}" font-size="11" font-weight="bold" fill="#dc2626">${ch}</text>`;
        })
        .join('')
    : '';

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}">${sliceSvg}${linesSvg}${labelsSvg}</svg>`;
}
