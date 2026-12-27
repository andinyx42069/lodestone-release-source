/// <reference path="./pdfjsDistLegacy.d.ts" />

import { extractOrderDrawingText, type OrderDrawingFont } from './orderDrawingText.js';
import { awaitOrderFontDependency, type OrderFontObjectPool } from './orderFontDependency.js';

import {
  getDocument,
  OPS,
  PDFWorker,
  VerbosityLevel,
} from 'pdfjs-dist/legacy/build/pdf.mjs';
import {
  multiplyPdfMatrices,
  transformPdfPoint,
} from '@andinyx42069/report-engine';
import type {
  BehaviorPdfGeometryDocument,
  BehaviorPdfGeometryPage,
  OrderListingPdfGeometryDocument,
  OrderListingPdfGeometryPage,
  PdfGeometryImagePlacement,
  PdfGeometrySegment,
  PdfMatrix,
  PdfPositionedTextItem,
} from '@andinyx42069/report-engine';

type PdfInput = File | ArrayBuffer | Uint8Array;

export interface PdfReadOptions {
  signal?: AbortSignal;
}

export interface PdfTextLinesDocument {
  pageCount: number;
  lines: string[];
}

type PdfOperatorList = {
  fnArray: number[];
  argsArray: unknown[];
};

type PdfTextItem = {
  str: string;
  transform: number[];
  width: number;
  height: number;
};

type PdfLineItem = {
  a: number;
  b: number;
  x: number;
  y: number;
  width: number;
  text: string;
};

type GraphicsState = {
  matrix: PdfMatrix;
  lineWidth: number;
};

const IDENTITY_MATRIX: PdfMatrix = [1, 0, 0, 1, 0, 0];
let browserWorkerFactory: (() => Worker) | undefined;
let privatePdfConsoleDepth = 0;
let privatePdfConsoleSaved: Array<{
  name: 'debug' | 'info' | 'log' | 'warn' | 'error';
  descriptor?: PropertyDescriptor;
  original: (...data: unknown[]) => void;
}> = [];

export function setBehaviorPdfWorkerFactory(factory: () => Worker): void {
  browserWorkerFactory = factory;
}

export async function extractBehaviorPdfGeometry(
  input: PdfInput,
  fileName?: string,
  options: PdfReadOptions = {},
): Promise<BehaviorPdfGeometryDocument> {
  return withoutPrivatePdfConsole(() => extractBehaviorPdfGeometryInternal(input, fileName, options));
}

/** Orders-only drawing evidence; ordinary text and geometry stay unchanged. */
export async function extractOrderListingPdfGeometry(
  input: PdfInput,
  fileName?: string,
  options: PdfReadOptions = {},
): Promise<OrderListingPdfGeometryDocument> {
  return withoutPrivatePdfConsole(() => extractBehaviorPdfGeometryInternal(input, fileName, options, true));
}

async function extractBehaviorPdfGeometryInternal(
  input: PdfInput,
  fileName: string | undefined,
  options: PdfReadOptions,
  includeOrderDrawingText = false,
): Promise<OrderListingPdfGeometryDocument> {
  const bytes = await readPdfBytes(input, options.signal);
  if (!hasPdfHeader(bytes)) throw new Error('The selected file does not have a PDF header.');
  throwIfAborted(options.signal);

  const pdfWorker = createPdfWorker();
  const loadingTask = getDocument({
    data: bytes.slice(),
    disableAutoFetch: true,
    disableFontFace: true,
    disableRange: true,
    disableStream: true,
    isEvalSupported: false,
    useSystemFonts: true,
    verbosity: VerbosityLevel.ERRORS,
    worker: pdfWorker,
  } as Parameters<typeof getDocument>[0] & { isEvalSupported: boolean });
  const abort = (): void => { void loadingTask.destroy().catch(() => undefined); };
  options.signal?.addEventListener('abort', abort, { once: true });
  const pages: OrderListingPdfGeometryPage[] = [];
  const pageText: string[] = [];

  try {
    const pdf = await loadingTask.promise;
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
      throwIfAborted(options.signal);
      const page = await pdf.getPage(pageNumber);
      const viewport = page.getViewport({ scale: 1 });
      const viewportMatrix = toPdfMatrix(viewport.transform);
      const textContent = await page.getTextContent();
      const textItems = (textContent.items as unknown[])
        .filter(isPdfTextItem)
        .map((item, index) => normalizeTextItem(item, pageNumber, index, viewportMatrix));
      const operatorList = await page.getOperatorList() as PdfOperatorList;
      const graphics = extractGraphics(operatorList, viewportMatrix, pageNumber);
      const geometryPage: OrderListingPdfGeometryPage = {
        pageNumber,
        width: roundCoordinate(viewport.width),
        height: roundCoordinate(viewport.height),
        rotation: page.rotate,
        textItems,
        segments: graphics.segments,
        images: graphics.images,
      };
      if (includeOrderDrawingText) {
        const fonts = new Map<string, OrderDrawingFont>();
        for (let index = 0; index < operatorList.fnArray.length; index += 1) {
          const args = operatorList.argsArray[index];
          if (operatorList.fnArray[index] !== OPS.setFont || !Array.isArray(args) || typeof args[0] !== 'string') continue;
          try {
            const font = await awaitOrderFontDependency((page as unknown as { commonObjs: OrderFontObjectPool }).commonObjs, args[0], options.signal) as { fontMatrix?: unknown; vertical?: boolean; isType3Font?: boolean };
            throwIfAborted(options.signal);
            const fontMatrix = font?.fontMatrix ?? [0.001, 0, 0, 0.001, 0, 0];
            if (font && isNumberSequence(fontMatrix)) fonts.set(args[0], { fontMatrix: Array.from(fontMatrix), vertical: font.vertical, isType3Font: font.isType3Font });
          } catch (error) {
            if (error && typeof error === 'object' && 'name' in error && error.name === 'AbortError') throw error;
            throwIfAborted(options.signal);
            // Unavailable fonts remain absent; the pure extractor returns a
            // fixed unsupported-source diagnostic without exposing font data.
          }
        }
        geometryPage.orderDrawingText = extractOrderDrawingText({ operatorList, viewportMatrix, pageNumber, fonts, referenceTextItems: textItems });
      }
      pages.push(geometryPage);
      pageText.push(textItems.map((item) => item.text).filter(Boolean).join('\n'));
    }
  } finally {
    options.signal?.removeEventListener('abort', abort);
    try {
      await loadingTask.destroy();
    } finally {
      pdfWorker?.destroy();
    }
  }

  return {
    fileName,
    pageCount: pages.length,
    text: pageText.join('\n\n'),
    pages,
  };
}

/**
 * Extract reading-order text rows from an arbitrary local PDF using the same
 * bundled PDF.js core/worker as the geometry reader. No filename is accepted or
 * retained, and an AbortSignal lets Reset tear down an active loading task.
 */
export async function extractPdfTextLines(
  input: PdfInput,
  options: PdfReadOptions = {},
): Promise<PdfTextLinesDocument> {
  return withoutPrivatePdfConsole(async () => {
    const bytes = await readPdfBytes(input, options.signal);
    if (!hasPdfHeader(bytes)) throw new Error('The selected file does not have a PDF header.');
    throwIfAborted(options.signal);

    const pdfWorker = createPdfWorker();
    const loadingTask = getDocument({
      data: bytes.slice(),
      disableAutoFetch: true,
      disableFontFace: true,
      disableRange: true,
      disableStream: true,
      isEvalSupported: false,
      useSystemFonts: true,
      verbosity: VerbosityLevel.ERRORS,
      worker: pdfWorker,
    } as Parameters<typeof getDocument>[0] & { isEvalSupported: boolean });
    const abort = (): void => { void loadingTask.destroy().catch(() => undefined); };
    options.signal?.addEventListener('abort', abort, { once: true });
    const lines: string[] = [];

    try {
      const pdf = await loadingTask.promise;
      for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
        throwIfAborted(options.signal);
        const page = await pdf.getPage(pageNumber);
        const textContent = await page.getTextContent();
        const items = (textContent.items as unknown[])
          .filter(isPdfTextItem)
          .filter((item) => Boolean(item.str))
          .map((item) => ({
            a: item.transform[0],
            b: item.transform[1],
            x: item.transform[4],
            y: item.transform[5],
            width: item.width || 0,
            text: item.str,
          }));
        if (items.length === 0) continue;

        const vertical = items.filter((item) => Math.abs(item.b) > Math.abs(item.a)).length > items.length / 2;
        if (!vertical) {
          items.sort((left, right) => right.y - left.y || left.x - right.x);
          const rows: typeof items[] = [];
          let current: typeof items | undefined;
          let currentY: number | undefined;
          for (const item of items) {
            if (!current || currentY == null || currentY - item.y > 3.5) {
              current = [];
              rows.push(current);
              currentY = item.y;
            }
            current.push(item);
          }
          for (const row of rows) lines.push(joinHorizontalRow(row));
        } else {
          const upwards = items.filter((item) => item.b > 0).length >= items.length / 2;
          items.sort((left, right) => left.x - right.x || (upwards ? left.y - right.y : right.y - left.y));
          const rows: typeof items[] = [];
          let current: typeof items | undefined;
          let currentX: number | undefined;
          for (const item of items) {
            if (!current || currentX == null || Math.abs(item.x - currentX) > 3.5) {
              current = [];
              rows.push(current);
              currentX = item.x;
            }
            current.push(item);
          }
          for (const row of rows) lines.push(joinVerticalRow(row, upwards));
        }
      }
      return { pageCount: pdf.numPages, lines };
    } finally {
      options.signal?.removeEventListener('abort', abort);
      try {
        await loadingTask.destroy();
      } finally {
        pdfWorker?.destroy();
      }
    }
  });
}

export function hasBehaviorMonitoringGeometryAnchors(text: string): boolean {
  const normalized = text.toLocaleLowerCase().replace(/\s+/g, ' ');
  return [
    'behavior monitoring and interventions report',
    'what behavior(s) was observed?',
    'what intervention(s) was attempted and',
    'effective date',
    'documented date',
    'documented by',
  ].filter((anchor) => normalized.includes(anchor)).length >= 5;
}

function normalizeTextItem(
  item: PdfTextItem,
  pageNumber: number,
  index: number,
  viewportMatrix: PdfMatrix,
): PdfPositionedTextItem {
  const transform = multiplyPdfMatrices(viewportMatrix, toPdfMatrix(item.transform));
  const rotation = Math.atan2(transform[1], transform[0]) * 180 / Math.PI;
  const quarterTurn = Math.abs(Math.abs(normalizeAngle(rotation)) - 90) <= 2;
  return {
    id: `p${pageNumber}:text:${index}`,
    pageNumber,
    text: item.str,
    x: roundCoordinate(transform[4]),
    y: roundCoordinate(transform[5]),
    width: roundCoordinate(quarterTurn ? item.height : item.width),
    height: roundCoordinate(quarterTurn ? item.width : item.height),
    transform: roundMatrix(transform),
    rotation: roundCoordinate(rotation),
  };
}

function extractGraphics(
  operatorList: PdfOperatorList,
  viewportMatrix: PdfMatrix,
  pageNumber: number,
): { segments: PdfGeometrySegment[]; images: PdfGeometryImagePlacement[] } {
  const segments: PdfGeometrySegment[] = [];
  const images: PdfGeometryImagePlacement[] = [];
  const stack: GraphicsState[] = [];
  let state: GraphicsState = { matrix: IDENTITY_MATRIX, lineWidth: 1 };
  let pathIndex = 0;

  for (let opIndex = 0; opIndex < operatorList.fnArray.length; opIndex += 1) {
    const fn = operatorList.fnArray[opIndex];
    const args = operatorList.argsArray[opIndex];
    if (fn === OPS.save) {
      stack.push({ matrix: [...state.matrix] as PdfMatrix, lineWidth: state.lineWidth });
      continue;
    }
    if (fn === OPS.restore) {
      state = stack.pop() || { matrix: IDENTITY_MATRIX, lineWidth: 1 };
      continue;
    }
    if (fn === OPS.transform && isNumberArray(args, 6)) {
      state = { ...state, matrix: multiplyPdfMatrices(state.matrix, toPdfMatrix(args)) };
      continue;
    }
    if (fn === OPS.setLineWidth && isNumberArray(args, 1)) {
      state = { ...state, lineWidth: args[0] };
      continue;
    }
    if (fn === OPS.constructPath) {
      const compactPaintOperator = Array.isArray(args) && typeof args[0] === 'number' ? args[0] : undefined;
      segments.push(...extractPathSegments({
        args,
        pageNumber,
        opIndex,
        pathIndex: pathIndex++,
        matrix: multiplyPdfMatrices(viewportMatrix, state.matrix),
        lineWidth: state.lineWidth,
        stroked: compactPaintOperator != null
          ? isStrokeOperator(compactPaintOperator)
          : isStrokeOperator(operatorList.fnArray[opIndex + 1]),
      }));
      continue;
    }
    if (fn === OPS.paintImageXObject || fn === OPS.paintInlineImageXObject) {
      const placement = normalizeImagePlacement(args, pageNumber, opIndex, multiplyPdfMatrices(viewportMatrix, state.matrix));
      if (placement) images.push(placement);
    }
  }

  return { segments, images };
}

function extractPathSegments(input: {
  args: unknown;
  pageNumber: number;
  opIndex: number;
  pathIndex: number;
  matrix: PdfMatrix;
  lineWidth: number;
  stroked: boolean;
}): PdfGeometrySegment[] {
  if (!Array.isArray(input.args)) return [];
  const compactChunks = typeof input.args[0] === 'number' && Array.isArray(input.args[1])
    ? input.args[1].filter(isNumberSequence).map((chunk) => Array.from(chunk))
    : undefined;
  const pathOps = Array.isArray(input.args[0]) ? input.args[0] as number[] : undefined;
  const coordinates = isNumberSequence(input.args[1]) ? Array.from(input.args[1]) : undefined;
  if (!compactChunks && (!pathOps || !coordinates)) return [];
  const segments: PdfGeometrySegment[] = [];
  let current: { x: number; y: number } | undefined;
  let subpathStart: { x: number; y: number } | undefined;

  const pushSegment = (from: { x: number; y: number }, to: { x: number; y: number }): void => {
    const segmentIndex = segments.length;
    segments.push({
      id: `p${input.pageNumber}:path:${input.pathIndex}:segment:${segmentIndex}`,
      pageNumber: input.pageNumber,
      opIndex: input.opIndex,
      pathIndex: input.pathIndex,
      x1: roundCoordinate(from.x),
      y1: roundCoordinate(from.y),
      x2: roundCoordinate(to.x),
      y2: roundCoordinate(to.y),
      lineWidth: roundCoordinate(input.lineWidth),
      stroked: input.stroked,
    });
  };

  if (compactChunks) {
    for (const data of compactChunks) {
      for (let cursor = 0; cursor < data.length;) {
        const drawOp = data[cursor++];
        if (drawOp === 0 && hasCoordinates(data, cursor, 2)) {
          current = transformPdfPoint(input.matrix, data[cursor], data[cursor + 1]);
          subpathStart = current;
          cursor += 2;
        } else if (drawOp === 1 && hasCoordinates(data, cursor, 2)) {
          const next = transformPdfPoint(input.matrix, data[cursor], data[cursor + 1]);
          if (current) pushSegment(current, next);
          current = next;
          cursor += 2;
        } else if (drawOp === 2 && hasCoordinates(data, cursor, 6)) {
          current = transformPdfPoint(input.matrix, data[cursor + 4], data[cursor + 5]);
          cursor += 6;
        } else if (drawOp === 3 && hasCoordinates(data, cursor, 4)) {
          current = transformPdfPoint(input.matrix, data[cursor + 2], data[cursor + 3]);
          cursor += 4;
        } else if (drawOp === 4 && current && subpathStart) {
          pushSegment(current, subpathStart);
          current = subpathStart;
        } else {
          break;
        }
      }
    }
  } else if (pathOps && coordinates) {
    let cursor = 0;
    for (const pathOp of pathOps) {
      if (pathOp === OPS.moveTo && hasCoordinates(coordinates, cursor, 2)) {
        current = transformPdfPoint(input.matrix, coordinates[cursor], coordinates[cursor + 1]);
        subpathStart = current;
        cursor += 2;
      } else if (pathOp === OPS.lineTo && hasCoordinates(coordinates, cursor, 2)) {
        const next = transformPdfPoint(input.matrix, coordinates[cursor], coordinates[cursor + 1]);
        if (current) pushSegment(current, next);
        current = next;
        cursor += 2;
      } else if (pathOp === OPS.rectangle && hasCoordinates(coordinates, cursor, 4)) {
        const x = coordinates[cursor];
        const y = coordinates[cursor + 1];
        const width = coordinates[cursor + 2];
        const height = coordinates[cursor + 3];
        const corners = [
          transformPdfPoint(input.matrix, x, y),
          transformPdfPoint(input.matrix, x + width, y),
          transformPdfPoint(input.matrix, x + width, y + height),
          transformPdfPoint(input.matrix, x, y + height),
        ];
        for (let index = 0; index < corners.length; index += 1) pushSegment(corners[index], corners[(index + 1) % corners.length]);
        current = corners[0];
        subpathStart = current;
        cursor += 4;
      } else if (pathOp === OPS.curveTo && hasCoordinates(coordinates, cursor, 6)) {
        current = transformPdfPoint(input.matrix, coordinates[cursor + 4], coordinates[cursor + 5]);
        cursor += 6;
      } else if ((pathOp === OPS.curveTo2 || pathOp === OPS.curveTo3) && hasCoordinates(coordinates, cursor, 4)) {
        current = transformPdfPoint(input.matrix, coordinates[cursor + 2], coordinates[cursor + 3]);
        cursor += 4;
      } else if (pathOp === OPS.closePath && current && subpathStart) {
        pushSegment(current, subpathStart);
        current = subpathStart;
      }
    }
  }

  return segments;
}

function normalizeImagePlacement(
  args: unknown,
  pageNumber: number,
  opIndex: number,
  matrix: PdfMatrix,
): PdfGeometryImagePlacement | undefined {
  const corners = [
    transformPdfPoint(matrix, 0, 0),
    transformPdfPoint(matrix, 1, 0),
    transformPdfPoint(matrix, 0, 1),
    transformPdfPoint(matrix, 1, 1),
  ];
  const xs = corners.map((point) => point.x);
  const ys = corners.map((point) => point.y);
  const left = Math.min(...xs);
  const right = Math.max(...xs);
  const top = Math.min(...ys);
  const bottom = Math.max(...ys);
  if (![left, right, top, bottom].every(Number.isFinite)) return undefined;
  const resourceId = Array.isArray(args) && typeof args[0] === 'string' ? args[0] : `inline-${opIndex}`;
  return {
    id: `p${pageNumber}:image:${opIndex}`,
    pageNumber,
    opIndex,
    resourceId,
    x: roundCoordinate(left),
    y: roundCoordinate(top),
    width: roundCoordinate(right - left),
    height: roundCoordinate(bottom - top),
    transform: roundMatrix(matrix),
  };
}

function isStrokeOperator(fn: number | undefined): boolean {
  return fn === OPS.stroke ||
    fn === OPS.closeStroke ||
    fn === OPS.fillStroke ||
    fn === OPS.eoFillStroke ||
    fn === OPS.closeFillStroke ||
    fn === OPS.closeEOFillStroke;
}

function createPdfWorker(): PDFWorker | undefined {
  if (typeof window === 'undefined') {
    return undefined;
  }
  if (!browserWorkerFactory) {
    throw new Error('The browser PDF worker was not configured by the PDF reader entry point.');
  }
  return PDFWorker.create({ port: browserWorkerFactory() });
}

async function readPdfBytes(input: PdfInput, signal?: AbortSignal): Promise<Uint8Array> {
  throwIfAborted(signal);
  const bytes = input instanceof Uint8Array
    ? Uint8Array.from(input)
    : input instanceof ArrayBuffer
      ? new Uint8Array(input.slice(0))
      : new Uint8Array(await input.arrayBuffer());
  throwIfAborted(signal);
  return bytes;
}

function joinHorizontalRow(row: PdfLineItem[]): string {
  row.sort((left, right) => left.x - right.x);
  let text = '';
  let end: number | undefined;
  for (const item of row) {
    if (end != null && item.x - end > 1.2) text += ' ';
    text += item.text;
    end = item.x + item.width;
  }
  return text;
}

function joinVerticalRow(row: PdfLineItem[], upwards: boolean): string {
  row.sort((left, right) => upwards ? left.y - right.y : right.y - left.y);
  let text = '';
  let end: number | undefined;
  for (const item of row) {
    const position = upwards ? item.y : -item.y;
    if (end != null && position - end > 1.2) text += ' ';
    text += item.text;
    end = position + item.width;
  }
  return text;
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw new DOMException('Operation aborted.', 'AbortError');
}

async function withoutPrivatePdfConsole<T>(operation: () => Promise<T>): Promise<T> {
  if (typeof console === 'undefined') return operation();
  const names = ['debug', 'info', 'log', 'warn', 'error'] as const;
  if (privatePdfConsoleDepth === 0) {
    privatePdfConsoleSaved = [];
    for (const name of names) {
      try {
        const descriptor = Object.getOwnPropertyDescriptor(console, name);
        const original = console[name] as (...data: unknown[]) => void;
        Object.defineProperty(console, name, { configurable: true, writable: true, value: () => undefined });
        privatePdfConsoleSaved.push({ name, descriptor, original });
      } catch {
        // A locked-down console is already outside this reader's control.
      }
    }
  }
  privatePdfConsoleDepth += 1;

  try {
    return await operation();
  } finally {
    privatePdfConsoleDepth -= 1;
    if (privatePdfConsoleDepth === 0) {
      for (const item of privatePdfConsoleSaved.reverse()) {
        try {
          if (item.descriptor) Object.defineProperty(console, item.name, item.descriptor);
          else console[item.name] = item.original;
        } catch {
          // Best-effort restoration for locked-down browser consoles.
        }
      }
      privatePdfConsoleSaved = [];
    }
  }
}

function hasPdfHeader(bytes: Uint8Array): boolean {
  return bytes.length >= 4 && bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46;
}

function isPdfTextItem(item: unknown): item is PdfTextItem {
  const candidate = item as Partial<PdfTextItem>;
  return typeof candidate.str === 'string' &&
    Array.isArray(candidate.transform) &&
    candidate.transform.length === 6 &&
    candidate.transform.every((value) => typeof value === 'number') &&
    typeof candidate.width === 'number' &&
    typeof candidate.height === 'number';
}

function isNumberArray(value: unknown, minimumLength: number): value is number[] {
  return Array.isArray(value) && value.length >= minimumLength && value.slice(0, minimumLength).every((item) => typeof item === 'number');
}

function isNumberSequence(value: unknown): value is ArrayLike<number> {
  return (Array.isArray(value) || ArrayBuffer.isView(value)) &&
    typeof (value as ArrayLike<unknown>).length === 'number' &&
    Array.from(value as ArrayLike<unknown>).every((item) => typeof item === 'number');
}

function hasCoordinates(values: readonly number[], offset: number, count: number): boolean {
  return values.length >= offset + count && values.slice(offset, offset + count).every(Number.isFinite);
}

function toPdfMatrix(value: readonly number[]): PdfMatrix {
  if (value.length < 6) return IDENTITY_MATRIX;
  return [value[0], value[1], value[2], value[3], value[4], value[5]];
}

function roundMatrix(matrix: PdfMatrix): PdfMatrix {
  return matrix.map(roundCoordinate) as unknown as PdfMatrix;
}

function roundCoordinate(value: number): number {
  return Math.round(value * 1000) / 1000;
}

function normalizeAngle(angle: number): number {
  let normalized = angle % 360;
  if (normalized > 180) normalized -= 360;
  if (normalized <= -180) normalized += 360;
  return normalized;
}
