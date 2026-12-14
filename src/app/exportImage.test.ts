import { describe, expect, it } from 'vitest';
import { MAX_CANVAS_AREA, MAX_CANVAS_SIDE, computeRasterDimensions } from './exportImage.ts';

describe('exportImage (computeRasterDimensions)', () => {
  it('aplica escala 2x integral para diagramas de tamanho normal', () => {
    const dims = computeRasterDimensions(1000, 600, 2);
    expect(dims).toEqual({ width: 2000, height: 1200, scale: 2 });
  });

  it('reduz escala proporcionalmente quando ultrapassa 8192px em um lado', () => {
    const dims = computeRasterDimensions(6000, 1000, 2);
    expect(dims.width).toBeLessThanOrEqual(MAX_CANVAS_SIDE);
    expect(dims.height).toBeLessThanOrEqual(MAX_CANVAS_SIDE);
    expect(dims.scale).toBeLessThan(2);
  });

  it('reduz escala proporcionalmente quando a área ultrapassa 16 MP (compatibilidade Safari iOS)', () => {
    const dims = computeRasterDimensions(5000, 5000, 2);
    expect(dims.width * dims.height).toBeLessThanOrEqual(MAX_CANVAS_AREA + 10_000);
    expect(dims.width).toBeLessThanOrEqual(MAX_CANVAS_SIDE);
    expect(dims.height).toBeLessThanOrEqual(MAX_CANVAS_SIDE);
    expect(dims.scale).toBeLessThan(1);
  });
});
