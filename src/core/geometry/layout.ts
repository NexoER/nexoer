import {
  MAX_NAME_LENGTH,
  sanitizeLabelText,
  type AnchorSide,
  type Position,
} from '../model/diagram.ts';

export const GRID_SIZE = 20;
export const ENTITY_WIDTH = 140;
export const ENTITY_HEIGHT = 60;
export const RELATIONSHIP_WIDTH = 128;
export const RELATIONSHIP_HEIGHT = 80;
export const SPECIALIZATION_SIZE = 44;
export const ATTRIBUTE_RADIUS = 6;
export const CHEN_ATTR_MIN_RX = 44;
export const CHEN_ATTR_MAX_RX = 112;
export const CHEN_ATTR_RY = 20;
export const CHEN_SPEC_RADIUS = 20;
export const CHEN_ATTR_MAX_VISUAL_UNITS = 24;

export interface SelfLoopGeometry {
  readonly start: Position;
  readonly control: Position;
  readonly end: Position;
  readonly labelPos: Position;
}

export interface SelfLoopOptions {
  readonly entityWidth?: number;
  readonly entityHeight?: number;
  readonly relWidth?: number;
  readonly relHeight?: number;
  readonly entityAnchor?: AnchorSide;
  readonly relationshipAnchor?: AnchorSide;
}

/**
 * Alinha uma coordenada numérica ao múltiplo mais próximo da grade, evitando `-0`.
 */
export function snapToGrid(value: number, gridSize = GRID_SIZE): number {
  if (!Number.isFinite(value)) return 0;
  if (!Number.isFinite(gridSize) || gridSize <= 0) return value === 0 ? 0 : value;
  const snapped = Math.round(value / gridSize) * gridSize;
  return snapped === 0 ? 0 : snapped;
}

/**
 * Alinha um ponto 2D à grade.
 */
export function snapPosition(position: Position, gridSize = GRID_SIZE): Position {
  return {
    x: snapToGrid(position.x, gridSize),
    y: snapToGrid(position.y, gridSize),
  };
}

/**
 * Calcula a interseção exata do raio `center -> target` com a borda de um retângulo.
 */
export function getRectAnchor(
  center: Position,
  width: number,
  height: number,
  target: Position,
): Position {
  if (
    !Number.isFinite(center.x) ||
    !Number.isFinite(center.y) ||
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width <= 0 ||
    height <= 0 ||
    !Number.isFinite(target.x) ||
    !Number.isFinite(target.y)
  ) {
    return { x: Number.isFinite(center.x) ? center.x : 0, y: Number.isFinite(center.y) ? center.y : 0 };
  }

  const dx = target.x - center.x;
  const dy = target.y - center.y;
  const halfW = width / 2;
  const halfH = height / 2;

  if (dx === 0 && dy === 0) {
    return { x: center.x + halfW, y: center.y };
  }

  const scaleX = dx !== 0 ? halfW / Math.abs(dx) : Number.POSITIVE_INFINITY;
  const scaleY = dy !== 0 ? halfH / Math.abs(dy) : Number.POSITIVE_INFINITY;
  const t = Math.min(scaleX, scaleY);

  return {
    x: center.x + dx * t,
    y: center.y + dy * t,
  };
}

/**
 * Calcula o ponto de ancoragem em um retângulo respeitando um lado manual (se definido).
 */
export function getRectAnchorSide(
  center: Position,
  width: number,
  height: number,
  side: AnchorSide | undefined,
  target: Position,
): Position {
  switch (side) {
    case 'top':
      return { x: center.x, y: center.y - height / 2 };
    case 'right':
      return { x: center.x + width / 2, y: center.y };
    case 'bottom':
      return { x: center.x, y: center.y + height / 2 };
    case 'left':
      return { x: center.x - width / 2, y: center.y };
    case 'auto':
    case undefined:
      return getRectAnchor(center, width, height, target);
  }
}

/**
 * Calcula a interseção exata do raio `center -> target` com a borda de um losango.
 */
export function getDiamondAnchor(
  center: Position,
  width: number,
  height: number,
  target: Position,
): Position {
  if (
    !Number.isFinite(center.x) ||
    !Number.isFinite(center.y) ||
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width <= 0 ||
    height <= 0 ||
    !Number.isFinite(target.x) ||
    !Number.isFinite(target.y)
  ) {
    return { x: Number.isFinite(center.x) ? center.x : 0, y: Number.isFinite(center.y) ? center.y : 0 };
  }

  const dx = target.x - center.x;
  const dy = target.y - center.y;
  const halfW = width / 2;
  const halfH = height / 2;

  if (dx === 0 && dy === 0) {
    return { x: center.x + halfW, y: center.y };
  }

  const denom = Math.abs(dx) / halfW + Math.abs(dy) / halfH;
  const t = denom > 0 ? 1 / denom : 0;

  return {
    x: center.x + dx * t,
    y: center.y + dy * t,
  };
}

/**
 * Calcula o vértice de ancoragem em um losango respeitando um lado manual (se definido).
 */
export function getDiamondAnchorSide(
  center: Position,
  width: number,
  height: number,
  side: AnchorSide | undefined,
  target: Position,
): Position {
  switch (side) {
    case 'top':
      return { x: center.x, y: center.y - height / 2 };
    case 'right':
      return { x: center.x + width / 2, y: center.y };
    case 'bottom':
      return { x: center.x, y: center.y + height / 2 };
    case 'left':
      return { x: center.x - width / 2, y: center.y };
    case 'auto':
    case undefined:
      return getDiamondAnchor(center, width, height, target);
  }
}

/**
 * Calcula a interseção exata do raio `center -> target` com a borda de uma elipse.
 */
export function getEllipseAnchor(
  center: Position,
  rx: number,
  ry: number,
  target: Position,
): Position {
  if (
    !Number.isFinite(center.x) ||
    !Number.isFinite(center.y) ||
    !Number.isFinite(rx) ||
    !Number.isFinite(ry) ||
    rx <= 0 ||
    ry <= 0 ||
    !Number.isFinite(target.x) ||
    !Number.isFinite(target.y)
  ) {
    return { x: Number.isFinite(center.x) ? center.x : 0, y: Number.isFinite(center.y) ? center.y : 0 };
  }

  const dx = target.x - center.x;
  const dy = target.y - center.y;

  if (dx === 0 && dy === 0) {
    return { x: center.x + rx, y: center.y };
  }

  const denom = Math.hypot(dx / rx, dy / ry);
  const t = denom > 0 ? 1 / denom : 0;

  return {
    x: center.x + dx * t,
    y: center.y + dy * t,
  };
}

/**
 * Calcula a posição do rótulo de cardinalidade próximo à ponta de destino (`to`),
 * deslocado perpendicularmente ao segmento.
 */
export function getCardinalityLabelPosition(
  from: Position,
  to: Position,
  offsetRatio = 0.24,
  perpendicularOffset = 16,
): Position {
  const px = to.x + (from.x - to.x) * offsetRatio;
  const py = to.y + (from.y - to.y) * offsetRatio;
  const vx = to.x - from.x;
  const vy = to.y - from.y;
  const len = Math.hypot(vx, vy);

  if (len === 0) {
    return { x: px, y: py - perpendicularOffset };
  }

  const nx = -vy / len;
  const ny = vx / len;

  return {
    x: px + nx * perpendicularOffset,
    y: py + ny * perpendicularOffset,
  };
}

/**
 * Calcula curva quadrática e posição do rótulo para múltiplas ligações entre a mesma entidade
 * e o mesmo relacionamento (auto-relacionamentos), separando-as em lados opostos.
 */
export function getSelfLoopPoints(
  entityCenter: Position,
  relCenter: Position,
  index: number,
  total: number,
  options: SelfLoopOptions = {},
): SelfLoopGeometry {
  const entW = options.entityWidth ?? ENTITY_WIDTH;
  const entH = options.entityHeight ?? ENTITY_HEIGHT;
  const relW = options.relWidth ?? RELATIONSHIP_WIDTH;
  const relH = options.relHeight ?? RELATIONSHIP_HEIGHT;

  const vx = relCenter.x - entityCenter.x;
  const vy = relCenter.y - entityCenter.y;
  const len = Math.hypot(vx, vy);

  const nx = len === 0 ? 0 : -vy / len;
  const ny = len === 0 ? 1 : vx / len;

  const centeredIndex = index - (total - 1) / 2;
  const curveOffset = centeredIndex * 84;
  const anchorPull = centeredIndex * 28;

  const startTarget = {
    x: relCenter.x + nx * anchorPull,
    y: relCenter.y + ny * anchorPull,
  };
  const endTarget = {
    x: entityCenter.x + nx * anchorPull,
    y: entityCenter.y + ny * anchorPull,
  };

  const start = getRectAnchorSide(entityCenter, entW, entH, options.entityAnchor, startTarget);
  const end = getDiamondAnchorSide(relCenter, relW, relH, options.relationshipAnchor, endTarget);

  const midX = (start.x + end.x) / 2;
  const midY = (start.y + end.y) / 2;
  const control: Position = {
    x: midX + nx * curveOffset,
    y: midY + ny * curveOffset,
  };

  // Ponto próximo da entidade (t = 0.25 na Bézier quadrática)
  const t = 0.25;
  const oneMinusT = 1 - t;
  const bezierX =
    oneMinusT * oneMinusT * start.x + 2 * oneMinusT * t * control.x + t * t * end.x;
  const bezierY =
    oneMinusT * oneMinusT * start.y + 2 * oneMinusT * t * control.y + t * t * end.y;
  const labelSign = centeredIndex === 0 ? 1 : Math.sign(centeredIndex);
  const labelPos: Position = {
    x: bezierX + nx * labelSign * 14,
    y: bezierY + ny * labelSign * 14,
  };

  return { start, control, end, labelPos };
}

/**
 * Encontra a próxima posição livre em degraus diagonais para evitar empilhar nós novos.
 */
export function getNextNodePosition(
  existingPositions: readonly Position[],
  origin: Position = { x: 160, y: 140 },
  step = GRID_SIZE * 2,
): Position {
  const minDistance = step * 0.75;

  for (let i = 0; i < 200; i++) {
    const candidate = snapPosition({
      x: origin.x + i * step,
      y: origin.y + i * step,
    });
    const collides = existingPositions.some(
      (pos) => Math.hypot(pos.x - candidate.x, pos.y - candidate.y) < minDistance,
    );
    if (!collides) {
      return candidate;
    }
  }

  return snapPosition(origin);
}

function roundUpToEven(value: number): number {
  const ceiled = Math.ceil(value);
  return ceiled % 2 === 0 ? ceiled : ceiled + 1;
}

const GRAPHEME_SEGMENTER =
  typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function'
    ? new Intl.Segmenter('pt-BR', { granularity: 'grapheme' })
    : null;

export function splitGraphemes(text: string): string[] {
  if (!text) return [];
  if (GRAPHEME_SEGMENTER) {
    return Array.from(GRAPHEME_SEGMENTER.segment(text), (part) => part.segment);
  }
  return Array.from(text);
}

export function graphemeVisualUnits(grapheme: string): number {
  if (/\p{Extended_Pictographic}/u.test(grapheme)) return 1.75;
  if (/^[MW@#%&]$/.test(grapheme)) return 1.35;
  if (/^[A-ZÀ-ÖØ-Þ]$/.test(grapheme)) return 1.15;
  return 1;
}

export function measureVisualUnits(text: string): number {
  let units = 0;
  for (const g of splitGraphemes(text)) {
    units += graphemeVisualUnits(g);
  }
  return units;
}

export function truncateDisplayLabel(text: string, maxVisualUnits: number): string {
  const graphemes = splitGraphemes(text);
  let total = 0;
  for (const g of graphemes) total += graphemeVisualUnits(g);
  if (total <= maxVisualUnits) return text;

  let acc = 0;
  let out = '';
  const target = Math.max(4, maxVisualUnits - 1);
  for (const g of graphemes) {
    const u = graphemeVisualUnits(g);
    if (acc + u > target) break;
    out += g;
    acc += u;
  }
  return `${out.trimEnd()}…`;
}

/**
 * Calcula os raios `(rx, ry)` da elipse de um atributo na notação clássica de Peter Chen.
 */
export function getAttributeEllipseRadii(displayLabel: string): {
  readonly rx: number;
  readonly ry: number;
} {
  const units = measureVisualUnits(displayLabel);
  const rx = Math.min(
    CHEN_ATTR_MAX_RX,
    Math.max(CHEN_ATTR_MIN_RX, roundUpToEven(units * 4.4 + 18)),
  );
  return { rx, ry: CHEN_ATTR_RY };
}

/**
 * Calcula a largura ideal do retângulo de uma entidade conforme o tamanho do nome.
 */
export function getEntityWidth(name: string): number {
  const estimated = roundUpToEven(name.trim().length * 9 + 36);
  return Math.min(320, Math.max(ENTITY_WIDTH, estimated));
}

/**
 * Calcula a largura ideal do losango de um relacionamento conforme o tamanho do nome.
 */
export function getRelationshipWidth(name: string): number {
  const estimated = roundUpToEven(name.trim().length * 9 + 52);
  return Math.min(300, Math.max(RELATIONSHIP_WIDTH, estimated));
}

/**
 * Gera um nome sequencial único (`Prefixo_1`, `Prefixo_2`, ...) evitando colisão com nomes existentes
 * e garantindo que o comprimento nunca ultrapasse `maxLength`.
 */
export function getNextUniqueName(
  prefix: string,
  existingNames: readonly string[],
  maxLength = MAX_NAME_LENGTH,
): string {
  const cleanPrefix = sanitizeLabelText(prefix, maxLength) || 'Item';
  const taken = new Set(existingNames.map((n) => n.trim().toLocaleLowerCase('pt-BR')));
  for (let i = 1; i < 10000; i++) {
    const suffix = `_${i}`;
    const trimmedBase = sanitizeLabelText(cleanPrefix, Math.max(1, maxLength - suffix.length)) || 'Item';
    const candidate = `${trimmedBase}${suffix}`;
    if (!taken.has(candidate.toLocaleLowerCase('pt-BR'))) {
      return candidate;
    }
  }
  const suffix = `_${Date.now()}`;
  const trimmedBase = sanitizeLabelText(cleanPrefix, Math.max(1, maxLength - suffix.length)) || 'Item';
  return `${trimmedBase}${suffix}`;
}
