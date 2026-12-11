interface ParsedNode {
  id: string;
  label: string;
  shape: 'rect' | 'diamond' | 'round';
}

interface ParsedEdge {
  from: string;
  to: string;
  label: string;
}

function escapeXml(str: string): string {
  return str
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function charW(ch: string): number {
  return /[⺀-￿]/.test(ch) ? 1 : ch === ' ' ? 0.3 : 0.58;
}

/** 依寬度（以中文字寬計）斷行，優先在空白處斷，避免括號等短尾巴單獨成行 */
function splitLines(label: string, maxChars = 14): string[] {
  const rawParts = label
    .replace(/<br\s*\/?>/gi, '\n')
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean);
  const lines: string[] = [];
  for (const part of rawParts) {
    const width = [...part].reduce((n, ch) => n + charW(ch), 0);
    if (width <= maxChars) {
      lines.push(part);
      continue;
    }
    const words = part.split(/(\s+)/).filter((w) => w.length > 0);
    let cur = '';
    let curW = 0;
    const flush = () => {
      if (cur.trim()) lines.push(cur.trim());
      cur = '';
      curW = 0;
    };
    for (const word of words) {
      const ww = [...word].reduce((n, ch) => n + charW(ch), 0);
      if (curW + ww <= maxChars) {
        cur += word;
        curW += ww;
      } else if (ww <= maxChars) {
        flush();
        if (!/^\s+$/.test(word)) {
          cur = word;
          curW = ww;
        }
      } else {
        for (const ch of word) {
          if (curW + charW(ch) > maxChars) flush();
          cur += ch;
          curW += charW(ch);
        }
      }
    }
    flush();
  }
  return lines.length > 0 ? lines : [label];
}

function parseNodeToken(raw: string): ParsedNode {
  const trimmed = raw.trim().replace(/;$/, '');
  // Match ID[label], ID{label}, ID([label]), ID((label)), ID(label)
  const m =
    trimmed.match(/^([A-Za-z0-9_-]+)\s*\(\[([\s\S]+?)\]\)$/) ||
    trimmed.match(/^([A-Za-z0-9_-]+)\s*\(\(([\s\S]+?)\)\)$/) ||
    trimmed.match(/^([A-Za-z0-9_-]+)\s*\[([\s\S]+?)\]$/) ||
    trimmed.match(/^([A-Za-z0-9_-]+)\s*\{([\s\S]+?)\}$/) ||
    trimmed.match(/^([A-Za-z0-9_-]+)\s*\(([\s\S]+?)\)$/);

  if (!m) {
    return { id: trimmed, label: trimmed, shape: 'rect' };
  }
  const id = m[1];
  const label = m[2].replace(/^["']|["']$/g, '').trim();
  const shape: ParsedNode['shape'] = trimmed.includes('{')
    ? 'diamond'
    : trimmed.includes('(')
      ? 'round'
      : 'rect';
  return { id, label, shape };
}

export function looksLikeMermaidFlowchart(text: string): boolean {
  return /(?:%%\{init:|^(?:flowchart|graph)\s+(?:TD|TB|LR|RL)\b|-->)/m.test(text);
}

/** 粗估文字寬度（px，中文 1 字 ≈ fontSize） */
function textWidth(text: string, fontSize: number): number {
  let w = 0;
  for (const ch of text) w += /[⺀-￿]/.test(ch) ? fontSize : fontSize * 0.58;
  return w;
}

export interface MermaidSvgOptions {
  /**
   * 'LR'（預設）：一律由左到右的 SOP 式流程；'auto'：依 Mermaid 原始宣告（TD／LR）。
   */
  direction?: 'LR' | 'auto';
}

export function mermaidToSvg(code: string, options: MermaidSvgOptions = {}): string {
  const cleaned = code
    .replace(/%%\{[\s\S]*?\}%%/g, '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('%%') && !l.startsWith('style ') && !l.startsWith('classDef '));

  let declared: 'TD' | 'LR' = 'TD';
  const nodes = new Map<string, ParsedNode>();
  const edges: ParsedEdge[] = [];

  const ensureNode = (token: string): string => {
    const parsed = parseNodeToken(token);
    const existing = nodes.get(parsed.id);
    if (!existing) {
      nodes.set(parsed.id, parsed);
    } else if (parsed.label !== parsed.id && existing.label === existing.id) {
      nodes.set(parsed.id, parsed);
    }
    return parsed.id;
  };
  const cleanLabel = (raw: string) => raw.trim().replace(/^["']|["']$/g, '').trim();

  for (const line of cleaned) {
    const dirMatch = line.match(/^(?:flowchart|graph)\s+(TD|TB|LR|RL)\b/i);
    if (dirMatch) {
      declared = dirMatch[1].toUpperCase() === 'LR' ? 'LR' : 'TD';
      continue;
    }
    if (line.startsWith('subgraph ') || line === 'end') continue;

    const edgeWithPipe = line.match(/^(.+?)\s*(?:-->|-\.->|==>)\|([^|]+)\|\s*(.+)$/);
    if (edgeWithPipe) {
      const fromId = ensureNode(edgeWithPipe[1]);
      const toId = ensureNode(edgeWithPipe[3]);
      edges.push({ from: fromId, to: toId, label: cleanLabel(edgeWithPipe[2]) });
      continue;
    }
    const plainEdge = line.match(/^(.+?)\s*(?:-->|-\.->|==>)\s*(.+)$/);
    if (plainEdge) {
      const fromId = ensureNode(plainEdge[1]);
      const toId = ensureNode(plainEdge[2]);
      edges.push({ from: fromId, to: toId, label: '' });
      continue;
    }
    if (/^[A-Za-z0-9_-]+\s*[[{(]/.test(line)) {
      ensureNode(line);
    }
  }

  if (nodes.size === 0) {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 80"><rect width="600" height="80" fill="#f8fafc" stroke="#cbd5e1"/><text x="300" y="45" text-anchor="middle" font-size="14" fill="#475569">${escapeXml(code.slice(0, 80))}</text></svg>`;
  }
  const direction: 'TD' | 'LR' = (options.direction ?? 'LR') === 'LR' ? 'LR' : declared;

  // 分層（從根節點起的最長路徑）
  const inDegree = new Map<string, number>();
  const children = new Map<string, string[]>();
  const parents = new Map<string, string[]>();
  for (const id of nodes.keys()) {
    inDegree.set(id, 0);
    children.set(id, []);
    parents.set(id, []);
  }
  for (const e of edges) {
    inDegree.set(e.to, (inDegree.get(e.to) ?? 0) + 1);
    children.get(e.from)?.push(e.to);
    parents.get(e.to)?.push(e.from);
  }
  const layerOf = new Map<string, number>();
  const roots = Array.from(nodes.keys()).filter((id) => (inDegree.get(id) ?? 0) === 0);
  const queue = roots.length > 0 ? [...roots] : [Array.from(nodes.keys())[0]];
  for (const r of queue) layerOf.set(r, 0);
  let guard = 0;
  while (queue.length > 0 && guard < 500) {
    guard += 1;
    const cur = queue.shift()!;
    const curLayer = layerOf.get(cur) ?? 0;
    for (const next of children.get(cur) ?? []) {
      const prevLayer = layerOf.get(next);
      if (prevLayer === undefined || curLayer + 1 > prevLayer) {
        layerOf.set(next, curLayer + 1);
        queue.push(next);
      }
    }
  }
  for (const id of nodes.keys()) if (!layerOf.has(id)) layerOf.set(id, 0);

  const layers = new Map<number, string[]>();
  for (const id of nodes.keys()) {
    const l = layerOf.get(id) ?? 0;
    if (!layers.has(l)) layers.set(l, []);
    layers.get(l)!.push(id);
  }
  const sortedLayerNums = Array.from(layers.keys()).sort((a, b) => a - b);
  // 依父節點位置排序，減少交叉
  const orderIndex = new Map<string, number>();
  for (const ln of sortedLayerNums) {
    const list = layers.get(ln)!;
    if (ln > sortedLayerNums[0]) {
      const key = (id: string) => {
        const ps = (parents.get(id) ?? []).map((p) => orderIndex.get(p)).filter((v): v is number => v !== undefined);
        return ps.length ? ps.reduce((a, b) => a + b, 0) / ps.length : Number.MAX_SAFE_INTEGER;
      };
      list.sort((a, b) => key(a) - key(b));
    }
    list.forEach((id, i) => orderIndex.set(id, i));
  }

  const nodeFont = 13;
  const labelFont = 11;
  const nodeLines = new Map<string, string[]>();
  const nodeBox = new Map<string, { w: number; h: number; x: number; y: number }>();
  for (const node of nodes.values()) {
    const lines = splitLines(node.label, 13);
    nodeLines.set(node.id, lines);
    const maxW = Math.max(...lines.map((l) => textWidth(l, nodeFont)), 48);
    const w = Math.max(direction === 'LR' ? 112 : 124, Math.min(220, maxW + 30));
    const h = Math.max(40, lines.length * 18 + 18);
    nodeBox.set(node.id, { w, h, x: 0, y: 0 });
  }

  const pad = 20;
  let totalW = 0;
  let totalH = 0;
  const svgParts: string[] = [];

  if (direction === 'TD') {
    const gapX = 28;
    const gapY = 48;
    const layerWidths = sortedLayerNums.map((ln) => {
      const list = layers.get(ln)!;
      return list.reduce((sum, id) => sum + nodeBox.get(id)!.w, 0) + Math.max(0, list.length - 1) * gapX;
    });
    const maxW = Math.max(...layerWidths, 360);
    totalW = maxW + pad * 2;
    let curY = pad;
    sortedLayerNums.forEach((ln, li) => {
      const list = layers.get(ln)!;
      let curX = (totalW - layerWidths[li]) / 2;
      let maxH = 0;
      for (const id of list) {
        const box = nodeBox.get(id)!;
        box.x = curX;
        box.y = curY;
        curX += box.w + gapX;
        maxH = Math.max(maxH, box.h);
      }
      curY += maxH + gapY;
    });
    totalH = curY - gapY + pad;
  } else {
    // 橫式 SOP：每一層一欄，欄距依進入該欄的箭頭標籤寬度決定
    const gapY = 16;
    const colGaps = sortedLayerNums.map((ln, li) => {
      if (li === 0) return 0;
      const maxLabel = Math.max(
        0,
        ...edges
          .filter((e) => layerOf.get(e.to) === ln && e.label)
          .map((e) => textWidth(e.label, labelFont) + 16),
      );
      return Math.max(44, maxLabel + 40);
    });
    const colHeights = sortedLayerNums.map((ln) => {
      const list = layers.get(ln)!;
      return list.reduce((sum, id) => sum + nodeBox.get(id)!.h, 0) + Math.max(0, list.length - 1) * gapY;
    });
    totalH = Math.max(...colHeights, 80) + pad * 2;
    let curX = pad;
    sortedLayerNums.forEach((ln, li) => {
      curX += colGaps[li];
      const list = layers.get(ln)!;
      const colW = Math.max(...list.map((id) => nodeBox.get(id)!.w));
      let curY = (totalH - colHeights[li]) / 2;
      for (const id of list) {
        const box = nodeBox.get(id)!;
        box.w = colW; // 同欄等寬，像 SOP 步驟卡
        box.x = curX;
        box.y = curY;
        curY += box.h + gapY;
      }
      curX += colW;
    });
    totalW = curX + pad;
  }

  svgParts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${Math.round(totalW)} ${Math.round(totalH)}" font-family="'Noto Sans TC', sans-serif">`,
    `<defs><marker id="mm-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M 0 1.5 L 10 5 L 0 8.5 z" fill="#12766e"/></marker></defs>`,
    `<rect width="${Math.round(totalW)}" height="${Math.round(totalH)}" fill="#ffffff"/>`,
  );

  const labelParts: string[] = [];
  for (const edge of edges) {
    const from = nodeBox.get(edge.from);
    const to = nodeBox.get(edge.to);
    if (!from || !to) continue;
    let d: string;
    let lx: number;
    let ly: number;
    if (direction === 'TD') {
      const x1 = from.x + from.w / 2;
      const y1 = from.y + from.h;
      const x2 = to.x + to.w / 2;
      const y2 = to.y;
      const my = y1 + 14;
      d = `M ${x1.toFixed(1)} ${y1.toFixed(1)} V ${my.toFixed(1)} H ${x2.toFixed(1)} V ${y2.toFixed(1)}`;
      lx = x2;
      ly = (my + y2) / 2;
    } else {
      const x1 = from.x + from.w;
      const y1 = from.y + from.h / 2;
      const x2 = to.x;
      const y2 = to.y + to.h / 2;
      // 分支共用靠近來源的垂直幹線，像 SOP 的分流括號
      const mx = x1 + 14;
      d = `M ${x1.toFixed(1)} ${y1.toFixed(1)} H ${mx.toFixed(1)} V ${y2.toFixed(1)} H ${(x2 - 1).toFixed(1)}`;
      lx = (mx + x2) / 2;
      ly = y2;
    }
    svgParts.push(
      `<path d="${d}" stroke="#12766e" stroke-width="1.6" fill="none" stroke-linejoin="round" marker-end="url(#mm-arrow)"/>`,
    );
    if (edge.label) {
      const lw = textWidth(edge.label, labelFont) + 12;
      labelParts.push(
        `<rect x="${(lx - lw / 2).toFixed(1)}" y="${(ly - 10).toFixed(1)}" width="${lw.toFixed(1)}" height="20" fill="#effaf9" stroke="#12766e" stroke-width="1"/>`,
        `<text x="${lx.toFixed(1)}" y="${(ly + 4).toFixed(1)}" text-anchor="middle" font-size="${labelFont}" font-weight="600" fill="#0d4b46">${escapeXml(edge.label)}</text>`,
      );
    }
  }
  svgParts.push(...labelParts);

  for (const [id, node] of nodes.entries()) {
    const box = nodeBox.get(id)!;
    const lines = nodeLines.get(id)!;
    const isDecision = node.shape === 'diamond';
    const isRoot = (inDegree.get(id) ?? 0) === 0;
    const fill = isRoot ? '#12766e' : isDecision ? '#effaf9' : '#f8fafc';
    const stroke = isRoot ? '#0d4b46' : isDecision ? '#12766e' : '#334155';
    const textColor = isRoot ? '#ffffff' : '#0f172a';
    svgParts.push(
      `<rect x="${box.x.toFixed(1)}" y="${box.y.toFixed(1)}" width="${box.w.toFixed(1)}" height="${box.h.toFixed(1)}" fill="${fill}" stroke="${stroke}" stroke-width="1.6"${isDecision ? ' stroke-dasharray="4 2"' : ''}/>`,
    );
    const startY = box.y + (box.h - (lines.length - 1) * 16) / 2 + 4.5;
    lines.forEach((line, idx) => {
      svgParts.push(
        `<text x="${(box.x + box.w / 2).toFixed(1)}" y="${(startY + idx * 16).toFixed(1)}" text-anchor="middle" font-size="${nodeFont - (lines.length > 2 ? 1 : 0)}" font-weight="${isRoot || isDecision ? '700' : '500'}" fill="${textColor}">${escapeXml(line)}</text>`,
      );
    });
  }

  svgParts.push('</svg>');
  return svgParts.join('');
}
