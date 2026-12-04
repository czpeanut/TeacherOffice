export type SolidKind =
  | 'cube'
  | 'prism'
  | 'pyramid'
  | 'cylinder'
  | 'cone'
  | 'tetrahedron'
  | 'octahedron';

export interface SolidDimensions {
  width: number;  // X scale (0.4 ~ 2.5)
  height: number; // Y scale (0.4 ~ 2.5)
  depth: number;  // Z scale (0.4 ~ 2.5)
  sides: number;  // For prism / pyramid (3 ~ 10)
}

export interface VertexLabelConfig {
  text: string;
  dx: number;
  dy: number;
  visible: boolean;
}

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

export function createBuiltInSolid(
  kind: SolidKind,
  dims: Partial<SolidDimensions> = {},
): SolidMesh {
  const w = dims.width ?? 1;
  const h = dims.height ?? 1;
  const d = dims.depth ?? 1;
  const sides = Math.max(3, Math.min(12, Math.round(dims.sides ?? 3)));

  if (kind === 'cube') {
    return {
      name: w === h && h === d ? '正方體' : '長方體',
      vertices: [
        { x: -w, y: -h, z: -d },
        { x: w, y: -h, z: -d },
        { x: w, y: h, z: -d },
        { x: -w, y: h, z: -d },
        { x: -w, y: -h, z: d },
        { x: w, y: -h, z: d },
        { x: w, y: h, z: d },
        { x: -w, y: h, z: d },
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

  if (kind === 'prism' || kind === 'cylinder') {
    const n = kind === 'cylinder' ? 20 : sides;
    const vertices: Vec3[] = [];
    const edges: Array<[number, number]> = [];
    const faces: number[][] = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      vertices.push({ x: Math.cos(a) * w, y: -h, z: Math.sin(a) * d });
    }
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      vertices.push({ x: Math.cos(a) * w, y: h, z: Math.sin(a) * d });
    }
    const bottom: number[] = [];
    const top: number[] = [];
    for (let i = 0; i < n; i++) {
      const next = (i + 1) % n;
      if (kind === 'prism') {
        edges.push([i, next], [n + i, n + next], [i, n + i]);
      } else {
        edges.push([i, next], [n + i, n + next]);
        if (i === 0 || i === Math.floor(n / 2)) {
          edges.push([i, n + i]);
        }
      }
      faces.push([i, next, n + next, n + i]);
      bottom.push(n - 1 - i);
      top.push(n + i);
    }
    faces.push(bottom, top);
    return {
      name: kind === 'cylinder' ? '圓柱' : `${n} 角柱`,
      vertices,
      edges,
      faces,
    };
  }

  if (kind === 'pyramid' || kind === 'cone') {
    const n = kind === 'cone' ? 20 : sides;
    const vertices: Vec3[] = [];
    const edges: Array<[number, number]> = [];
    const faces: number[][] = [];
    const base: number[] = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      vertices.push({ x: Math.cos(a) * w, y: -h, z: Math.sin(a) * d });
      base.push(n - 1 - i);
    }
    const apexIdx = n;
    vertices.push({ x: 0, y: h * 1.15, z: 0 });
    for (let i = 0; i < n; i++) {
      const next = (i + 1) % n;
      edges.push([i, next]);
      if (kind === 'pyramid' || i === 0 || i === Math.floor(n / 2)) {
        edges.push([i, apexIdx]);
      }
      faces.push([i, next, apexIdx]);
    }
    faces.push(base);
    return {
      name: kind === 'cone' ? '圓錐' : `${n} 角錐`,
      vertices,
      edges,
      faces,
    };
  }

  if (kind === 'octahedron') {
    return {
      name: '正八面體',
      vertices: [
        { x: w * 1.2, y: 0, z: 0 },
        { x: -w * 1.2, y: 0, z: 0 },
        { x: 0, y: h * 1.2, z: 0 },
        { x: 0, y: -h * 1.2, z: 0 },
        { x: 0, y: 0, z: d * 1.2 },
        { x: 0, y: 0, z: -d * 1.2 },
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
      { x: w, y: h, z: d },
      { x: -w, y: -h, z: d },
      { x: -w, y: h, z: -d },
      { x: w, y: -h, z: -d },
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
  const cy = Math.cos(yaw);
  const sy = Math.sin(yaw);
  const x1 = v.x * cy - v.z * sy;
  const z1 = v.x * sy + v.z * cy;
  const cp = Math.cos(pitch);
  const sp = Math.sin(pitch);
  const y2 = v.y * cp - z1 * sp;
  const z2 = v.y * sp + z1 * cp;
  return { x: x1, y: y2, z: z2 };
}

export function projectSolidVertices(
  mesh: SolidMesh,
  options: { yaw: number; pitch: number; size?: number },
): Array<{ x: number; y: number }> {
  const size = options.size ?? 360;
  const scale = size * 0.22;
  const cx = size / 2;
  const cy = size / 2;
  return mesh.vertices.map((v) => {
    const r = rotateVec3(v, options.yaw, options.pitch);
    return { x: cx + r.x * scale, y: cy - r.y * scale };
  });
}

export function renderSolidToWireframeSvg(
  mesh: SolidMesh,
  options: {
    yaw: number;
    pitch: number;
    showHiddenLines?: boolean;
    showVertexLabels?: boolean;
    vertexLabels?: VertexLabelConfig[];
    labelFontSize?: number;
    sliceY?: number | null;
    size?: number;
  },
): string {
  const size = options.size ?? 360;
  const scale = size * 0.22;
  const cx = size / 2;
  const cy = size / 2;

  const rotated = mesh.vertices.map((v) => rotateVec3(v, options.yaw, options.pitch));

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
      const dash = visible ? '' : ' stroke-dasharray="5,4" stroke-opacity="0.5"';
      return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#111827" stroke-width="2" stroke-linecap="round"${dash} />`;
    })
    .join('');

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

  const fontSize = options.labelFontSize ?? 14;
  const labelsSvg = options.showVertexLabels
    ? rotated
        .map((p, i) => {
          if (i >= 26) return '';
          const cfg = options.vertexLabels?.[i];
          if (cfg && !cfg.visible) return '';
          const dx = cfg?.dx ?? 8;
          const dy = cfg?.dy ?? -6;
          const text = cfg?.text ?? String.fromCharCode(65 + i);
          const lx = (cx + p.x * scale + dx).toFixed(1);
          const ly = (cy - p.y * scale + dy).toFixed(1);
          return `<text x="${lx}" y="${ly}" font-size="${fontSize}" font-weight="bold" fill="#dc2626">${text}</text>`;
        })
        .join('')
    : '';

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}">${sliceSvg}${linesSvg}${labelsSvg}</svg>`;
}
