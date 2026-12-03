import { describe, expect, it } from 'vitest';
import { createBuiltInSolid, renderSolidToWireframeSvg } from './solidMath.js';

describe('@lectern/solid', () => {
  it('generates built-in cube and renders orthographic SVG wireframe with hidden lines and cross-section', () => {
    const cube = createBuiltInSolid('cube');
    expect(cube.vertices).toHaveLength(8);
    expect(cube.edges).toHaveLength(12);

    const svg = renderSolidToWireframeSvg(cube, {
      yaw: 0.6,
      pitch: 0.4,
      showHiddenLines: true,
      showVertexLabels: true,
      sliceY: 0,
    });
    expect(svg).toContain('<svg');
    expect(svg).toContain('<line');
    expect(svg).toContain('<polygon');
    expect(svg).toContain('>A</text>');
  });
});
