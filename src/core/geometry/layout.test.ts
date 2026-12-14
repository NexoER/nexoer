import { describe, expect, it } from 'vitest';
import {
  ENTITY_HEIGHT,
  ENTITY_WIDTH,
  GRID_SIZE,
  RELATIONSHIP_HEIGHT,
  RELATIONSHIP_WIDTH,
  getCardinalityLabelPosition,
  getDiamondAnchor,
  getDiamondAnchorSide,
  getEntityWidth,
  getNextNodePosition,
  getNextUniqueName,
  getRectAnchor,
  getRectAnchorSide,
  getRelationshipWidth,
  getSelfLoopPoints,
  snapPosition,
  snapToGrid,
} from './layout.ts';

describe('geometry layout', () => {
  it('alinha coordenadas à grade e normaliza -0 para 0', () => {
    expect(snapToGrid(0)).toBe(0);
    expect(Object.is(snapToGrid(-0.1), 0)).toBe(true);
    expect(snapToGrid(29)).toBe(20);
    expect(snapToGrid(31)).toBe(40);
    expect(snapPosition({ x: 52, y: -11 })).toEqual({ x: 60, y: -20 });
    expect(snapToGrid(Number.NaN)).toBe(0);
    expect(snapToGrid(42, Number.POSITIVE_INFINITY)).toBe(42);
    expect(GRID_SIZE).toBe(20);
  });

  it('calcula âncoras exatas nas bordas de retângulo', () => {
    const center = { x: 100, y: 100 };
    expect(getRectAnchor(center, ENTITY_WIDTH, ENTITY_HEIGHT, center)).toEqual({
      x: 100 + ENTITY_WIDTH / 2,
      y: 100,
    });
    expect(getRectAnchor(center, 140, 60, { x: 300, y: 100 })).toEqual({ x: 170, y: 100 });
    expect(getRectAnchor(center, 140, 60, { x: 100, y: 0 })).toEqual({ x: 100, y: 70 });
    expect(getRectAnchor(center, 100, 100, { x: 200, y: 200 })).toEqual({ x: 150, y: 150 });
  });

  it('calcula âncoras exatas nas bordas de losango', () => {
    const center = { x: 200, y: 200 };
    expect(getDiamondAnchor(center, RELATIONSHIP_WIDTH, RELATIONSHIP_HEIGHT, center)).toEqual({
      x: 200 + RELATIONSHIP_WIDTH / 2,
      y: 200,
    });
    expect(getDiamondAnchor(center, 128, 80, { x: 400, y: 200 })).toEqual({ x: 264, y: 200 });
    expect(getDiamondAnchor(center, 128, 80, { x: 200, y: 400 })).toEqual({ x: 200, y: 240 });

    const diag = getDiamondAnchor(center, 100, 100, { x: 300, y: 300 });
    expect(diag.x).toBeCloseTo(225, 5);
    expect(diag.y).toBeCloseTo(225, 5);
  });

  it('calcula posição do rótulo de cardinalidade e separa pontas de auto-relacionamento', () => {
    const label = getCardinalityLabelPosition({ x: 100, y: 100 }, { x: 300, y: 100 });
    expect(label.x).toBeCloseTo(252, 5);
    expect(label.y).toBeCloseTo(116, 5);

    const samePoint = getCardinalityLabelPosition({ x: 50, y: 50 }, { x: 50, y: 50 });
    expect(samePoint).toEqual({ x: 50, y: 34 });

    const entity = { x: 100, y: 200 };
    const rel = { x: 300, y: 200 };
    const loopA = getSelfLoopPoints(entity, rel, 0, 2);
    const loopB = getSelfLoopPoints(entity, rel, 1, 2);

    // As duas curvas e rótulos ficam em lados opostos em torno de y = 200
    expect(loopA.control.y).toBeLessThan(200);
    expect(loopB.control.y).toBeGreaterThan(200);
    expect(loopA.labelPos.y).toBeLessThan(200);
    expect(loopB.labelPos.y).toBeGreaterThan(200);
  });

  it('encontra próxima posição livre sem empilhar nós', () => {
    const first = getNextNodePosition([]);
    expect(first).toEqual({ x: 160, y: 140 });

    const second = getNextNodePosition([first]);
    expect(second).toEqual({ x: 200, y: 180 });

    const third = getNextNodePosition([first, second]);
    expect(third).toEqual({ x: 240, y: 220 });
  });

  it('calcula largura dinâmica de entidade/relacionamento e gera nomes únicos após exclusões', () => {
    expect(getEntityWidth('Cliente')).toBe(ENTITY_WIDTH);
    expect(getEntityWidth('ContaBancariaInternacional')).toBeGreaterThan(ENTITY_WIDTH);
    expect(getEntityWidth('X'.repeat(80))).toBe(320);

    expect(getRelationshipWidth('Usa')).toBe(RELATIONSHIP_WIDTH);
    expect(getRelationshipWidth('PertenceAoDepartamento')).toBeGreaterThan(RELATIONSHIP_WIDTH);
    expect(getRelationshipWidth('Y'.repeat(80))).toBe(300);

    expect(getNextUniqueName('Entidade', ['Entidade_2'])).toBe('Entidade_1');
    expect(getNextUniqueName('Entidade', ['entidade_1', 'ENTIDADE_2'])).toBe('Entidade_3');
  });

  it('calcula âncoras manuais nos quatro lados de retângulo e losango', () => {
    const center = { x: 100, y: 100 };
    const farLeft = { x: 0, y: 100 };

    expect(getRectAnchorSide(center, 140, 60, 'top', farLeft)).toEqual({ x: 100, y: 70 });
    expect(getRectAnchorSide(center, 140, 60, 'right', farLeft)).toEqual({ x: 170, y: 100 });
    expect(getRectAnchorSide(center, 140, 60, 'bottom', farLeft)).toEqual({ x: 100, y: 130 });
    expect(getRectAnchorSide(center, 140, 60, 'auto', farLeft)).toEqual({ x: 30, y: 100 });

    expect(getDiamondAnchorSide(center, 128, 80, 'top', farLeft)).toEqual({ x: 100, y: 60 });
    expect(getDiamondAnchorSide(center, 128, 80, 'bottom', farLeft)).toEqual({ x: 100, y: 140 });
    expect(getDiamondAnchorSide(center, 128, 80, 'right', farLeft)).toEqual({ x: 164, y: 100 });
    expect(getDiamondAnchorSide(center, 128, 80, 'auto', farLeft)).toEqual({ x: 36, y: 100 });

    // Auto-relacionamento respeita dimensões reais e âncoras manuais
    const customLoop = getSelfLoopPoints(
      { x: 100, y: 200 },
      { x: 400, y: 200 },
      0,
      2,
      {
        entityWidth: 220,
        entityHeight: 80,
        relWidth: 180,
        entityAnchor: 'top',
        relationshipAnchor: 'bottom',
      },
    );
    expect(customLoop.start).toEqual({ x: 100, y: 160 });
    expect(customLoop.end).toEqual({ x: 400, y: 240 });
  });
});
