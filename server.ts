import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { GoogleGenAI, Type, ThinkingLevel } from '@google/genai';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

// speechMetadata and speechConfig require v1beta on @google/genai >= 3.0.0
const ttsAi =
  process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'
    ? new GoogleGenAI({
        apiKey: process.env.GEMINI_API_KEY,
        apiVersion: 'v1beta',
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      })
    : null;

// ---------------------------------------------------------------------------
// Types matching WhiteboardAnimation.ai Headless API contract
// ---------------------------------------------------------------------------

type PlanKey = 'free' | 'starter' | 'pro';
type Permission = 'uploads:write' | 'drawings:create' | 'drawings:read';
type DrawingStage = 'input' | 'prepare' | 'line' | 'foreground' | 'encode' | 'plan' | 'store';

interface ApiKeyRecord {
  id: string;
  name: string;
  prefix: string;
  keyHash: string;
  ownerId: string;
  permissions: Permission[];
  createdAt: number;
  expiresAt: number | null;
  revokedAt: number | null;
  lastUsedAt: number | null;
  verifyWindowCount: number;
  verifyWindowResetAt: number;
}

interface UploadRecord {
  uploadId: string;
  ownerId: string;
  fileName: string;
  contentType: 'image/png' | 'image/jpeg' | 'image/webp';
  declaredSize: number;
  storageSig: string;
  status: 'pending' | 'uploaded' | 'ready';
  actualBytes: Buffer | null;
  width: number;
  height: number;
  createdAt: number;
}

interface DrawingSettingsWire {
  line_duration?: number;
  color_duration?: number;
  hold?: 0 | 0.08 | 0.16 | 0.32 | number;
  color_order?: 'subject' | 'natural' | 'regions' | 'background' | 'simultaneous' | 'per-subject';
  strategy?:
    | 'baseline'
    | 'regions'
    | 'attention'
    | 'step-by-step'
    | 'cohesion'
    | 'nearest-path'
    | 'sweep'
    | 'bottom-up'
    | 'left-to-right'
    | 'right-to-left'
    | 'diagonal'
    | 'center-out'
    | 'outside-in'
    | 'spiral'
    | 'detail'
    | 'fine-to-bold'
    | 'organic';
  style?: 'pencil' | 'colour' | 'line-art' | 'blueprint' | 'wash' | 'charcoal';
  ink_threshold?: number;
  ink_color?: string;
  subject_radius?: number;
  hd_mode?: boolean;
  brush?: {
    seed: number;
    size: number;
    swing: number;
  };
}

interface MenuOptionAllowed<T> {
  value: T;
  allowed: true;
}

interface MenuOptionBlocked<T> {
  value: T;
  allowed: false;
  reason: 'plan_required' | 'too_small';
}

type MenuOption<T> = MenuOptionAllowed<T> | MenuOptionBlocked<T>;

interface ExportOptions {
  aspect: Array<'original' | '16:9' | '9:16' | '1:1'>;
  background: MenuOption<'paper' | 'colour' | 'transparent' | 'layers'>[];
  format: Record<'paper' | 'colour' | 'transparent' | 'layers', Array<'mp4' | 'webm' | 'png'>>;
  resolution: Record<
    'original' | '16:9' | '9:16' | '1:1',
    MenuOption<'original' | '720p' | '1080p'>[]
  >;
  layers: { id: string; role: 'foreground' | 'background' }[];
  hand: string[];
  watermark: boolean;
}

interface DrawingRecord {
  drawingId: string;
  workId: string;
  ownerId: string;
  uploadId: string;
  title: string;
  settings: {
    line_duration: number;
    color_duration: number;
    hold: number;
    color_order: 'subject' | 'natural' | 'regions' | 'background' | 'simultaneous' | 'per-subject';
    strategy:
      | 'baseline'
      | 'regions'
      | 'attention'
      | 'step-by-step'
      | 'cohesion'
      | 'nearest-path'
      | 'sweep'
      | 'bottom-up'
      | 'left-to-right'
      | 'right-to-left'
      | 'diagonal'
      | 'center-out'
      | 'outside-in'
      | 'spiral'
      | 'detail'
      | 'fine-to-bold'
      | 'organic';
    style?: 'pencil' | 'colour' | 'line-art' | 'blueprint' | 'wash' | 'charcoal';
    ink_threshold?: number;
    ink_color?: string;
    subject_radius?: number;
    hd_mode?: boolean;
    brush: { seed: number; size: number; swing: number };
  };
  width: number;
  height: number;
  status: 'queued' | 'running' | 'succeeded' | 'failed';
  attempt: number;
  stageIndex: number;
  stageStartedAt: number;
  createdAt: number;
  error: {
    kind: 'input' | 'service' | 'offline' | 'busy';
    code: string;
    message: string;
    stage?: DrawingStage;
    traceId?: string;
  } | null;
  previewTicket: string;
  previewExpiresAt: number;
}

interface ExportChoice {
  format?: 'mp4' | 'webm' | 'png';
  resolution?: 'original' | '720p' | '1080p';
  aspect?: 'original' | '16:9' | '9:16' | '1:1';
  background?: 'paper' | 'colour' | 'transparent' | 'layers';
  colour?: string;
  skip?: string[];
  timing?: 'keep' | 'trim';
  hand?: string;
  hand_size?: number;
  hand_direction?: 'auto' | 'right' | 'bottom';
  hand_tilt?: number;
  trace?: boolean;
  include_table?: boolean;
}

interface RenderItemRecord {
  index: number;
  drawing_id: string;
  choice: ExportChoice;
  state: 'pending' | 'rendering' | 'saved' | 'failed';
  file_name: string | null;
  bytes: number | null;
  error: string | null;
  artifactBytes?: Buffer | null;
  artifactContentType?: string | null;
}

interface RenderRecord {
  renderId: string;
  ownerId: string;
  ticket: string;
  createdAt: number;
  expiresAt: number;
  items: RenderItemRecord[];
}

// ---------------------------------------------------------------------------
// In-Memory Workspace & Headless API Store
// ---------------------------------------------------------------------------

const WORKSPACE_ID = 'org:ks71d8mqhashbxc58ajhtd2ckd8j5680';
const STAGES: DrawingStage[] = ['input', 'prepare', 'line', 'foreground', 'encode', 'plan', 'store'];
const ALLOWED_HANDS = ['marker', 'pen', 'brush', 'pencil', 'left-marker', 'nib-only', 'none'];

let workspacePlan: PlanKey = 'pro';
const apiKeys = new Map<string, ApiKeyRecord>();
const apiKeysByHash = new Map<string, ApiKeyRecord>();
const uploads = new Map<string, UploadRecord>();
const drawings = new Map<string, DrawingRecord>();
const idempotencyMap = new Map<string, { drawingId: string; workId: string }>();
const renders = new Map<string, RenderRecord>();

function sha256Hex(val: string): string {
  return crypto.createHash('sha256').update(val).digest('hex');
}

function makeId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(8).toString('hex')}`;
}

function getOrigin(req: Request): string {
  if (process.env.APP_URL && process.env.APP_URL !== 'MY_APP_URL') {
    return process.env.APP_URL.replace(/\/+$/, '');
  }
  const proto = req.get('x-forwarded-proto') || req.protocol || 'http';
  const host = req.get('x-forwarded-host') || req.get('host') || `localhost:${PORT}`;
  return `${proto}://${host}`;
}

function sendApiError(
  res: Response,
  status: number,
  code: string,
  message: string,
  extra: Record<string, unknown> = {}
) {
  return res.status(status).json({
    error: {
      code,
      message,
      ...extra,
    },
  });
}

// Parse basic image dimensions from PNG/JPEG/WEBP binary headers
function inspectImageBuffer(buf: Buffer): { mime: string | null; width: number; height: number } {
  if (buf.length < 12) return { mime: null, width: 0, height: 0 };

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    const width = buf.length >= 24 ? buf.readUInt32BE(16) : 1024;
    const height = buf.length >= 24 ? buf.readUInt32BE(20) : 576;
    return { mime: 'image/png', width, height };
  }

  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    let offset = 2;
    let width = 1024;
    let height = 576;
    while (offset + 9 < buf.length) {
      if (buf[offset] !== 0xff) break;
      const marker = buf[offset + 1];
      const len = buf.readUInt16BE(offset + 2);
      if (marker >= 0xc0 && marker <= 0xc3) {
        height = buf.readUInt16BE(offset + 5);
        width = buf.readUInt16BE(offset + 7);
        break;
      }
      if (len < 2) break;
      offset += 2 + len;
    }
    return { mime: 'image/jpeg', width, height };
  }

  // WEBP: RIFF....WEBP
  if (
    buf.toString('ascii', 0, 4) === 'RIFF' &&
    buf.toString('ascii', 8, 12) === 'WEBP'
  ) {
    let width = 1024;
    let height = 576;
    const chunk = buf.toString('ascii', 12, 16);
    if (chunk === 'VP8X' && buf.length >= 30) {
      width = 1 + (buf[24] | (buf[25] << 8) | (buf[26] << 16));
      height = 1 + (buf[27] | (buf[28] << 8) | (buf[29] << 16));
    } else if (chunk === 'VP8 ' && buf.length >= 30) {
      width = buf.readUInt16LE(26) & 0x3fff;
      height = buf.readUInt16LE(28) & 0x3fff;
    } else if (chunk === 'VP8L' && buf.length >= 25) {
      const b0 = buf[21];
      const b1 = buf[22];
      const b2 = buf[23];
      const b3 = buf[24];
      width = 1 + (((b1 & 0x3f) << 8) | b0);
      height = 1 + (((b3 & 0x0f) << 10) | (b2 << 2) | ((b1 & 0xc0) >> 6));
    }
    return { mime: 'image/webp', width, height };
  }

  return { mime: null, width: 0, height: 0 };
}

function buildExportOptions(drawing: DrawingRecord, plan: PlanKey): ExportOptions {
  const shortSide = Math.min(drawing.width, drawing.height);
  const can1080 = plan === 'starter' || plan === 'pro';
  const canTransparent = plan === 'pro';
  const canLayers = plan === 'pro';

  const makeResOptions = (): MenuOption<'original' | '720p' | '1080p'>[] => [
    { value: 'original', allowed: true },
    shortSide >= 720
      ? { value: '720p', allowed: true }
      : { value: '720p', allowed: false, reason: 'too_small' },
    !can1080
      ? { value: '1080p', allowed: false, reason: 'plan_required' }
      : shortSide >= 1080
      ? { value: '1080p', allowed: true }
      : { value: '1080p', allowed: false, reason: 'too_small' },
  ];

  return {
    aspect: ['original', '16:9', '9:16', '1:1'],
    background: [
      { value: 'paper', allowed: true },
      { value: 'colour', allowed: true },
      canTransparent
        ? { value: 'transparent', allowed: true }
        : { value: 'transparent', allowed: false, reason: 'plan_required' },
      canLayers
        ? { value: 'layers', allowed: true }
        : { value: 'layers', allowed: false, reason: 'plan_required' },
    ],
    format: {
      paper: ['mp4', 'webm', 'png'],
      colour: ['mp4', 'webm', 'png'],
      transparent: ['webm', 'png'],
      layers: ['mp4', 'webm'],
    },
    resolution: {
      original: makeResOptions(),
      '16:9': makeResOptions(),
      '9:16': makeResOptions(),
      '1:1': makeResOptions(),
    },
    layers: [
      { id: 'bg-0', role: 'background' },
      { id: 'fg-0', role: 'foreground' },
    ],
    hand: ALLOWED_HANDS,
    watermark: plan === 'free',
  };
}

function advanceDrawingState(drawing: DrawingRecord): void {
  if (drawing.status === 'succeeded' || drawing.status === 'failed') return;
  const elapsed = Date.now() - drawing.createdAt;
  // Simulate swift realistic pipeline stages over ~2.2 seconds
  const stepMs = 300;
  const idx = Math.floor(elapsed / stepMs);
  if (idx >= STAGES.length) {
    drawing.status = 'succeeded';
    drawing.stageIndex = STAGES.length - 1;
    return;
  }
  drawing.status = idx === 0 && elapsed < 120 ? 'queued' : 'running';
  drawing.stageIndex = idx;
}

// Seed a default API key for convenient local testing inside /studio/api
function seedInitialApiKey() {
  if (apiKeys.size > 0) return;
  const rawKey = `lede_${crypto.randomBytes(20).toString('hex')}`;
  const rec: ApiKeyRecord = {
    id: makeId('key'),
    name: 'Studio Default Key',
    prefix: rawKey.slice(0, 12),
    keyHash: sha256Hex(rawKey),
    ownerId: WORKSPACE_ID,
    permissions: ['uploads:write', 'drawings:create', 'drawings:read'],
    createdAt: Date.now(),
    expiresAt: Date.now() + 90 * 86400 * 1000,
    revokedAt: null,
    lastUsedAt: null,
    verifyWindowCount: 0,
    verifyWindowResetAt: Date.now() + 60_000,
  };
  apiKeys.set(rec.id, rec);
  apiKeysByHash.set(rec.keyHash, rec);
}
seedInitialApiKey();

// ---------------------------------------------------------------------------
// Auth & Rate-Limit Middleware for /api/v1/*
// ---------------------------------------------------------------------------

interface AuthedRequest extends Request {
  apiKey?: ApiKeyRecord;
}

function requireApiKey(permission: Permission) {
  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    const authHeader = req.get('authorization') || '';
    const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
    if (!match) {
      return sendApiError(res, 401, 'invalid_api_key', 'Missing Bearer API key.');
    }

    const token = match[1].trim();
    const record = apiKeysByHash.get(sha256Hex(token));
    if (!record || record.revokedAt !== null) {
      return sendApiError(res, 401, 'invalid_api_key', 'API key is invalid or revoked.');
    }

    if (record.expiresAt !== null && Date.now() > record.expiresAt) {
      return sendApiError(res, 401, 'invalid_api_key', 'API key has expired.');
    }

    // 60 successful verifications before 60-second idle reset
    const now = Date.now();
    if (now > record.verifyWindowResetAt) {
      record.verifyWindowCount = 0;
    }
    record.verifyWindowResetAt = now + 60_000;
    if (record.verifyWindowCount >= 60) {
      const retryAfterSec = Math.max(1, Math.ceil((record.verifyWindowResetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      return sendApiError(res, 429, 'rate_limited', 'API key verification limit reached.', {
        retry_after_ms: retryAfterSec * 1000,
      });
    }
    record.verifyWindowCount += 1;
    record.lastUsedAt = now;

    // Plan check (checked on every request; key is NOT revoked if downgraded)
    if (workspacePlan !== 'pro') {
      return sendApiError(
        res,
        403,
        'plan_required',
        'A Pro plan is required for Headless API access.'
      );
    }

    if (!record.permissions.includes(permission)) {
      return sendApiError(
        res,
        401,
        'invalid_api_key',
        `API key lacks required permission: ${permission}`
      );
    }

    req.apiKey = record;
    next();
  };
}

// ---------------------------------------------------------------------------
// Kids Picture-to-Steps Analyzer (Gemini Vision)
// ---------------------------------------------------------------------------

type KidsStepPrimitiveRaw = {
  type?: string;
  cx?: number;
  cy?: number;
  r?: number;
  rx?: number;
  ry?: number;
  rotation?: number;
  x?: number;
  y?: number;
  w?: number;
  h?: number;
  radius?: number;
  points?: Array<{ x?: number; y?: number }>;
  closed?: boolean;
  startAngle?: number;
  endAngle?: number;
  x0?: number;
  y0?: number;
  x1?: number;
  y1?: number;
  outerR?: number;
  innerR?: number;
  starPoints?: number;
  size?: number;
};

function clampNorm(val: unknown, fallback = 0.5, min = 0.04, max = 0.96): number {
  const num = typeof val === 'number' && Number.isFinite(val) ? val : fallback;
  return Math.min(max, Math.max(min, Number(num.toFixed(3))));
}

function clampDim(val: unknown, fallback = 0.15, min = 0.015, max = 0.45): number {
  const num = typeof val === 'number' && Number.isFinite(val) ? val : fallback;
  return Math.min(max, Math.max(min, Number(num.toFixed(3))));
}

function sanitizeKidsPrimitive(raw: KidsStepPrimitiveRaw): Record<string, unknown> | null {
  const t = String(raw?.type || '').toLowerCase().trim();
  switch (t) {
    case 'circle':
      return {
        type: 'circle',
        cx: clampNorm(raw.cx, 0.5),
        cy: clampNorm(raw.cy, 0.5),
        r: clampDim(raw.r, 0.18, 0.015, 0.42),
      };
    case 'ellipse':
      return {
        type: 'ellipse',
        cx: clampNorm(raw.cx, 0.5),
        cy: clampNorm(raw.cy, 0.5),
        rx: clampDim(raw.rx, 0.22, 0.02, 0.44),
        ry: clampDim(raw.ry, 0.15, 0.02, 0.44),
        ...(typeof raw.rotation === 'number' && Number.isFinite(raw.rotation)
          ? { rotation: Number(raw.rotation.toFixed(3)) }
          : {}),
      };
    case 'rect':
      return {
        type: 'rect',
        x: clampNorm(raw.x, 0.3, 0.04, 0.9),
        y: clampNorm(raw.y, 0.3, 0.04, 0.9),
        w: clampDim(raw.w, 0.35, 0.03, 0.88),
        h: clampDim(raw.h, 0.28, 0.03, 0.88),
        radius: clampDim(raw.radius, 0.02, 0, 0.15),
      };
    case 'polygon': {
      const pts = Array.isArray(raw.points)
        ? raw.points
            .filter((p) => p && typeof p.x === 'number' && typeof p.y === 'number')
            .slice(0, 14)
            .map((p) => [clampNorm(p.x, 0.5, 0.03, 0.97), clampNorm(p.y, 0.5, 0.03, 0.97)])
        : [];
      if (pts.length < 2) return null;
      return {
        type: 'polygon',
        points: pts,
        closed: raw.closed !== false,
      };
    }
    case 'arc': {
      const startAngle =
        typeof raw.startAngle === 'number' && Number.isFinite(raw.startAngle) ? raw.startAngle : 0;
      const endAngle =
        typeof raw.endAngle === 'number' && Number.isFinite(raw.endAngle)
          ? raw.endAngle
          : Math.PI;
      return {
        type: 'arc',
        cx: clampNorm(raw.cx, 0.5),
        cy: clampNorm(raw.cy, 0.5),
        r: clampDim(raw.r, 0.12, 0.02, 0.4),
        startAngle: Number(startAngle.toFixed(3)),
        endAngle: Number(endAngle.toFixed(3)),
      };
    }
    case 'quadratic':
      return {
        type: 'quadratic',
        x0: clampNorm(raw.x0, 0.35),
        y0: clampNorm(raw.y0, 0.5),
        cx: clampNorm(raw.cx, 0.5),
        cy: clampNorm(raw.cy, 0.62),
        x1: clampNorm(raw.x1, 0.65),
        y1: clampNorm(raw.y1, 0.5),
      };
    case 'star':
      return {
        type: 'star',
        cx: clampNorm(raw.cx, 0.5),
        cy: clampNorm(raw.cy, 0.5),
        outerR: clampDim(raw.outerR, 0.18, 0.03, 0.4),
        innerR: clampDim(raw.innerR, 0.08, 0.015, 0.25),
        points:
          typeof raw.starPoints === 'number' && raw.starPoints >= 4 && raw.starPoints <= 10
            ? Math.round(raw.starPoints)
            : 5,
      };
    case 'heart':
      return {
        type: 'heart',
        cx: clampNorm(raw.cx, 0.5),
        cy: clampNorm(raw.cy, 0.5),
        size: clampDim(raw.size, 0.18, 0.03, 0.38),
      };
    default:
      return null;
  }
}

async function generateWithRetry<T>(fn: () => Promise<T>, maxRetries = 2): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err: unknown) {
      lastErr = err;
      const status =
        typeof (err as { status?: number })?.status === 'number'
          ? (err as { status: number }).status
          : 0;
      const retryable = status === 429 || status >= 500 || status === 0;
      if (!retryable || attempt === maxRetries) throw err;
      await new Promise((r) => setTimeout(r, 450 * Math.pow(2, attempt)));
    }
  }
  throw lastErr;
}

// ---------------------------------------------------------------------------
// Express App Setup
// ---------------------------------------------------------------------------

async function startServer() {
  const app = express();

  // Raw binary PUT handler for signed object storage BEFORE JSON parser
  app.put(
    '/api/v1/storage/:upload_id',
    express.raw({ type: '*/*', limit: '11mb' }),
    (req: Request, res: Response) => {
      if (req.get('authorization')) {
        return sendApiError(
          res,
          400,
          'unexpected_auth',
          'Do not attach the Authorization API key to signed upload URLs.'
        );
      }

      const uploadId = String(req.params.upload_id);
      const sig = String(req.query.sig || '');
      const rec = uploads.get(uploadId);

      if (!rec || rec.storageSig !== sig) {
        return sendApiError(res, 403, 'invalid_signature', 'Invalid or expired signed upload URL.');
      }

      const reqContentType = (req.get('content-type') || '').split(';')[0].trim().toLowerCase();
      if (reqContentType !== rec.contentType) {
        return sendApiError(
          res,
          400,
          'content_type_mismatch',
          `Expected Content-Type ${rec.contentType}.`
        );
      }

      const bodyBuf = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
      if (bodyBuf.length === 0 || bodyBuf.length > 10 * 1024 * 1024) {
        return sendApiError(res, 422, 'invalid_file_size', 'File size must be between 1 byte and 10 MiB.');
      }

      const inspected = inspectImageBuffer(bodyBuf);
      rec.actualBytes = bodyBuf;
      rec.width = inspected.width || 1024;
      rec.height = inspected.height || 576;
      rec.status = 'uploaded';

      return res.status(200).end();
    }
  );

  // Raw binary PUT handler for caching rendered browser artifacts BEFORE JSON parser
  app.put(
    '/api/ticket/render/:id/artifact/:index',
    express.raw({ type: '*/*', limit: '50mb' }),
    (req: Request, res: Response) => {
      const renderRec = renders.get(String(req.params.id));
      const ticket = String(req.query.t || '');
      if (!renderRec || renderRec.ticket !== ticket) {
        return sendApiError(res, 401, 'invalid_ticket', 'Invalid render link ticket.');
      }
      if (Date.now() > renderRec.expiresAt) {
        return sendApiError(res, 410, 'link_expired', 'Render link has expired.');
      }
      const index = Number(req.params.index);
      const item = renderRec.items.find((i) => i.index === index);
      if (!item) {
        return sendApiError(res, 404, 'not_found', 'Render item not found.');
      }
      const bodyBuf = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
      if (bodyBuf.length === 0) {
        return sendApiError(res, 422, 'invalid_file_size', 'Empty artifact payload.');
      }
      item.artifactBytes = bodyBuf;
      item.artifactContentType = req.get('content-type') || 'application/octet-stream';
      return res.status(200).json({ ok: true, bytes: bodyBuf.length });
    }
  );

  // Dedicated JSON parser & Gemini Vision endpoint for Kids Picture-to-Steps guide
  app.post(
    '/api/kids/analyze-drawing',
    (req: Request, res: Response, next: NextFunction) => {
      express.json({ limit: '6mb' })(req, res, (err) => {
        if (err) {
          return sendApiError(res, 400, 'invalid_json', 'Picture payload is too large or malformed.');
        }
        next();
      });
    },
    async (req: Request, res: Response) => {
      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
        return sendApiError(
          res,
          503,
          'missing_api_key',
          'Gemini API key is not configured. Check GEMINI_API_KEY in Settings > Secrets.'
        );
      }

      const imageDataUrl = typeof req.body?.imageDataUrl === 'string' ? req.body.imageDataUrl : '';
      const ageLevel =
        req.body?.ageLevel === 'explorer' || req.body?.ageLevel === 'artist'
          ? req.body.ageLevel
          : 'beginner';
      const drawingDifficulty =
        req.body?.drawingDifficulty === 'detailed' ? 'detailed' : 'simple';
      const titleHint = typeof req.body?.titleHint === 'string' ? req.body.titleHint.trim() : '';

      const dataMatch = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/.exec(
        imageDataUrl
      );
      if (!dataMatch) {
        return sendApiError(
          res,
          422,
          'invalid_image',
          'Please upload a valid PNG, JPEG, or WEBP picture.'
        );
      }

      const mimeType = dataMatch[1];
      const base64Data = dataMatch[2];

      const ageGuidance =
        ageLevel === 'beginner'
          ? 'Ages 3-5 (Beginner): Break the picture into 2 to 3 super simple steps using big basic shapes (circles, ovals, squares, triangles).'
          : ageLevel === 'explorer'
          ? 'Ages 6-8 (Explorer): Break the picture into 3 to 4 easy cartoon steps from big base shapes to friendly details.'
          : 'Ages 9-12 (Artist): Break the picture into 4 to 5 clear progressive steps from main shapes to charming details.';

      const difficultyGuidance =
        drawingDifficulty === 'detailed'
          ? 'Drawing Difficulty = DETAILED: Include finer, more precise strokes and secondary parts (add 4 to 6 structured steps with thoughtful details like eyes, fins, stripes, petals, windows, or outline trim).'
          : 'Drawing Difficulty = SIMPLE: Use fewer, broader strokes and big bold primary shapes (keep to 2 to 3 broad, easy steps and skip tiny details).';

      const systemInstruction = `You are a cheerful children's art teacher helping kids draw whatever is inside the uploaded picture.
Look carefully at the main subject in the uploaded image and explain how to draw it using simple shapes, matching this exact warm, crystal-clear tone and structure:

Example for a fish:
- Step 1 instruction: "Draw a big oval for the fish body."
  hint: "Make it wide like a smooth pebble."
- Step 2 instruction: "Add a triangle tail and one little eye!"
  hint: "Attach the triangle at the back of the oval."

Rules:
1. ${ageGuidance}
2. ${difficultyGuidance}
3. Every instruction must be 1 short friendly sentence naming the simple shape and what part of the picture it makes (e.g., "Draw a big circle for the cat head.", "Add two pointy triangle ears on top!").
4. Every hint must be 1 short playful spatial tip telling the child how big or where to attach it (e.g., "Make it wide like a smooth pebble.", "Attach the triangle at the back of the oval.").
5. Coordinates in primitives use a normalized square canvas from 0.0 to 1.0 (x left->right, y top->bottom, center ~ 0.5, 0.5). Align the geometric primitives accurately with the subject's position and proportions in the uploaded image!
6. Keep primitives simple and clean: use type "circle", "ellipse", "rect", "polygon" (with points array [{x,y}]), "arc" (angles in radians), "quadratic", "star", or "heart".
7. Provide 3 to 5 bright hex colors in suggestedColors that match the colors in the uploaded picture.
8. Provide 3 short, cheerful, true fun facts in funFacts about the main subject in the uploaded picture (suitable for a "Did you know?" popup for kids aged 4-12 — e.g. if it is a fish, share real facts about fish). Keep each fact 1-2 short, simple sentences without starting with "Did you know?".`;

      try {
        const ai = new GoogleGenAI({
          apiKey,
          httpOptions: {
            headers: {
              'User-Agent': 'aistudio-build',
            },
          },
        });

        const promptText = titleHint
          ? `Look at this uploaded picture (hint: "${titleHint}"). Tell a child how to draw it step by step with simple shapes, instructions, hints, and normalized shape coordinates.`
          : 'Look at this uploaded picture. Tell a child how to draw it step by step with simple shapes, instructions, hints, and normalized shape coordinates.';

        const response = await generateWithRetry(() =>
          ai.models.generateContent({
            model: 'gemini-4-hydrogen',
            contents: {
              parts: [
                {
                  inlineData: {
                    mimeType,
                    data: base64Data,
                  },
                },
                { text: promptText },
              ],
            },
            config: {
              systemInstruction,
              thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  title: {
                    type: Type.STRING,
                    description: 'Short kid-friendly title for the picture (2-4 words).',
                  },
                  summary: {
                    type: Type.STRING,
                    description:
                      'One cheerful sentence naming what is in the picture and how we will draw it.',
                  },
                  category: {
                    type: Type.STRING,
                    description:
                      'One of: animals, characters, vehicles, nature, food, buildings, letters.',
                  },
                  suggestedColors: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING },
                    description: '3 to 5 hex colors like #38BDF8 matching the picture.',
                  },
                  funFacts: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING },
                    description:
                      '3 short, cheerful, kid-friendly fun facts about the subject in the picture (without leading "Did you know?").',
                  },
                  steps: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        instruction: { type: Type.STRING },
                        hint: { type: Type.STRING },
                        primitives: {
                          type: Type.ARRAY,
                          items: {
                            type: Type.OBJECT,
                            properties: {
                              type: {
                                type: Type.STRING,
                                description:
                                  'circle, ellipse, rect, polygon, arc, quadratic, star, or heart',
                              },
                              cx: { type: Type.NUMBER },
                              cy: { type: Type.NUMBER },
                              r: { type: Type.NUMBER },
                              rx: { type: Type.NUMBER },
                              ry: { type: Type.NUMBER },
                              rotation: { type: Type.NUMBER },
                              x: { type: Type.NUMBER },
                              y: { type: Type.NUMBER },
                              w: { type: Type.NUMBER },
                              h: { type: Type.NUMBER },
                              radius: { type: Type.NUMBER },
                              points: {
                                type: Type.ARRAY,
                                items: {
                                  type: Type.OBJECT,
                                  properties: {
                                    x: { type: Type.NUMBER },
                                    y: { type: Type.NUMBER },
                                  },
                                  required: ['x', 'y'],
                                },
                              },
                              closed: { type: Type.BOOLEAN },
                              startAngle: { type: Type.NUMBER },
                              endAngle: { type: Type.NUMBER },
                              x0: { type: Type.NUMBER },
                              y0: { type: Type.NUMBER },
                              x1: { type: Type.NUMBER },
                              y1: { type: Type.NUMBER },
                              outerR: { type: Type.NUMBER },
                              innerR: { type: Type.NUMBER },
                              starPoints: { type: Type.INTEGER },
                              size: { type: Type.NUMBER },
                            },
                            required: ['type'],
                          },
                        },
                      },
                      required: ['instruction', 'hint', 'primitives'],
                    },
                  },
                },
                required: ['title', 'summary', 'category', 'suggestedColors', 'funFacts', 'steps'],
              },
            },
          })
        );

        const rawText = (response.text ?? '').trim();
        if (!rawText) {
          return sendApiError(
            res,
            502,
            'empty_analysis',
            'Could not read drawing steps from this image. Please try another clear picture.'
          );
        }

        const parsed = JSON.parse(rawText) as {
          title?: string;
          summary?: string;
          category?: string;
          suggestedColors?: string[];
          funFacts?: string[];
          steps?: Array<{
            instruction?: string;
            hint?: string;
            primitives?: KidsStepPrimitiveRaw[];
          }>;
        };

        const validCategories = new Set([
          'animals',
          'characters',
          'vehicles',
          'nature',
          'food',
          'buildings',
          'letters',
        ]);
        const category = validCategories.has(String(parsed.category || '').toLowerCase())
          ? String(parsed.category).toLowerCase()
          : 'characters';

        const suggestedColors = Array.isArray(parsed.suggestedColors)
          ? parsed.suggestedColors
              .filter((c) => typeof c === 'string' && /^#[0-9a-fA-F]{6}$/.test(c.trim()))
              .slice(0, 5)
          : [];
        if (suggestedColors.length === 0) {
          suggestedColors.push('#38BDF8', '#F97316', '#FACC15');
        }

        const funFacts = Array.isArray(parsed.funFacts)
          ? parsed.funFacts
              .filter((f): f is string => typeof f === 'string' && f.trim().length > 6)
              .map((f) => f.trim().replace(/^did you know\??\s*/i, ''))
              .slice(0, 4)
          : [];

        const cleanSteps = (Array.isArray(parsed.steps) ? parsed.steps : [])
          .slice(0, 6)
          .map((step, idx) => {
            const primitives = (Array.isArray(step.primitives) ? step.primitives : [])
              .map(sanitizeKidsPrimitive)
              .filter((p): p is Record<string, unknown> => p !== null);
            return {
              instruction:
                typeof step.instruction === 'string' && step.instruction.trim()
                  ? step.instruction.trim()
                  : `Draw step ${idx + 1} shapes.`,
              hint:
                typeof step.hint === 'string' && step.hint.trim()
                  ? step.hint.trim()
                  : 'Take your time and draw smooth simple shapes.',
              primitives,
            };
          })
          .filter((s) => s.primitives.length > 0);

        if (cleanSteps.length === 0) {
          return sendApiError(
            res,
            502,
            'no_steps_detected',
            'Could not break this picture into clear simple shapes. Try a clearer image with one main subject.'
          );
        }

        return res.json({
          title:
            typeof parsed.title === 'string' && parsed.title.trim()
              ? parsed.title.trim().slice(0, 60)
              : titleHint || 'My Picture',
          summary:
            typeof parsed.summary === 'string' && parsed.summary.trim()
              ? parsed.summary.trim()
              : 'Let us draw this picture together one easy shape at a time!',
          category,
          suggestedColors,
          funFacts,
          steps: cleanSteps,
        });
      } catch (err: unknown) {
        const status =
          typeof (err as { status?: number })?.status === 'number'
            ? (err as { status: number }).status
            : 500;
        const rawMsg = err instanceof Error ? err.message : 'Failed to analyze uploaded picture.';
        if (status === 400 || status === 403) {
          return sendApiError(
            res,
            status,
            'api_key_error',
            'Could not verify the Gemini API key. Check Settings > Secrets.'
          );
        }
        if (status === 429) {
          return sendApiError(
            res,
            429,
            'rate_limited',
            'Too many picture requests right now. Please wait a few seconds and try again.'
          );
        }
        return sendApiError(res, 502, 'analysis_failed', rawMsg);
      }
    }
  );

  const sanitizePromptSvg = (rawSvg: string): string | null => {
    const trimmed = rawSvg.trim();
    const match = /<svg\b[^>]*>[\s\S]*<\/svg>/i.exec(trimmed);
    if (!match) return null;
    let svg = match[0];

    // Strip dangerous/non-vector tags and event/URL handlers
    svg = svg.replace(/<(script|foreignObject|image|iframe|object|embed|style|link|meta)\b[\s\S]*?<\/\1>/gi, '');
    svg = svg.replace(/<(script|foreignObject|image|iframe|object|embed|style|link|meta)\b[^>]*\/?>/gi, '');
    svg = svg.replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');
    svg = svg.replace(/\s(?:href|xlink:href)\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');
    svg = svg.replace(/javascript:/gi, '');

    // Ensure normalized 1024x576 viewBox & namespace
    svg = svg.replace(/<svg\b([^>]*)>/i, (_full, attrs: string) => {
      const cleanedAttrs = attrs
        .replace(/\swidth\s*=\s*(?:"[^"]*"|'[^']*')/gi, '')
        .replace(/\sheight\s*=\s*(?:"[^"]*"|'[^']*')/gi, '')
        .replace(/\sviewBox\s*=\s*(?:"[^"]*"|'[^']*')/gi, '')
        .replace(/\sxmlns\s*=\s*(?:"[^"]*"|'[^']*')/gi, '');
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 576" width="1024" height="576"${cleanedAttrs}><rect x="0" y="0" width="1024" height="576" fill="#FFFFFF" />`;
    });

    if (svg.length < 80) return null;
    return svg;
  };

  // Prompt-to-Draw endpoint: reads the user's text prompt via gemini-4-hydrogen and creates a drawable illustration
  app.post(
    '/api/drawings/from-prompt',
    (req: Request, res: Response, next: NextFunction) => {
      express.json({ limit: '512kb' })(req, res, (err) => {
        if (err) {
          return sendApiError(res, 400, 'invalid_json', 'Prompt request payload is malformed.');
        }
        next();
      });
    },
    async (req: Request, res: Response) => {
      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
        return sendApiError(
          res,
          503,
          'missing_api_key',
          'Gemini API key is not configured. Check GEMINI_API_KEY in Settings > Secrets.'
        );
      }

      const rawPrompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim() : '';
      if (rawPrompt.length < 2 || rawPrompt.length > 600) {
        return sendApiError(
          res,
          422,
          'invalid_prompt',
          'Please describe what you want to draw (between 2 and 600 characters).'
        );
      }

      const stylePreference: 'auto' | 'pencil' | 'colour' =
        req.body?.stylePreference === 'pencil' || req.body?.stylePreference === 'colour'
          ? req.body.stylePreference
          : 'auto';

      const colorGuidance =
        stylePreference === 'pencil'
          ? 'Keep all object fills pure white (#FFFFFF) or clean paper white with expressive black/charcoal outlines (stroke="#1A1916", stroke-width="5") and simple clean interior line details so it looks like a crisp teaching pencil drawing.'
          : stylePreference === 'colour'
          ? 'Fill each object cleanly with harmonious, clear, appealing flat colors (avoid muddy gradients) AND give every object crisp dark outlines (stroke="#1A1916", stroke-width="4.5" to "6", stroke-linecap="round", stroke-linejoin="round") so both sketch tracing and color reveal look sharp.'
          : 'Unless the user explicitly asks for black-and-white/pencil/line-art only, use clean harmonious flat fills paired with crisp dark outlines (stroke="#1A1916", stroke-width="4.5" to "6"). If the user asks for a simple pencil sketch or line drawing, keep fills #FFFFFF with clean crisp outlines.';

      const systemInstruction = `You are a master editorial & storybook vector illustrator for a whiteboard step-by-step drawing studio.
Read the user's description carefully—every object, pose, setting, count, and detail—and create a clean, immediately recognizable, well-proportioned vector illustration in SVG markup.

Strict Illustration Rules:
1. Output a complete, self-contained <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 576" width="1024" height="576">...<\/svg> element.
2. Start with a pure solid white background rect (<rect x="0" y="0" width="1024" height="576" fill="#FFFFFF" />). Do NOT paint a dark full-bleed background box that hides white space; leave clean breathing room around the scene.
3. Frame the main subject(s) generously in the center (~65% to 82% of the canvas), keeping at least 48px clear margin from edges.
4. Separate each distinct object or figure into clear <g id="..."> groups (for example: hills, sun, house-body, roof, tree, character, boat) ordered cleanly from back to front.
5. ${colorGuidance}
6. Use smooth, well-crafted <path>, <circle>, <ellipse>, <rect>, <polygon>, <polyline>, and <line> shapes with round caps and joins (stroke-linecap="round" stroke-linejoin="round"). Avoid cluttered tiny dots or messy micro-scribbles so a drawing hand can smoothly trace each object one by one.
7. NEVER include <text>, <image>, <foreignObject>, <script>, event attributes, or external URLs.
8. Include a short friendly 2-5 word title and a 1-2 sentence narration describing the scene as it is drawn.`;

      try {
        const ai = new GoogleGenAI({
          apiKey,
          httpOptions: {
            headers: {
              'User-Agent': 'aistudio-build',
            },
          },
        });

        const response = await generateWithRetry(() =>
          ai.models.generateContent({
            model: 'gemini-4-hydrogen',
            contents: `Read this drawing prompt carefully and draw the exact scene described:\n"${rawPrompt}"`,
            config: {
              systemInstruction,
              thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  title: {
                    type: Type.STRING,
                    description: 'Short clear 2-5 word title for the illustration.',
                  },
                  narration: {
                    type: Type.STRING,
                    description: '1-2 short friendly sentences describing what is drawn on screen.',
                  },
                  suggestedStyle: {
                    type: Type.STRING,
                    description: 'Either "pencil" or "colour".',
                  },
                  svgMarkup: {
                    type: Type.STRING,
                    description:
                      'Complete valid <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 576" width="1024" height="576">...</svg> artwork matching the prompt.',
                  },
                },
                required: ['title', 'narration', 'suggestedStyle', 'svgMarkup'],
              },
            },
          })
        );

        const rawJson = (response.text ?? '{}').trim();
        const parsed = JSON.parse(rawJson) as {
          title?: string;
          narration?: string;
          suggestedStyle?: string;
          svgMarkup?: string;
        };

        const sanitizedSvg =
          typeof parsed.svgMarkup === 'string' ? sanitizePromptSvg(parsed.svgMarkup) : null;
        if (!sanitizedSvg) {
          return sendApiError(
            res,
            502,
            'invalid_svg_output',
            'Could not generate a clean illustration for that prompt. Try rephrasing with clearer visual objects.'
          );
        }

        const suggestedStyle: 'pencil' | 'colour' =
          stylePreference === 'pencil'
            ? 'pencil'
            : stylePreference === 'colour'
            ? 'colour'
            : parsed.suggestedStyle === 'pencil'
            ? 'pencil'
            : 'colour';

        return res.json({
          title:
            typeof parsed.title === 'string' && parsed.title.trim()
              ? parsed.title.trim().slice(0, 72)
              : rawPrompt.slice(0, 48),
          narration:
            typeof parsed.narration === 'string' && parsed.narration.trim()
              ? parsed.narration.trim().slice(0, 280)
              : '',
          suggestedStyle,
          svgMarkup: sanitizedSvg,
        });
      } catch (err: unknown) {
        const status =
          typeof (err as { status?: number })?.status === 'number'
            ? (err as { status: number }).status
            : 500;
        const rawMsg = err instanceof Error ? err.message : 'Failed to draw from prompt.';
        if (status === 400 || status === 403) {
          return sendApiError(
            res,
            status,
            'api_key_error',
            'Could not verify the Gemini API key. Check Settings > Secrets.'
          );
        }
        if (status === 429) {
          return sendApiError(
            res,
            429,
            'rate_limited',
            'Too many drawing requests right now. Please wait a few seconds and try again.'
          );
        }
        return sendApiError(res, 502, 'prompt_draw_failed', rawMsg);
      }
    }
  );

  // Human Voiceover TTS endpoint using gemini-3.8-flash-lite-tts
  app.post(
    '/api/voiceover/generate',
    (req: Request, res: Response, next: NextFunction) => {
      express.json({ limit: '512kb' })(req, res, (err) => {
        if (err) {
          return sendApiError(res, 400, 'invalid_json', 'Voiceover request payload is malformed.');
        }
        next();
      });
    },
    async (req: Request, res: Response) => {
      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey || apiKey === 'MY_GEMINI_API_KEY' || !ttsAi) {
        return sendApiError(
          res,
          503,
          'missing_api_key',
          'Gemini API key is not configured. Check GEMINI_API_KEY in Settings > Secrets.'
        );
      }

      const rawText = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
      if (rawText.length < 2 || rawText.length > 2500) {
        return sendApiError(
          res,
          422,
          'invalid_script',
          'Please enter between 2 and 2500 characters of narration script for voiceover.'
        );
      }

      const allowedVoices = new Set(['Kore', 'Zephyr', 'Puck', 'Charon', 'Fenrir']);
      const voiceName =
        typeof req.body?.voiceName === 'string' && allowedVoices.has(req.body.voiceName)
          ? req.body.voiceName
          : 'Kore';

      const stylePrompt =
        typeof req.body?.style === 'string' && req.body.style.trim()
          ? req.body.style.trim().slice(0, 120)
          : 'Warm, natural human drawing tutorial narrator, clear and friendly pace';

      try {
        const interaction = await generateWithRetry(() =>
          ttsAi.interactions.create({
            model: 'gemini-3.8-flash-lite-tts',
            input: [
              {
                type: 'text',
                text: rawText,
                annotations: [
                  {
                    type: 'speech_metadata',
                    style: stylePrompt,
                  },
                ],
              },
            ],
            response_format: { type: 'audio' },
            generation_config: {
              speech_config: [
                {
                  language: 'en-US',
                  voice: voiceName,
                },
              ],
            },
            store: false,
          })
        );

        if (interaction.errors && interaction.errors.length > 0) {
          throw new Error(interaction.errors[0]?.message || 'Voiceover synthesis failed.');
        }

        const base64Audio = interaction.output_audio?.data;
        if (!base64Audio) {
          return sendApiError(
            res,
            502,
            'empty_tts_output',
            'Could not synthesize audio for that script. Try shortening or editing the narration text.'
          );
        }

        return res.json({
          mimeType: interaction.output_audio?.mime_type || 'audio/wav',
          audioBase64: base64Audio,
          voiceName,
        });
      } catch (err: unknown) {
        const status =
          typeof (err as { status?: number })?.status === 'number'
            ? (err as { status: number }).status
            : 500;
        const rawMsg = err instanceof Error ? err.message : 'Failed to generate human voiceover.';
        if (status === 400 || status === 403) {
          return sendApiError(
            res,
            status,
            'api_key_error',
            'Could not verify the Gemini API key. Check Settings > Secrets.'
          );
        }
        if (status === 429) {
          return sendApiError(
            res,
            429,
            'rate_limited',
            'Too many voiceover requests right now. Please wait a few seconds and try again.'
          );
        }
        return sendApiError(res, 502, 'voiceover_failed', rawMsg);
      }
    }
  );

  // Auto YouTube Title, Description, Hashtags & Thumbnail Headline Generator
  app.post(
    '/api/youtube-kit/generate',
    (req: Request, res: Response, next: NextFunction) => {
      express.json({ limit: '512kb' })(req, res, (err) => {
        if (err) {
          return sendApiError(res, 400, 'invalid_json', 'Request payload is malformed.');
        }
        next();
      });
    },
    async (req: Request, res: Response) => {
      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
        return sendApiError(
          res,
          503,
          'missing_api_key',
          'Gemini API key is not configured. Check GEMINI_API_KEY in Settings > Secrets.'
        );
      }

      const title = typeof req.body?.title === 'string' ? req.body.title.trim().slice(0, 120) : 'Drawing Tutorial';
      const script = typeof req.body?.script === 'string' ? req.body.script.trim().slice(0, 2000) : '';
      const format = req.body?.format === '16:9' ? '16:9 YouTube Video' : '9:16 YouTube Shorts';
      const style = typeof req.body?.style === 'string' ? req.body.style.trim().slice(0, 40) : 'whiteboard animation';
      const scenes: Array<{ title?: string; durationSec?: number; captionText?: string }> =
        Array.isArray(req.body?.scenes) ? req.body.scenes.slice(0, 12) : [];

      const sceneSummary = scenes.length
        ? scenes
            .map((s, idx) => `Scene ${idx + 1}: ${s.title || 'Scene'} (${Number(s.durationSec) || 6}s) - ${s.captionText || ''}`)
            .join('\n')
        : '';

      try {
        const kitAi = new GoogleGenAI({
          apiKey,
          httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
        });

        const prompt = [
          `Generate a high-converting YouTube metadata kit for a ${format} whiteboard drawing animation.`,
          `Artwork Title: ${title}`,
          `Drawing Style: ${style}`,
          script ? `Narration / Caption Script:\n${script}` : '',
          sceneSummary ? `Scenes Breakdown:\n${sceneSummary}` : '',
          'Return punchy, curiosity-driven titles (no clickbait lies), a clear engaging description with a CTA to subscribe/comment, 8-10 relevant hashtags (starting with #), comma-separated tags, and a bold 2-4 word thumbnail headline.',
        ]
          .filter(Boolean)
          .join('\n\n');

        const interaction = await generateWithRetry(() =>
          kitAi.interactions.create({
            model: 'gemini-helium',
            input: prompt,
            system_instruction:
              'You are a YouTube Shorts and art tutorial growth strategist. Output crisp, accurate JSON matching the requested schema.',
            response_format: {
              type: 'text',
              mime_type: 'application/json',
              schema: {
                type: 'object',
                properties: {
                  titles: {
                    type: 'array',
                    items: { type: 'string' },
                    description: '4 catchy YouTube title options under 70 characters.',
                  },
                  description: {
                    type: 'string',
                    description: 'Engaging 2-3 paragraph video description with a subscribe/comment call to action.',
                  },
                  hashtags: {
                    type: 'array',
                    items: { type: 'string' },
                    description: '8-10 relevant hashtags each starting with #.',
                  },
                  tags: {
                    type: 'string',
                    description: 'Comma-separated YouTube Studio search tags (under 400 chars).',
                  },
                  thumbnailHeadline: {
                    type: 'string',
                    description: 'Short high-impact 2-4 word uppercase headline for the thumbnail.',
                  },
                },
                required: ['titles', 'description', 'hashtags', 'tags', 'thumbnailHeadline'],
              },
            },
            generation_config: { thinking_level: 'low' },
            store: false,
          })
        );

        const rawJson = interaction.output_text?.trim() || '{}';
        const parsed = JSON.parse(rawJson) as {
          titles?: string[];
          description?: string;
          hashtags?: string[];
          tags?: string;
          thumbnailHeadline?: string;
        };

        return res.json({
          titles: Array.isArray(parsed.titles) && parsed.titles.length > 0
            ? parsed.titles.slice(0, 5)
            : [`How I Drew ${title} Step by Step`],
          description: typeof parsed.description === 'string' ? parsed.description : '',
          hashtags: Array.isArray(parsed.hashtags) ? parsed.hashtags.slice(0, 12) : [],
          tags: typeof parsed.tags === 'string' ? parsed.tags : '',
          thumbnailHeadline:
            typeof parsed.thumbnailHeadline === 'string' && parsed.thumbnailHeadline.trim()
              ? parsed.thumbnailHeadline.trim().slice(0, 32)
              : 'WATCH THIS!',
        });
      } catch (err: unknown) {
        const status =
          typeof (err as { status?: number })?.status === 'number'
            ? (err as { status: number }).status
            : 500;
        const msg = err instanceof Error ? err.message : 'Failed to generate YouTube kit.';
        if (status === 400 || status === 403) {
          return sendApiError(res, status, 'api_key_error', 'Could not verify the Gemini API key. Check Settings > Secrets.');
        }
        if (status === 429) {
          return sendApiError(res, 429, 'rate_limited', 'Too many requests right now. Please try again in a few seconds.');
        }
        return sendApiError(res, 502, 'youtube_kit_failed', msg);
      }
    }
  );

  // JSON parser with explicit 400 error on malformed JSON
  app.use((req: Request, res: Response, next: NextFunction) => {
    express.json({ limit: '2mb' })(req, res, (err) => {
      if (err) {
        return sendApiError(res, 400, 'invalid_json', 'Malformed JSON request body.');
      }
      next();
    });
  });

  // -------------------------------------------------------------------------
  // Studio Workspace Management Endpoints (for /studio/api UI)
  // -------------------------------------------------------------------------

  app.get('/api/studio/config', (_req: Request, res: Response) => {
    const keys = Array.from(apiKeys.values())
      .sort((a, b) => b.createdAt - a.createdAt)
      .map((k) => ({
        id: k.id,
        name: k.name,
        prefix: k.prefix,
        permissions: k.permissions,
        createdAt: k.createdAt,
        expiresAt: k.expiresAt,
        revokedAt: k.revokedAt,
        lastUsedAt: k.lastUsedAt,
      }));

    const drawingList = Array.from(drawings.values())
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, 30)
      .map((d) => {
        advanceDrawingState(d);
        return {
          drawing_id: d.drawingId,
          work_id: d.workId,
          title: d.title,
          status: d.status,
          width: d.width,
          height: d.height,
          created_at: d.createdAt,
          preview_path: `/preview/${d.drawingId}#t=${d.previewTicket}`,
          expires_at: new Date(d.previewExpiresAt).toISOString(),
        };
      });

    const renderList = Array.from(renders.values())
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, 20)
      .map((r) => ({
        render_id: r.renderId,
        url_path: `/render/${r.renderId}#t=${r.ticket}`,
        expires_at: new Date(r.expiresAt).toISOString(),
        expired: Date.now() > r.expiresAt,
        done: r.items.every((i) => i.state === 'saved' || i.state === 'failed'),
        items: r.items.map((i) => ({
          drawing_id: i.drawing_id,
          state: i.state,
          file_name: i.file_name,
          bytes: i.bytes,
          error: i.error,
        })),
      }));

    res.json({
      plan: workspacePlan,
      keys,
      drawings: drawingList,
      renders: renderList,
    });
  });

  app.post('/api/studio/plan', (req: Request, res: Response) => {
    const nextPlan = req.body?.plan as PlanKey;
    if (!['free', 'starter', 'pro'].includes(nextPlan)) {
      return sendApiError(res, 422, 'invalid_plan', 'Plan must be free, starter, or pro.');
    }
    workspacePlan = nextPlan;
    res.json({ plan: workspacePlan });
  });

  app.post('/api/studio/keys', (req: Request, res: Response) => {
    if (workspacePlan !== 'pro') {
      return sendApiError(res, 403, 'plan_required', 'Creating an API key requires the Pro plan.');
    }
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    if (!name || name.length > 80) {
      return sendApiError(res, 422, 'invalid_name', 'Key name must be 1–80 characters.');
    }

    const expiryDays = req.body?.expiryDays;
    let expiresAt: number | null = null;
    if (expiryDays === 30 || expiryDays === 90 || expiryDays === 365) {
      expiresAt = Date.now() + expiryDays * 86400 * 1000;
    } else if (expiryDays !== null && expiryDays !== 'none' && expiryDays !== undefined) {
      return sendApiError(res, 422, 'invalid_expiry', 'Expiry must be 30, 90, 365, or none.');
    }

    const requestedPerms = Array.isArray(req.body?.permissions)
      ? req.body.permissions.filter((p: unknown): p is Permission =>
          p === 'uploads:write' || p === 'drawings:create' || p === 'drawings:read'
        )
      : (['uploads:write', 'drawings:create', 'drawings:read'] as Permission[]);

    const rawKey = `lede_${crypto.randomBytes(24).toString('hex')}`;
    const record: ApiKeyRecord = {
      id: makeId('key'),
      name,
      prefix: rawKey.slice(0, 12),
      keyHash: sha256Hex(rawKey),
      ownerId: WORKSPACE_ID,
      permissions: requestedPerms.length > 0 ? requestedPerms : ['drawings:read'],
      createdAt: Date.now(),
      expiresAt,
      revokedAt: null,
      lastUsedAt: null,
      verifyWindowCount: 0,
      verifyWindowResetAt: Date.now() + 60_000,
    };

    apiKeys.set(record.id, record);
    apiKeysByHash.set(record.keyHash, record);

    res.status(201).json({
      id: record.id,
      name: record.name,
      prefix: record.prefix,
      raw_key: rawKey,
      permissions: record.permissions,
      createdAt: record.createdAt,
      expiresAt: record.expiresAt,
    });
  });

  app.post('/api/studio/keys/:id/revoke', (req: Request, res: Response) => {
    const key = apiKeys.get(String(req.params.id));
    if (!key) return sendApiError(res, 404, 'not_found', 'API key not found.');
    key.revokedAt = Date.now();
    res.json({ id: key.id, revokedAt: key.revokedAt });
  });

  // -------------------------------------------------------------------------
  // Headless API v1 Endpoints
  // -------------------------------------------------------------------------

  // 1. POST /api/v1/uploads
  app.post('/api/v1/uploads', requireApiKey('uploads:write'), (req: AuthedRequest, res: Response) => {
    const fileName = typeof req.body?.file_name === 'string' ? req.body.file_name.trim() : '';
    const contentType = req.body?.content_type;
    const size = req.body?.size;

    if (!fileName || fileName.length > 120) {
      return sendApiError(res, 422, 'invalid_input', 'file_name must be 1–120 characters.', {
        operation: 'uploads.create',
      });
    }

    if (
      contentType !== 'image/png' &&
      contentType !== 'image/jpeg' &&
      contentType !== 'image/webp'
    ) {
      return sendApiError(
        res,
        422,
        'invalid_input',
        'content_type must be image/png, image/jpeg, or image/webp.',
        { operation: 'uploads.create' }
      );
    }

    if (
      typeof size !== 'number' ||
      !Number.isInteger(size) ||
      size < 1 ||
      size > 10 * 1024 * 1024
    ) {
      return sendApiError(
        res,
        422,
        'invalid_input',
        'size must be an integer between 1 and 10485760 bytes.',
        { operation: 'uploads.create' }
      );
    }

    const uploadId = makeId('upl');
    const sig = crypto.randomBytes(12).toString('hex');
    const origin = getOrigin(req);

    const record: UploadRecord = {
      uploadId,
      ownerId: req.apiKey!.ownerId,
      fileName,
      contentType,
      declaredSize: size,
      storageSig: sig,
      status: 'pending',
      actualBytes: null,
      width: 1024,
      height: 576,
      createdAt: Date.now(),
    };
    uploads.set(uploadId, record);

    return res.status(201).json({
      upload_id: uploadId,
      upload_url: `${origin}/api/v1/storage/${uploadId}?sig=${sig}`,
      upload_method: 'PUT',
      upload_headers: { 'Content-Type': contentType },
      confirm_url: '/api/v1/uploads/confirm',
    });
  });

  // 2. POST /api/v1/uploads/confirm
  app.post(
    '/api/v1/uploads/confirm',
    requireApiKey('uploads:write'),
    (req: AuthedRequest, res: Response) => {
      const uploadId = typeof req.body?.upload_id === 'string' ? req.body.upload_id.trim() : '';
      const rec = uploads.get(uploadId);

      if (!rec || rec.ownerId !== req.apiKey!.ownerId) {
        return sendApiError(res, 404, 'not_found', 'Upload not found.', {
          operation: 'uploads.confirm',
        });
      }

      if (!rec.actualBytes || rec.actualBytes.length === 0) {
        return sendApiError(
          res,
          409,
          'upload_not_received',
          'Object storage has not received the uploaded file bytes yet.',
          { operation: 'uploads.confirm' }
        );
      }

      if (rec.actualBytes.length !== rec.declaredSize) {
        return sendApiError(
          res,
          409,
          'size_mismatch',
          `Stored object size (${rec.actualBytes.length}) does not match declared size (${rec.declaredSize}).`,
          { operation: 'uploads.confirm' }
        );
      }

      const inspected = inspectImageBuffer(rec.actualBytes);
      if (!inspected.mime || inspected.mime !== rec.contentType) {
        return sendApiError(
          res,
          422,
          'invalid_image_payload',
          `Stored object magic bytes do not match ${rec.contentType}.`,
          { operation: 'uploads.confirm' }
        );
      }

      rec.width = inspected.width;
      rec.height = inspected.height;
      rec.status = 'ready';

      return res.status(200).json({
        upload_id: rec.uploadId,
        status: 'ready',
      });
    }
  );

  // 3. POST /api/v1/drawings
  app.post(
    '/api/v1/drawings',
    requireApiKey('drawings:create'),
    (req: AuthedRequest, res: Response) => {
      const rawIdem = req.get('idempotency-key');
      const idemKey = typeof rawIdem === 'string' ? rawIdem.trim() : '';
      if (!idemKey || idemKey.length > 120) {
        return sendApiError(
          res,
          400,
          'missing_idempotency_key',
          'Header Idempotency-Key (1–120 trimmed characters) is required.',
          { operation: 'drawings.create' }
        );
      }

      const compositeIdem = `${req.apiKey!.ownerId}::${idemKey}`;
      const existing = idempotencyMap.get(compositeIdem);
      if (existing) {
        const statusUrl = `/api/v1/drawings/${existing.drawingId}`;
        res.setHeader('Location', statusUrl);
        return res.status(202).json({
          drawing_id: existing.drawingId,
          work_id: existing.workId,
          status: 'queued',
          status_url: statusUrl,
        });
      }

      const uploadId = typeof req.body?.upload_id === 'string' ? req.body.upload_id.trim() : '';
      const uploadRec = uploads.get(uploadId);
      if (!uploadRec || uploadRec.ownerId !== req.apiKey!.ownerId) {
        return sendApiError(res, 404, 'not_found', 'Confirmed upload not found.', {
          operation: 'drawings.create',
        });
      }
      if (uploadRec.status !== 'ready') {
        return sendApiError(res, 409, 'upload_not_confirmed', 'Upload must be confirmed first.', {
          operation: 'drawings.create',
        });
      }

      const titleRaw =
        typeof req.body?.title === 'string'
          ? req.body.title.trim()
          : uploadRec.fileName.replace(/\.[^.]+$/, '');
      if (titleRaw.length > 120) {
        return sendApiError(res, 422, 'invalid_input', 'title must be at most 120 characters.', {
          operation: 'drawings.create',
        });
      }

      const s: DrawingSettingsWire = req.body?.settings || {};
      const lineDuration = s.line_duration ?? 12;
      const colorDuration = s.color_duration ?? 16;
      const hold = s.hold ?? 0.32;
      const colorOrder = s.color_order ?? 'subject';
      const strategy = s.strategy ?? 'cohesion';
      const brush = s.brush ?? { seed: 17, size: 1, swing: 1 };

      if (
        typeof lineDuration !== 'number' ||
        lineDuration < 1 ||
        lineDuration > 600 ||
        typeof colorDuration !== 'number' ||
        colorDuration < 1 ||
        colorDuration > 600
      ) {
        return sendApiError(
          res,
          422,
          'invalid_input',
          'line_duration and color_duration must be between 1 and 600 seconds.',
          { operation: 'drawings.create' }
        );
      }

      if (![0, 0.08, 0.16, 0.32].includes(hold)) {
        return sendApiError(res, 422, 'invalid_input', 'hold must be 0, 0.08, 0.16, or 0.32.', {
          operation: 'drawings.create',
        });
      }

      if (
        typeof brush.seed !== 'number' ||
        !Number.isInteger(brush.seed) ||
        typeof brush.size !== 'number' ||
        brush.size < 0.1 ||
        brush.size > 8 ||
        typeof brush.swing !== 'number' ||
        brush.swing < 0 ||
        brush.swing > 8
      ) {
        return sendApiError(res, 422, 'invalid_input', 'Invalid brush configuration.', {
          operation: 'drawings.create',
        });
      }

      const drawingId = makeId('drw');
      const workId = makeId('wrk');
      const previewTicket = crypto.randomBytes(18).toString('base64url');

      const maxAllowedSide = workspacePlan === 'free' ? 1024 : 1920;
      const scale = Math.min(1, maxAllowedSide / Math.max(uploadRec.width, uploadRec.height));
      const drawnW = Math.round(uploadRec.width * scale);
      const drawnH = Math.round(uploadRec.height * scale);

      const drawing: DrawingRecord = {
        drawingId,
        workId,
        ownerId: req.apiKey!.ownerId,
        uploadId: uploadRec.uploadId,
        title: titleRaw || 'Untitled Drawing',
        settings: {
          line_duration: lineDuration,
          color_duration: colorDuration,
          hold,
          color_order: colorOrder,
          strategy,
          ...(s.style ? { style: s.style } : {}),
          ...(typeof s.ink_threshold === 'number' ? { ink_threshold: s.ink_threshold } : {}),
          ...(typeof s.ink_color === 'string' &&
          (s.ink_color === 'original' ||
            s.ink_color === 'auto' ||
            /^#[0-9a-fA-F]{6}$/.test(s.ink_color))
            ? { ink_color: s.ink_color }
            : {}),
          ...(typeof s.subject_radius === 'number' ? { subject_radius: s.subject_radius } : {}),
          ...(typeof s.hd_mode === 'boolean' ? { hd_mode: s.hd_mode } : {}),
          brush,
        },
        width: drawnW,
        height: drawnH,
        status: 'queued',
        attempt: 1,
        stageIndex: 0,
        stageStartedAt: Date.now(),
        createdAt: Date.now(),
        error: null,
        previewTicket,
        previewExpiresAt: Date.now() + 3600 * 1000,
      };

      drawings.set(drawingId, drawing);
      idempotencyMap.set(compositeIdem, { drawingId, workId });

      const statusUrl = `/api/v1/drawings/${drawingId}`;
      res.setHeader('Location', statusUrl);
      return res.status(202).json({
        drawing_id: drawingId,
        work_id: workId,
        status: 'queued',
        status_url: statusUrl,
      });
    }
  );

  // 4. GET /api/v1/drawings/:id
  app.get(
    '/api/v1/drawings/:id',
    requireApiKey('drawings:read'),
    (req: AuthedRequest, res: Response) => {
      const drawing = drawings.get(String(req.params.id));
      if (!drawing || drawing.ownerId !== req.apiKey!.ownerId) {
        return sendApiError(res, 404, 'not_found', 'Drawing not found.', {
          operation: 'drawings.get',
        });
      }

      advanceDrawingState(drawing);

      // Refresh preview link if expired when reading status again
      if (Date.now() > drawing.previewExpiresAt) {
        drawing.previewTicket = crypto.randomBytes(18).toString('base64url');
        drawing.previewExpiresAt = Date.now() + 3600 * 1000;
      }

      const origin = getOrigin(req);
      const previewUrl =
        drawing.status === 'failed'
          ? null
          : `${origin}/preview/${drawing.drawingId}#t=${drawing.previewTicket}`;

      return res.status(200).json({
        drawing_id: drawing.drawingId,
        status: drawing.status,
        attempt: drawing.attempt,
        progress:
          drawing.status === 'failed'
            ? {
                stage: STAGES[drawing.stageIndex],
                status: 'failed',
                elapsedMs: Date.now() - drawing.createdAt,
              }
            : {
                stage: STAGES[drawing.stageIndex],
                status: drawing.status === 'succeeded' ? 'completed' : 'started',
                layerId: drawing.stageIndex >= 3 ? 'fg-0' : 'bg-0',
                completed: drawing.stageIndex + 1,
                total: STAGES.length,
                elapsedMs: Date.now() - drawing.createdAt,
              },
        error: drawing.error,
        preview_url: previewUrl,
        expires_at:
          drawing.status === 'failed' ? null : new Date(drawing.previewExpiresAt).toISOString(),
        export_options:
          drawing.status === 'succeeded' ? buildExportOptions(drawing, workspacePlan) : null,
      });
    }
  );

  // 5. POST /api/v1/renders
  app.post(
    '/api/v1/renders',
    requireApiKey('drawings:read'),
    (req: AuthedRequest, res: Response) => {
      const itemsInput = req.body?.drawings;
      if (!Array.isArray(itemsInput) || itemsInput.length < 1 || itemsInput.length > 20) {
        return sendApiError(
          res,
          422,
          'invalid_input',
          'drawings must be an array of 1–20 render items.',
          { operation: 'renders.create' }
        );
      }

      const missingIds: string[] = [];
      const failedIds: string[] = [];

      for (const entry of itemsInput) {
        const dId = typeof entry?.drawing_id === 'string' ? entry.drawing_id : '';
        const rec = drawings.get(dId);
        if (!rec || rec.ownerId !== req.apiKey!.ownerId) {
          missingIds.push(dId || '(missing)');
          continue;
        }
        advanceDrawingState(rec);
        if (rec.status === 'failed') {
          failedIds.push(dId);
        }
      }

      if (missingIds.length > 0) {
        return sendApiError(res, 404, 'not_found', 'One or more drawings were not found.', {
          operation: 'renders.create',
          drawing_ids: missingIds,
        });
      }

      if (failedIds.length > 0) {
        return sendApiError(res, 409, 'drawing_failed', 'Cannot render failed drawings.', {
          operation: 'renders.create',
          drawing_ids: failedIds,
        });
      }

      // Validate choices for finished drawings against export_options
      const problems: Array<{
        index: number;
        drawing_id: string;
        field: string;
        value: unknown;
        reason: 'too_small' | 'plan_required' | 'not_offered';
      }> = [];

      itemsInput.forEach((entry: { drawing_id: string } & ExportChoice, index: number) => {
        const d = drawings.get(entry.drawing_id)!;
        if (d.status !== 'succeeded') return; // In-progress drawings checked when finished

        const opts = buildExportOptions(d, workspacePlan);
        const bg = entry.background ?? 'paper';
        const aspect = entry.aspect ?? 'original';

        const bgOpt = opts.background.find((b) => b.value === bg);
        if (!bgOpt) {
          problems.push({
            index,
            drawing_id: d.drawingId,
            field: 'background',
            value: bg,
            reason: 'not_offered',
          });
        } else if (!bgOpt.allowed) {
          problems.push({
            index,
            drawing_id: d.drawingId,
            field: 'background',
            value: bg,
            reason: bgOpt.reason,
          });
        }

        if (entry.format) {
          const allowedFormats = opts.format[bg] || [];
          if (!allowedFormats.includes(entry.format)) {
            problems.push({
              index,
              drawing_id: d.drawingId,
              field: 'format',
              value: entry.format,
              reason: 'not_offered',
            });
          }
        }

        if (entry.aspect && !opts.aspect.includes(entry.aspect)) {
          problems.push({
            index,
            drawing_id: d.drawingId,
            field: 'aspect',
            value: entry.aspect,
            reason: 'not_offered',
          });
        }

        if (entry.resolution) {
          const resList = opts.resolution[aspect] || opts.resolution.original;
          const resOpt = resList.find((r) => r.value === entry.resolution);
          if (!resOpt) {
            problems.push({
              index,
              drawing_id: d.drawingId,
              field: 'resolution',
              value: entry.resolution,
              reason: 'not_offered',
            });
          } else if (!resOpt.allowed) {
            problems.push({
              index,
              drawing_id: d.drawingId,
              field: 'resolution',
              value: entry.resolution,
              reason: resOpt.reason,
            });
          }
        }

        if (entry.skip && Array.isArray(entry.skip)) {
          const validLayerIds = new Set(opts.layers.map((l) => l.id));
          for (const layerId of entry.skip) {
            if (!validLayerIds.has(layerId)) {
              problems.push({
                index,
                drawing_id: d.drawingId,
                field: 'skip',
                value: layerId,
                reason: 'not_offered',
              });
            }
          }
        }

        if (entry.hand && !opts.hand.includes(entry.hand)) {
          problems.push({
            index,
            drawing_id: d.drawingId,
            field: 'hand',
            value: entry.hand,
            reason: 'not_offered',
          });
        }

        if (
          entry.colour !== undefined &&
          (typeof entry.colour !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(entry.colour))
        ) {
          problems.push({
            index,
            drawing_id: d.drawingId,
            field: 'colour',
            value: entry.colour,
            reason: 'not_offered',
          });
        }
      });

      if (problems.length > 0) {
        return sendApiError(
          res,
          422,
          'option_unavailable',
          'One or more export options are unavailable for the selected drawings or plan.',
          { operation: 'renders.create', problems }
        );
      }

      const renderId = makeId('rnd');
      const ticket = crypto.randomBytes(18).toString('base64url');
      const expiresAt = Date.now() + 3600 * 1000;

      const renderRec: RenderRecord = {
        renderId,
        ownerId: req.apiKey!.ownerId,
        ticket,
        createdAt: Date.now(),
        expiresAt,
        items: itemsInput.map((entry: { drawing_id: string } & ExportChoice, index: number) => ({
          index,
          drawing_id: entry.drawing_id,
          choice: {
            format: entry.format,
            resolution: entry.resolution,
            aspect: entry.aspect,
            background: entry.background,
            colour: entry.colour,
            skip: entry.skip,
            timing: entry.timing,
            hand: entry.hand,
            hand_size: entry.hand_size,
            hand_direction: entry.hand_direction,
            hand_tilt: entry.hand_tilt,
            trace: entry.trace,
            include_table: entry.include_table,
          },
          state: 'pending',
          file_name: null,
          bytes: null,
          error: null,
        })),
      };

      renders.set(renderId, renderRec);
      const origin = getOrigin(req);
      const statusUrl = `/api/v1/renders/${renderId}`;
      res.setHeader('Location', statusUrl);

      return res.status(201).json({
        render_id: renderId,
        url: `${origin}/render/${renderId}#t=${ticket}`,
        expires_at: new Date(expiresAt).toISOString(),
        status_url: statusUrl,
      });
    }
  );

  // 6. GET /api/v1/renders/:id
  app.get(
    '/api/v1/renders/:id',
    requireApiKey('drawings:read'),
    (req: AuthedRequest, res: Response) => {
      const renderRec = renders.get(String(req.params.id));
      if (!renderRec || renderRec.ownerId !== req.apiKey!.ownerId) {
        return sendApiError(res, 404, 'not_found', 'Render link not found.', {
          operation: 'renders.get',
        });
      }

      const expired = Date.now() > renderRec.expiresAt;
      const done = renderRec.items.every((i) => i.state === 'saved' || i.state === 'failed');

      return res.status(200).json({
        render_id: renderRec.renderId,
        expires_at: new Date(renderRec.expiresAt).toISOString(),
        expired,
        done,
        items: renderRec.items.map((i) => ({
          drawing_id: i.drawing_id,
          state: i.state,
          file_name: i.file_name,
          bytes: i.bytes,
          error: i.error,
        })),
      });
    }
  );

  // -------------------------------------------------------------------------
  // Ticket-Protected Browser Endpoints for /preview/:id & /render/:id
  // -------------------------------------------------------------------------

  app.get('/api/ticket/preview/:id', (req: Request, res: Response) => {
    const drawing = drawings.get(String(req.params.id));
    const ticket = String(req.query.t || '');
    if (!drawing || drawing.previewTicket !== ticket) {
      return sendApiError(res, 401, 'invalid_ticket', 'Invalid preview link ticket.');
    }
    if (Date.now() > drawing.previewExpiresAt) {
      return sendApiError(res, 410, 'link_expired', 'This preview link has expired.');
    }

    advanceDrawingState(drawing);

    return res.json({
      drawing_id: drawing.drawingId,
      title: drawing.title,
      status: drawing.status,
      stage: STAGES[drawing.stageIndex],
      width: drawing.width,
      height: drawing.height,
      settings: drawing.settings,
      image_url: `/api/ticket/media/${drawing.drawingId}?t=${ticket}`,
      export_options: drawing.status === 'succeeded' ? buildExportOptions(drawing, workspacePlan) : null,
      expires_at: new Date(drawing.previewExpiresAt).toISOString(),
    });
  });

  app.get('/api/ticket/media/:id', (req: Request, res: Response) => {
    const drawing = drawings.get(String(req.params.id));
    const ticket = String(req.query.t || '');
    const renderId = String(req.query.r || '');

    let authorized = false;
    if (drawing && drawing.previewTicket === ticket && Date.now() <= drawing.previewExpiresAt) {
      authorized = true;
    } else if (drawing && renderId) {
      const renderRec = renders.get(renderId);
      if (renderRec && renderRec.ticket === ticket && Date.now() <= renderRec.expiresAt) {
        authorized = renderRec.items.some((i) => i.drawing_id === drawing.drawingId);
      }
    }

    if (!drawing || !authorized) {
      return sendApiError(res, 401, 'invalid_ticket', 'Unauthorized media ticket.');
    }

    const upload = uploads.get(drawing.uploadId);
    if (!upload || !upload.actualBytes) {
      return sendApiError(res, 404, 'not_found', 'Source image bytes not found.');
    }

    res.setHeader('Content-Type', upload.contentType);
    res.setHeader('Cache-Control', 'private, max-age=300');
    return res.send(upload.actualBytes);
  });

  app.get('/api/ticket/render/:id', (req: Request, res: Response) => {
    const renderRec = renders.get(String(req.params.id));
    const ticket = String(req.query.t || '');
    if (!renderRec || renderRec.ticket !== ticket) {
      return sendApiError(res, 401, 'invalid_ticket', 'Invalid render link ticket.');
    }

    const expired = Date.now() > renderRec.expiresAt;
    const enrichedItems = renderRec.items.map((item) => {
      const d = drawings.get(item.drawing_id);
      if (d) advanceDrawingState(d);
      return {
        index: item.index,
        drawing_id: item.drawing_id,
        title: d?.title || item.drawing_id,
        drawing_status: d?.status || 'failed',
        width: d?.width || 1024,
        height: d?.height || 576,
        settings: d?.settings || null,
        export_options: d && d.status === 'succeeded' ? buildExportOptions(d, workspacePlan) : null,
        image_url: d ? `/api/ticket/media/${d.drawingId}?t=${ticket}&r=${renderRec.renderId}` : null,
        choice: item.choice,
        state: item.state,
        file_name: item.file_name,
        bytes: item.bytes,
        error: item.error,
      };
    });

    return res.json({
      render_id: renderRec.renderId,
      expired,
      expires_at: new Date(renderRec.expiresAt).toISOString(),
      done: renderRec.items.every((i) => i.state === 'saved' || i.state === 'failed'),
      items: enrichedItems,
    });
  });

  app.get('/api/ticket/render/:id/artifact/:index', (req: Request, res: Response) => {
    const renderRec = renders.get(String(req.params.id));
    const ticket = String(req.query.t || '');
    if (!renderRec || renderRec.ticket !== ticket) {
      return sendApiError(res, 401, 'invalid_ticket', 'Invalid render link ticket.');
    }
    if (Date.now() > renderRec.expiresAt) {
      return sendApiError(res, 410, 'link_expired', 'Render link has expired.');
    }
    const index = Number(req.params.index);
    const item = renderRec.items.find((i) => i.index === index);
    if (!item || !item.artifactBytes) {
      return sendApiError(res, 404, 'not_found', 'Rendered artifact not cached.');
    }
    res.setHeader('Content-Type', item.artifactContentType || 'application/octet-stream');
    if (item.file_name) {
      res.setHeader('Content-Disposition', `attachment; filename="${item.file_name}"`);
    }
    return res.send(item.artifactBytes);
  });

  app.post('/api/ticket/render/:id/report', (req: Request, res: Response) => {
    const renderRec = renders.get(String(req.params.id));
    const ticket = String(req.body?.ticket || req.query.t || '');
    if (!renderRec || renderRec.ticket !== ticket) {
      return sendApiError(res, 401, 'invalid_ticket', 'Invalid render link ticket.');
    }
    if (Date.now() > renderRec.expiresAt) {
      return sendApiError(res, 410, 'link_expired', 'Render link has expired.');
    }

    const index = Number(req.body?.index);
    const item = renderRec.items.find((i) => i.index === index);
    if (!item) {
      return sendApiError(res, 404, 'not_found', 'Render item not found.');
    }

    const nextState = req.body?.state;
    if (
      nextState === 'pending' ||
      nextState === 'rendering' ||
      nextState === 'saved' ||
      nextState === 'failed'
    ) {
      item.state = nextState;
      item.file_name = typeof req.body?.file_name === 'string' ? req.body.file_name : item.file_name;
      item.bytes = typeof req.body?.bytes === 'number' ? req.body.bytes : item.bytes;
      item.error = typeof req.body?.error === 'string' ? req.body.error : null;
    }

    return res.json({
      render_id: renderRec.renderId,
      done: renderRec.items.every((i) => i.state === 'saved' || i.state === 'failed'),
      item,
    });
  });

  // -------------------------------------------------------------------------
  // Vite Dev Middleware or Static Production Build
  // -------------------------------------------------------------------------

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.join(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`WhiteboardAnimation.ai server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
