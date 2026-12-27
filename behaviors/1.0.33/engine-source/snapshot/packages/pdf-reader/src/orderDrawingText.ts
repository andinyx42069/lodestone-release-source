import { OPS } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { multiplyPdfMatrices } from '@andinyx42069/report-engine';
import type {
  OrderDrawingTextResult,
  PdfMatrix,
  PdfPositionedTextItem,
} from '@andinyx42069/report-engine';

export interface OrderDrawingFont {
  fontMatrix: readonly number[];
  vertical?: boolean;
  isType3Font?: boolean;
}

export interface OrderDrawingTextInput {
  operatorList: { fnArray: readonly number[]; argsArray: readonly unknown[] };
  viewportMatrix: PdfMatrix;
  pageNumber: number;
  fonts: ReadonlyMap<string, OrderDrawingFont>;
  referenceTextItems: readonly PdfPositionedTextItem[];
}

type DrawingState = {
  ctm: PdfMatrix;
  font?: OrderDrawingFont;
  fontSize: number;
  renderingMode: number;
};

const IDENTITY: PdfMatrix = [1, 0, 0, 1, 0, 0];
const FONT_MATRIX = [0.001, 0, 0, 0.001, 0, 0];

// These operators neither position nor emit text. Font/ExtGState, forms,
// optional-content scopes and every unhandled text operator fail closed.
const NON_TEXT_OPERATORS = new Set<number>([
  OPS.dependency,
  OPS.setLineWidth, OPS.setLineCap, OPS.setLineJoin, OPS.setMiterLimit,
  OPS.setDash, OPS.setRenderingIntent, OPS.setFlatness,
  OPS.moveTo, OPS.lineTo, OPS.curveTo, OPS.curveTo2, OPS.curveTo3,
  OPS.closePath, OPS.rectangle, OPS.stroke, OPS.closeStroke, OPS.fill,
  OPS.eoFill, OPS.fillStroke, OPS.eoFillStroke, OPS.closeFillStroke,
  OPS.closeEOFillStroke, OPS.endPath, OPS.clip, OPS.eoClip, OPS.constructPath,
  OPS.setStrokeColorSpace, OPS.setFillColorSpace,
  OPS.setStrokeColor, OPS.setStrokeColorN, OPS.setFillColor, OPS.setFillColorN,
  OPS.setStrokeGray, OPS.setFillGray, OPS.setStrokeRGBColor, OPS.setFillRGBColor,
  OPS.setStrokeCMYKColor, OPS.setFillCMYKColor,
]);

/**
 * Orders-only source evidence for a bounded PDF.js operator subset. A showText
 * operator remains one whole item, even when its Unicode contains cell-like
 * words. No sorting, content-based split or repair is performed.
 */
export function extractOrderDrawingText(input: OrderDrawingTextInput): OrderDrawingTextResult {
  try {
    return extract(input);
  } catch {
    return unsupported('orders-drawing-invalid-source');
  }
}

function extract(input: OrderDrawingTextInput): OrderDrawingTextResult {
  const { fnArray, argsArray } = input.operatorList;
  if (!Number.isInteger(input.pageNumber) || input.pageNumber < 1 ||
      !isMatrix(input.viewportMatrix) || fnArray.length !== argsArray.length) {
    return unsupported('orders-drawing-invalid-source');
  }
  let state: DrawingState = { ctm: IDENTITY, fontSize: 0, renderingMode: 0 };
  const stack: DrawingState[] = [];
  let textMatrix: PdfMatrix = IDENTITY;
  let textLineMatrix: PdfMatrix = IDENTITY;
  let inText = false;
  const items: PdfPositionedTextItem[] = [];

  for (let opIndex = 0; opIndex < fnArray.length; opIndex += 1) {
    const fn = fnArray[opIndex];
    const value = argsArray[opIndex];
    const args: unknown[] = value == null ? [] : Array.isArray(value) ? value : [];
    if (!Number.isInteger(fn) || (value != null && !Array.isArray(value))) {
      return unsupported('orders-drawing-invalid-source');
    }
    switch (fn) {
      case OPS.save:
        if (inText) return unsupported('orders-drawing-unsupported-state');
        stack.push({ ...state });
        break;
      case OPS.restore:
        if (inText || !stack.length) return unsupported('orders-drawing-unsupported-state');
        state = stack.pop()!;
        break;
      case OPS.transform:
        if (inText || !isMatrix(args)) return unsupported('orders-drawing-unsupported-state');
        state = { ...state, ctm: multiplyPdfMatrices(state.ctm, args) };
        if (!isMatrix(state.ctm)) return unsupported('orders-drawing-invalid-source');
        break;
      case OPS.beginText:
        if (inText || args.length) return unsupported('orders-drawing-unsupported-state');
        inText = true;
        textMatrix = IDENTITY;
        textLineMatrix = IDENTITY;
        break;
      case OPS.endText:
        if (!inText || args.length) return unsupported('orders-drawing-unsupported-state');
        inText = false;
        break;
      case OPS.setFont: {
        if (args.length !== 2 || typeof args[0] !== 'string' || !positive(args[1])) {
          return unsupported('orders-drawing-unsupported-font');
        }
        const font = input.fonts.get(args[0]);
        if (!font || font.vertical || font.isType3Font ||
            font.fontMatrix.length !== FONT_MATRIX.length ||
            !font.fontMatrix.every((n, index) => n === FONT_MATRIX[index])) {
          return unsupported('orders-drawing-unsupported-font');
        }
        state = { ...state, font, fontSize: args[1] };
        break;
      }
      case OPS.setTextRenderingMode:
        if (args.length !== 1 || (args[0] !== 0 && args[0] !== 2)) {
          return unsupported('orders-drawing-unsupported-rendering');
        }
        state = { ...state, renderingMode: args[0] as number };
        break;
      case OPS.setTextMatrix:
        // PDF.js 6.5 serializes this operator as [matrix], unlike transform.
        if (!inText || args.length !== 1 || !isMatrix(args[0])) {
          return unsupported('orders-drawing-unsupported-state');
        }
        textMatrix = [...args[0]] as unknown as PdfMatrix;
        textLineMatrix = textMatrix;
        break;
      case OPS.moveText:
        if (!inText || args.length !== 2 || !finite(args[0]) || !finite(args[1])) {
          return unsupported('orders-drawing-unsupported-state');
        }
        textLineMatrix = translate(textLineMatrix, args[0], args[1]);
        textMatrix = textLineMatrix;
        if (!isMatrix(textMatrix)) return unsupported('orders-drawing-invalid-source');
        break;
      case OPS.showText: {
        if (!inText || !state.font || !positive(state.fontSize) ||
            args.length !== 1 || !Array.isArray(args[0])) {
          return unsupported('orders-drawing-unsupported-state');
        }
        const run = glyphRun(args[0], state.fontSize);
        if (!run) return unsupported('orders-drawing-unsupported-glyphs');
        if (run.text) {
          const base = multiplyPdfMatrices(state.ctm, textMatrix);
          const displayBase = multiplyPdfMatrices(input.viewportMatrix, base);
          const positionedBase = multiplyPdfMatrices(displayBase, [1, 0, 0, 1, run.start, 0]);
          const transform = multiplyPdfMatrices(positionedBase,
            [state.fontSize, 0, 0, state.fontSize, 0, 0]);
          const rotation = normalizeAngle(Math.atan2(transform[1], transform[0]) * 180 / Math.PI);
          const logicalWidth = run.width * Math.hypot(displayBase[0], displayBase[1]);
          const logicalHeight = state.fontSize * Math.hypot(displayBase[2], displayBase[3]);
          const quarterTurn = Math.abs(Math.abs(rotation) - 90) <= 2;
          if (!isMatrix(transform) || !positive(logicalWidth) || !positive(logicalHeight)) {
            return unsupported('orders-drawing-invalid-source');
          }
          items.push({
            id: `p${input.pageNumber}:orders-op:${opIndex}:chunk:0`,
            pageNumber: input.pageNumber,
            text: run.text,
            x: round(transform[4]), y: round(transform[5]),
            width: round(quarterTurn ? logicalHeight : logicalWidth),
            height: round(quarterTurn ? logicalWidth : logicalHeight),
            transform: transform.map(round) as unknown as PdfMatrix,
            rotation: round(rotation),
          });
        }
        textMatrix = translate(textMatrix, run.advance, 0);
        if (!isMatrix(textMatrix)) return unsupported('orders-drawing-invalid-source');
        break;
      }
      default:
        if (!NON_TEXT_OPERATORS.has(fn)) return unsupported('orders-drawing-unsupported-operator');
    }
  }
  if (inText || stack.length) return unsupported('orders-drawing-unsupported-state');
  if (characters(items) !== characters(input.referenceTextItems)) {
    return unsupported('orders-drawing-text-mismatch');
  }
  return { status: 'parsed', items, diagnostics: [] };
}

function glyphRun(glyphs: unknown[], fontSize: number):
    { text: string; start: number; width: number; advance: number } | undefined {
  let advance = 0;
  let text = '';
  for (const value of glyphs) {
    // Numeric TJ entries are deliberately outside the witnessed subset.
    if (!value || typeof value !== 'object') return undefined;
    const glyph = value as { unicode?: unknown; width?: unknown; accent?: unknown; isRotated?: unknown };
    if (typeof glyph.unicode !== 'string' || !glyph.unicode ||
        !finite(glyph.width) || glyph.width < 0 || glyph.accent || glyph.isRotated) return undefined;
    text += glyph.unicode;
    advance += glyph.width * fontSize * 0.001;
    if (!Number.isFinite(advance)) return undefined;
  }
  // Retain the complete logical advance of the independently sourced run.
  return { text, start: 0, width: advance, advance };
}

function translate(matrix: PdfMatrix, x: number, y: number): PdfMatrix {
  return [matrix[0], matrix[1], matrix[2], matrix[3],
    matrix[0] * x + matrix[2] * y + matrix[4],
    matrix[1] * x + matrix[3] * y + matrix[5]];
}

function characters(items: readonly PdfPositionedTextItem[]): string {
  return items.map((item) => item.text).join('').replace(/\s+/gu, '');
}

function isMatrix(value: unknown): value is PdfMatrix {
  // PDF.js serializes nested Tm as Float32Array in its public operator list.
  if (!Array.isArray(value) && !ArrayBuffer.isView(value)) return false;
  const matrix = Array.from(value as ArrayLike<unknown>);
  if (matrix.length !== 6 || !matrix.every(finite)) return false;
  const determinant = matrix[0] * matrix[3] - matrix[1] * matrix[2];
  return Number.isFinite(determinant) && determinant !== 0;
}

function finite(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function positive(value: unknown): value is number {
  return finite(value) && value > 0;
}

function round(value: number): number { return Math.round(value * 1000) / 1000; }

function normalizeAngle(angle: number): number {
  let value = angle % 360;
  if (value > 180) value -= 360;
  if (value <= -180) value += 360;
  return value;
}

function unsupported(code: string): OrderDrawingTextResult {
  return { status: 'unsupported', items: [], diagnostics: [{ code }] };
}
