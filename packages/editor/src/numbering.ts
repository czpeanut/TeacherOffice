export interface NumberingResult {
  examples: Record<string, number>;
  exercises: Record<string, number>;
  figures: Record<string, number>;
}

interface JsonNode {
  type?: string;
  attrs?: Record<string, unknown>;
  content?: JsonNode[];
}

export function computeBlockNumbers(
  doc: JsonNode | null | undefined,
  offsets: { example?: number; exercise?: number; figure?: number } = {},
): NumberingResult {
  const result: NumberingResult = {
    examples: {},
    exercises: {},
    figures: {},
  };
  let exCount = offsets.example ?? 0;
  let qCount = offsets.exercise ?? 0;
  let figCount = offsets.figure ?? 0;

  function walk(node: JsonNode) {
    if (node.type === 'example' && typeof node.attrs?.id === 'string') {
      exCount += 1;
      result.examples[node.attrs.id] = exCount;
    } else if (node.type === 'exercise' && typeof node.attrs?.id === 'string') {
      qCount += 1;
      result.exercises[node.attrs.id] = qCount;
    } else if (node.type === 'figure' && typeof node.attrs?.id === 'string') {
      figCount += 1;
      result.figures[node.attrs.id] = figCount;
    }
    if (Array.isArray(node.content)) {
      for (const child of node.content) {
        walk(child);
      }
    }
  }

  if (doc) walk(doc);
  return result;
}
