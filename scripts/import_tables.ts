#!/usr/bin/env node
/**
 * import_tables.ts — импорт выгрузок ГПН УПО ГУпЧС МВД ПМР в Supabase.
 *
 * Этап 3: новый идемпотентный импортёр:
 *   - читает ТОЛЬКО 4 листа: «Юр. лица», «Многоэтажки», «Пожары», «Возгорания»;
 *   - корректно склеивает двухстрочную шапку «Юр. лица» и «Многоэтажки»
 *     (строка 1 — группы колонок, строка 2 — подзаголовки I/II-перевод, I/II-дата);
 *   - данные берёт по каноническим позициям колонок (устойчиво к битым
 *     заголовкам вроде «Юр.  », пустым/искажённым шапкам);
 *   - status_raw хранит исходный текст, status_code — нормализованный код
 *     (resolved | in_progress | partially_resolved | unknown);
 *   - detectAnomalies() / detectMultistoryAnomalies() — мягкие проверки
 *     (не блокируют импорт):
 *       * status_code = 'resolved' при выявлено > устранено;
 *       * II-перевод без I-перевода; II-дата без I-даты;
 *       * I/II-дата без соответствующего перевода и без даты ВМК;
 *       * нераспознанные даты в полях «Многоэтажек»;
 *   - legal_entities, multistory_buildings: upsert пачками по 500 с
 *     уникальностью (department_id, import_hash); для старых строк без
 *     import_hash выполняется «усыновление» (по названию / адресу дома и
 *     позиции строки), чтобы не плодить дубли;
 *   - fires / ignitions: upsert пачками по 500 по (department, row_index);
 *   - --dry-run: только чтение файлов и отчёт, без обращения к БД.
 *
 * Запуск:
 *   npm run import:data -- --dry-run
 *   npm run import:data
 * Переменные окружения (берутся из корневого .env или из окружения):
 *   SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY
 * Ключ сервисной роли НЕ попадает во фронтенд и НЕ выводится в лог.
 */

import * as XLSXns from 'xlsx';
import { createClient } from '@supabase/supabase-js';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const XLSX: any = (XLSXns as any).default ?? XLSXns;

/* ========================================================================== */
/* Типы                                                                       */
/* ========================================================================== */

export type StatusCode = 'resolved' | 'in_progress' | 'partially_resolved' | 'unknown';

export interface NormalizedStatus {
  raw: string | null;
  code: StatusCode;
}

export interface AnomalyInput {
  status_code: StatusCode;
  violations_found: number | null;
  violations_fixed: number | null;
  enhanced_regime_1_raw?: string | null;
  enhanced_regime_2_raw?: string | null;
  enhanced_inspection_1_raw?: string | null;
  enhanced_inspection_2_raw?: string | null;
  /** Распознанные ISO-даты для проверки 3-месячных окон усиленного режима. */
  unscheduled_prescription_date?: string | null;
  enhanced_regime_1_date?: string | null;
  enhanced_regime_2_date?: string | null;
  enhanced_inspection_1_date?: string | null;
  enhanced_inspection_2_date?: string | null;
}

export interface AnomalyResult {
  has_data_anomaly: boolean;
  anomaly_note: string | null;
}

interface DateField {
  date: string | null;
  raw: string | null;
}

interface SheetRow {
  /** 1-based номер строки в Excel */
  rowNumber: number;
  cells: unknown[];
}

interface ParsedSheet {
  file: string;
  department: string;
  sheetName: string;
  target: TargetSheet;
  headerRows: 1 | 2;
  headers: string[];
  headerWarnings: string[];
  rows: SheetRow[];
}

type TargetSheet = 'Юр. лица' | 'Многоэтажки' | 'Пожары' | 'Возгорания';

/* ========================================================================== */
/* Константы                                                                  */
/* ========================================================================== */

const DATA_DIR = join(process.cwd(), 'data');

const FILES: { file: string; department: string }[] = [
  { file: 'ОВПП Днестровск (отчёт по пожарам, проделанной работе за месяц).xlsx', department: 'ОВПП Днестровск' },
  { file: 'СВПЧ - 1 (отчёт по пожарам, проделанной работе за месяц).xlsx', department: 'СВПЧ - 1' },
  { file: 'СВПЧ - 2 (отчёт по пожарам, проделанной работе за месяц).xlsx', department: 'СВПЧ - 2' },
  { file: 'СВПЧ - 3 (отчёт по пожарам, проделанной работе за месяц).xlsx', department: 'СВПЧ - 3' },
  { file: 'СВПЧ - 6 (отчёт по пожарам, проделанной работе за месяц).xlsx', department: 'СВПЧ - 6' },
  { file: 'СВПЧ - 7 (отчёт по пожарам, проделанной работе за месяц).xlsx', department: 'СВПЧ - 7' },
  { file: 'СВПЧ - 8 (отчёт по пожарам, проделанной работе за месяц).xlsx', department: 'СВПЧ - 8' },
  { file: 'СВПЧ - 9 (отчёт по пожарам, проделанной работе за месяц).xlsx', department: 'СВПЧ - 9' },
];

const TARGET_SHEETS: TargetSheet[] = ['Юр. лица', 'Многоэтажки', 'Пожары', 'Возгорания'];
const TARGET_SET = new Set<string>(TARGET_SHEETS);
/** Листы с двухстрочной шапкой (склейка строк 1 и 2). */
const TWO_ROW_HEADER_TARGETS = new Set<TargetSheet>(['Юр. лица', 'Многоэтажки']);
const CHUNK_SIZE = 500;

/* ========================================================================== */
/* Общие вспомогательные функции                                              */
/* ========================================================================== */

function loadDotEnv(): void {
  const envPath = join(process.cwd(), '.env');
  if (!existsSync(envPath)) return;
  let content = '';
  try {
    content = readFileSync(envPath, 'utf8');
  } catch {
    return;
  }
  for (const line of content.split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
    if (!m) continue;
    const key = m[1];
    let value = m[2].trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (!process.env[key]) process.env[key] = value;
  }
}

export function cleanText(value: unknown): string {
  if (value == null) return '';
  return String(value).replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
}

function rawText(value: unknown): string {
  if (value == null || value === '') return '';
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? '' : value.toISOString().slice(0, 10);
  }
  return cleanText(value);
}

function rowHasData(row: unknown[]): boolean {
  return row.some((cell) => rawText(cell) !== '');
}

/** Служебные строки-«хвосты»: одна непустая ячейка с числом (остатки нумерации). */
function isHelperRow(row: unknown[]): boolean {
  const nonEmpty = row.filter((cell) => rawText(cell) !== '');
  if (nonEmpty.length !== 1) return false;
  return /^-?\d+$/.test(rawText(nonEmpty[0]));
}

/** Каноническое имя листа: «Юр.  » (СВПЧ-2) → «Юр. лица». */
export function resolveTargetSheet(sheetName: string): TargetSheet | null {
  const t = cleanText(sheetName);
  if (TARGET_SET.has(t)) return t as TargetSheet;
  if (/^Юр\.?$/.test(t)) return 'Юр. лица';
  return null;
}

function isValidYmd(y: number, m: number, d: number): boolean {
  if (!Number.isInteger(y) || !Number.isInteger(m) || !Number.isInteger(d)) return false;
  if (y < 1990 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

function excelSerialToIso(n: number): string | null {
  if (!Number.isFinite(n) || n < 20000 || n > 60000) return null;
  const d = new Date(Date.UTC(1899, 11, 30) + Math.round(n) * 86400000);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString().slice(0, 10);
}

/** Дата → ISO YYYY-MM-DD или null (серийные числа Excel, Date, ISO, ДД.ММ.ГГГГ, ДД/ММ/ГГГГ). */
export function toDate(value: unknown): string | null {
  if (value == null || value === '') return null;
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString().slice(0, 10);
  }
  if (typeof value === 'number') return excelSerialToIso(value);
  const s = cleanText(value);
  if (!s) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  if (/^\d+(\.\d+)?$/.test(s)) {
    const n = Number(s);
    if (n > 20000 && n < 60000) return excelSerialToIso(n);
  }
  let m = s.match(/^(\d{1,2})[.\-/](\d{1,2})[.\-/](\d{2,4})$/);
  if (m) {
    let day = Number(m[1]);
    let month = Number(m[2]);
    const year = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
    // Если «месяц» > 12 — значит запись в формате ММ/ДД/ГГГГ (Excel m/d/yy)
    if (month > 12 && day <= 12) {
      const tmp = day;
      day = month;
      month = tmp;
    }
    if (isValidYmd(year, month, day)) {
      return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
    return null;
  }
  return null;
}

function parseDateField(value: unknown): DateField {
  const raw = rawText(value);
  return { date: toDate(value), raw: raw || null };
}

/** «Месяц, год»: серийное число Excel → MM.YYYY, иначе исходный текст. */
function monthYear(value: unknown): string | null {
  if (value == null || value === '') return null;
  let iso: string | null = null;
  if (typeof value === 'number') iso = excelSerialToIso(value);
  else if (value instanceof Date && !Number.isNaN(value.getTime())) iso = value.toISOString().slice(0, 10);
  if (iso) return `${iso.slice(5, 7)}.${iso.slice(0, 4)}`;
  return cleanText(value) || null;
}

export function toInt(value: unknown): number | null {
  if (value == null || value === '') return null;
  const n = parseInt(String(value).replace(/\s/g, ''), 10);
  return Number.isNaN(n) ? null : n;
}

export function toNumeric(value: unknown): number | null {
  if (value == null || value === '') return null;
  const n = parseFloat(String(value).replace(/\s/g, '').replace(/,/g, '.'));
  return Number.isNaN(n) ? null : n;
}

function toTime(value: unknown): string | null {
  if (value == null || value === '') return null;
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString().slice(11, 19);
  }
  if (typeof value === 'number' && value >= 0 && value < 1) {
    const total = Math.round(value * 86400);
    const h = Math.floor(total / 3600) % 24;
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    return [h, m, s].map((n) => String(n).padStart(2, '0')).join(':');
  }
  const s = cleanText(value);
  if (!s) return null;
  const m = s.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?/);
  if (m) return [m[1], m[2], m[3] || '00'].map((n) => String(n).padStart(2, '0')).join(':');
  const hPart = s.match(/(\d{1,2})\s*(?:час|ч)/i);
  if (hPart) {
    const minPart = s.match(/(\d{1,2})\s*мин/i);
    const h = Math.min(23, parseInt(hPart[1], 10));
    const mi = minPart ? Math.min(59, parseInt(minPart[1], 10)) : 0;
    return [h, mi, 0].map((n) => String(n).padStart(2, '0')).join(':');
  }
  return null;
}

/* ========================================================================== */
/* КНД: номер контрольно-наблюдательного дела                                 */
/* ========================================================================== */

/**
 * Первая часть до разделителя («.», «/», «\», «-») — зона инспектора,
 * остаток — номер дела. Без разделителя одинокое число — номер дела, зона null.
 */
export function parseControlCaseNumber(input: unknown): {
  raw: string | null;
  zone: number | null;
  caseNumber: string | null;
} {
  if (input == null) return { raw: null, zone: null, caseNumber: null };
  const s = cleanText(input);
  if (!s) return { raw: null, zone: null, caseNumber: null };

  const cleaned = s.replace(/^№\s*/, '').trim();
  const m = cleaned.match(/^(\d+)\s*[.\/\\-]\s*(.+)$/);
  if (m) {
    const zone = parseInt(m[1], 10);
    let num = m[2].trim();
    if (/^\d+$/.test(num)) num = num.replace(/^0+(?=\d)/, '');
    if (!/\d/.test(num)) return { raw: s, zone: null, caseNumber: null };
    return { raw: s, zone: zone > 0 ? zone : null, caseNumber: num };
  }
  if (/^\d/.test(cleaned)) return { raw: s, zone: null, caseNumber: cleaned };
  return { raw: s, zone: null, caseNumber: null };
}

/**
 * Excel превращает «11/8» или «15-1» в дату. Восстанавливаем исходный вид
 * по формату ячейки (d/m или d-m), чтобы не потерять зону и номер дела.
 */
function kndValueFromCell(cell: any): unknown {
  if (!cell || cell.v == null || cell.v === '') return null;
  const fmt = String(cell.z || '');
  const isDateNumber = cell.t === 'n' && cell.v > 30000 && /[dy]/i.test(fmt);
  if (!isDateNumber) return cell.v;
  if (cell.w) return cell.w;
  const d = new Date(Date.UTC(1899, 11, 30) + cell.v * 86400000);
  const day = String(d.getUTCDate()).padStart(2, '0');
  const month = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = /dd/i.test(fmt) ? day : String(d.getUTCDate());
  const mm = /mm/i.test(fmt) ? month : String(d.getUTCMonth() + 1);
  return `${dd}${fmt.includes('-') ? '-' : '/'}${mm}`;
}

/* ========================================================================== */
/* Статусы                                                                    */
/* ========================================================================== */

/**
 * Нормализация текста статуса. Исходный текст сохраняется в status_raw.
 *   «Нарушения устранены в полном объеме либо не выявлены»  → resolved
 *   «Объект защиты находиться в стадии проверки»             → in_progress
 *   «Выполнены все процессуальные действия но выявленные
 *    нарушения устранены не в полном объеме»                 → partially_resolved
 *   прочее/пусто                                             → unknown
 */
export function normalizeStatus(input: unknown): NormalizedStatus {
  const text = cleanText(input);
  if (!text) return { raw: null, code: 'unknown' };
  const s = text.toLowerCase().replace(/ё/g, 'е');
  if (s.includes('не в полном объеме')) return { raw: text, code: 'partially_resolved' };
  if (
    s.includes('нарушения устранены в полном объеме либо не выявлены') ||
    s === 'нарушения устранены'
  ) {
    return { raw: text, code: 'resolved' };
  }
  if (s.includes('в стадии проверки') || s.includes('выявленные нарушения не устранены')) {
    return { raw: text, code: 'in_progress' };
  }
  return { raw: text, code: 'unknown' };
}

/* ========================================================================== */
/* Мягкая проверка аномалий (не блокирует импорт)                             */
/* ========================================================================== */

const MS_DAY = 86400000;

function isoDay(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  return Math.round(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / MS_DAY);
}

function addMonthsIso(iso: string, months: number): string | null {
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]) - 1 + months;
  const d = Number(m[3]);
  const lastDay = new Date(Date.UTC(y, mo + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, mo, Math.min(d, lastDay))).toISOString().slice(0, 10);
}

interface EnhancedChronologyInput {
  unscheduled_prescription_date?: string | null;
  enhanced_regime_1_date?: string | null;
  enhanced_regime_2_date?: string | null;
  enhanced_inspection_1_date?: string | null;
  enhanced_inspection_2_date?: string | null;
}

/**
 * Проверки усиленного режима (I-перевод 3 мес. → II-перевод 3 мес.):
 *   - I-перевод позже базы + 3 мес.; не позже базы;
 *   - II-перевод позже I-перевода + 3 мес.; не позже I-перевода;
 *   - I-дата вне окна [база; I-перевод]; II-дата вне окна [I-перевод; II-перевод];
 *   - хронология I-даты и II-даты.
 */
function enhancedChronologyNotes(input: EnhancedChronologyInput): string[] {
  const notes: string[] = [];
  const base = isoDay(input.unscheduled_prescription_date);
  const r1 = isoDay(input.enhanced_regime_1_date);
  const r2 = isoDay(input.enhanced_regime_2_date);
  const i1 = isoDay(input.enhanced_inspection_1_date);
  const i2 = isoDay(input.enhanced_inspection_2_date);
  const d1 = input.enhanced_regime_1_date;
  const d2 = input.enhanced_regime_2_date;

  if (base != null && r1 != null && d1 && input.unscheduled_prescription_date) {
    if (r1 <= base) {
      notes.push('i_transfer_not_after_unscheduled');
    } else {
      const limit = addMonthsIso(input.unscheduled_prescription_date, 3);
      const limitDay = isoDay(limit);
      if (limitDay != null && r1 > limitDay) {
        notes.push(
          `i_transfer_exceeds_3_months (${input.unscheduled_prescription_date} + 3 мес. = ${limit}, I-перевод ${d1})`
        );
      }
    }
  }
  if (r1 != null && r2 != null && d1 && d2) {
    if (r2 <= r1) {
      notes.push('ii_transfer_not_after_i_transfer');
    } else {
      const limit = addMonthsIso(d1, 3);
      const limitDay = isoDay(limit);
      if (limitDay != null && r2 > limitDay) {
        notes.push(
          `ii_transfer_exceeds_3_months (I-перевод ${d1} + 3 мес. = ${limit}, II-перевод ${d2})`
        );
      }
    }
  }
  if (i1 != null && r1 != null && i1 > r1) {
    notes.push('i_inspection_after_i_transfer');
  }
  if (i1 != null && base != null && i1 < base) {
    notes.push('i_inspection_before_unscheduled');
  }
  if (i2 != null && r2 != null && i2 > r2) {
    notes.push('ii_inspection_after_ii_transfer');
  }
  if (i2 != null && r1 != null && i2 < r1) {
    notes.push('ii_inspection_before_i_transfer');
  }
  if (i1 != null && i2 != null && i2 < i1) {
    notes.push('ii_inspection_before_i_inspection');
  }
  return notes;
}

export function detectAnomalies(input: AnomalyInput): AnomalyResult {
  const notes: string[] = [];

  if (
    input.status_code === 'resolved' &&
    input.violations_found != null &&
    input.violations_fixed != null &&
    input.violations_found > input.violations_fixed
  ) {
    notes.push(
      `status_resolved_but_found_gt_fixed (выявлено ${input.violations_found}, устранено ${input.violations_fixed})`
    );
  }

  if (input.enhanced_regime_2_raw && !input.enhanced_regime_1_raw) {
    notes.push('ii_transfer_without_i_transfer');
  }
  if (
    (input.enhanced_inspection_1_raw || input.enhanced_inspection_1_date) &&
    !(input.enhanced_regime_1_raw || input.enhanced_regime_1_date)
  ) {
    notes.push('i_inspection_without_i_transfer');
  }
  if (
    input.enhanced_inspection_2_raw &&
    !input.enhanced_regime_2_raw &&
    !input.enhanced_regime_2_date
  ) {
    notes.push('ii_inspection_without_ii_transfer');
  }
  if (input.enhanced_inspection_2_raw && !input.enhanced_inspection_1_raw) {
    notes.push('ii_inspection_without_i_inspection');
  }

  notes.push(...enhancedChronologyNotes(input));

  return {
    has_data_anomaly: notes.length > 0,
    anomaly_note: notes.length > 0 ? notes.join('; ') : null,
  };
}

/** Тип аномалии для сводки (часть строки до пробела/скобки). */
export function anomalyKind(note: string): string {
  return note.split(/[ (;]/)[0];
}

/* ========================================================================== */
/* «Многоэтажки»: разбор дат, количества нарушений и аномалий                */
/* ========================================================================== */

/** Текст с сохранением переносов строк (для raw-полей и подсчёта пунктов). */
function rawMultilineText(value: unknown): string {
  if (value == null || value === '') return '';
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? '' : value.toISOString().slice(0, 10);
  }
  return String(value)
    .replace(/\u00a0/g, ' ')
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .trim();
}

/** Есть ли в ячейке содержательный текст даты (не пусто и не прочерк). */
function hasDateText(raw: string | null | undefined): boolean {
  return Boolean(raw) && !/^[-–—.\s]+$/.test(String(raw));
}

/**
 * Свободный разбор дат «Многоэтажек»: Excel-серии, Date, ISO,
 * «09.08.2023 г.», «28..11.2023», несколько дат в ячейке (берём первую
 * корректную), ведущие нули в годе («02024» → 2024), MM/DD при month > 12.
 */
export function parseMultistoryDate(value: unknown): string | null {
  if (value == null || value === '') return null;
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString().slice(0, 10);
  }
  if (typeof value === 'number') return excelSerialToIso(value);
  if (typeof value !== 'string') return null;
  const s = cleanText(value);
  if (!s) return null;
  if (/^\d+(\.\d+)?$/.test(s)) {
    const n = Number(s);
    return n > 20000 && n < 60000 ? excelSerialToIso(n) : null;
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    return isValidYmd(Number(s.slice(0, 4)), Number(s.slice(5, 7)), Number(s.slice(8, 10))) ? s : null;
  }
  const re = /(\d{1,2})\s*[.,\/\\-]+\s*(\d{1,2})\s*[.,\/\\-]+\s*(\d{2,5})/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(s))) {
    let day = Number(m[1]);
    let month = Number(m[2]);
    const ys = m[3];
    let year: number;
    if (ys.length > 4) year = parseInt(ys.replace(/^0+(?=\d{4})/, ''), 10);
    else if (ys.length === 2) year = 2000 + Number(ys);
    else year = parseInt(ys, 10);
    if (month > 12 && day <= 12) {
      const tmp = day;
      day = month;
      month = tmp;
    }
    if (isValidYmd(year, month, day)) {
      return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }
  return null;
}

/**
 * Число нарушений из свободного текста колонок «Выявлено»/«Устранено».
 *   пусто → null; «-»/«.» → 0; «без нарушений» и синонимы → 0;
 *   число или «N нарушений…» / «N устранено» → N;
 *   перечень пунктов (маркеры -–—• в начале строки/после ;) → число пунктов;
 *   иначе → число строк (без строк-примечаний в скобках), минимум 1.
 */
export function parseViolationCount(value: unknown): number | null {
  if (value == null || value === '') return null;
  if (typeof value === 'number') {
    return Number.isFinite(value) ? Math.abs(Math.round(value)) : null;
  }
  const t = rawMultilineText(value);
  if (!t) return null;
  const num = t.match(/^-?\s*(\d+)(?:[.,]\d+)?$/);
  if (num) return parseInt(num[1], 10);
  const lead = t.match(/^(\d+)\s*(?:наруш|устран|ед\.|шт\.)/i);
  if (lead) return parseInt(lead[1], 10);
  if (/^[-–—.\s]+$/.test(t)) return 0;
  if (/^(?:[-–—•]\s*)?(?:без нарушений|нарушений не выявлено|нарушения не выявлены|нарушений нет|не выявлено)[.!]?$/i.test(t)) {
    return 0;
  }
  const bullets = t.match(/(?:^|[\n;])\s*[-–—•]\s*/g);
  if (bullets && bullets.length > 0) return bullets.length;
  const lines = t
    .split(/\n+/)
    .map((x) => x.trim())
    .filter((x) => x !== '' && !x.startsWith('('));
  return Math.max(1, lines.length);
}

export interface MultistoryDateCheck {
  field: string;
  raw: string | null;
  date: string | null;
}

export interface MultistoryAnomalyInput {
  status_code: StatusCode;
  violations_found: number | null;
  violations_resolved: number | null;
  enhanced_regime_1_raw: string | null;
  enhanced_regime_2_raw: string | null;
  enhanced_inspection_1_raw: string | null;
  enhanced_inspection_2_raw: string | null;
  vmk_date_raw: string | null;
  dateChecks?: MultistoryDateCheck[];
  enhanced_regime_1_date?: string | null;
  enhanced_regime_2_date?: string | null;
  enhanced_inspection_1_date?: string | null;
  enhanced_inspection_2_date?: string | null;
}

/**
 * Мягкие проверки «Многоэтажек» (не блокируют импорт):
 *   - resolved, но выявлено > устранено (пустое «устранено» = 0);
 *   - II-перевод без I-перевода;
 *   - II-дата без I-даты;
 *   - I/II-дата без соответствующей даты перевода и без даты ВМК;
 *   - нераспознанная дата в датовом поле (date_parse_failed).
 */
export function detectMultistoryAnomalies(input: MultistoryAnomalyInput): AnomalyResult {
  const notes: string[] = [];
  const resolved = input.violations_resolved ?? 0;

  if (
    input.status_code === 'resolved' &&
    input.violations_found != null &&
    input.violations_found > resolved
  ) {
    notes.push(
      `status_resolved_but_found_gt_resolved (выявлено ${input.violations_found}, устранено ${resolved})`
    );
  }

  if (input.enhanced_regime_2_raw && !input.enhanced_regime_1_raw) {
    notes.push('ii_transfer_without_i_transfer');
  }
  if (input.enhanced_inspection_2_raw && !input.enhanced_inspection_1_raw) {
    notes.push('ii_inspection_without_i_inspection');
  }
  if (input.enhanced_inspection_1_raw && !input.enhanced_regime_1_raw && !input.vmk_date_raw) {
    notes.push('i_inspection_without_transfer_or_vmk');
  }
  if (input.enhanced_inspection_2_raw && !input.enhanced_regime_2_raw && !input.vmk_date_raw) {
    notes.push('ii_inspection_without_transfer_or_vmk');
  }

  notes.push(
    ...enhancedChronologyNotes({
      unscheduled_prescription_date: null,
      enhanced_regime_1_date: input.enhanced_regime_1_date,
      enhanced_regime_2_date: input.enhanced_regime_2_date,
      enhanced_inspection_1_date: input.enhanced_inspection_1_date,
      enhanced_inspection_2_date: input.enhanced_inspection_2_date,
    })
  );

  for (const check of input.dateChecks ?? []) {
    if (check.raw && !check.date) {
      notes.push(`date_parse_failed (${check.field}: «${check.raw}»)`);
    }
  }

  return {
    has_data_anomaly: notes.length > 0,
    anomaly_note: notes.length > 0 ? notes.join('; ') : null,
  };
}

/* ========================================================================== */
/* Чтение листа и склейка шапки                                              */
/* ========================================================================== */

function readSheet(
  worksheet: any,
  file: string,
  department: string,
  sheetName: string,
  target: TargetSheet
): ParsedSheet {
  // raw:false — форматированные строки (нужны для текста шапки и подзаголовков)
  const fmt: unknown[][] = XLSX.utils.sheet_to_json(worksheet, {
    header: 1,
    defval: '',
    raw: false,
    blankrows: true,
  });
  const raw: unknown[][] = XLSX.utils.sheet_to_json(worksheet, {
    header: 1,
    defval: '',
    raw: true,
    blankrows: true,
  });

  const row1Fmt = (fmt[1] ?? []) as unknown[];
  const markersInRow2 = row1Fmt.some((c) =>
    /^(I|II)\s*[-–—]\s*(перевод|дата)/i.test(cleanText(c))
  );
  // Для «Юр. лица» и «Многоэтажки» двухстрочная шапка подтверждена во всех 8 файлах;
  // маркеры — основной признак, целевой лист — страховка от битой шапки.
  const headerRows: 1 | 2 = markersInRow2 || TWO_ROW_HEADER_TARGETS.has(target) ? 2 : 1;

  const maxCols = Math.max(
    ((fmt[0] ?? []) as unknown[]).length,
    headerRows === 2 ? ((fmt[1] ?? []) as unknown[]).length : 0
  );

  const headers: string[] = [];
  for (let c = 0; c < maxCols; c++) {
    const h1 = cleanText((fmt[0] ?? [])[c]);
    const h2 = headerRows === 2 ? cleanText((fmt[1] ?? [])[c]) : '';
    const label = h2 ? `${h1} / ${h2}` : h1;
    headers.push(label);
  }

  const headerWarnings: string[] = [];
  const h1Row = (fmt[0] ?? []) as unknown[];
  if (target === 'Юр. лица' || target === 'Многоэтажки') {
    const hasStatusHeader = cleanText(h1Row[target === 'Юр. лица' ? 17 : 12]) === 'Статус';
    if (!hasStatusHeader) headerWarnings.push('в шапке нет «Статус» на канонической позиции (используется позиция)');
  }
  for (let c = 0; c < maxCols; c++) {
    const h1 = cleanText(h1Row[c]);
    if (target !== 'Юр. лица' && target !== 'Многоэтажки' && /^\d{1,2}\/\d{1,2}\/\d{2}$/.test(h1)) {
      headerWarnings.push(`колонка ${XLSX.utils.encode_col(c)} содержит дату «${h1}» вместо заголовка (игнорируется)`);
    }
  }

  const rows: SheetRow[] = [];
  for (let r = headerRows; r < raw.length; r++) {
    const row = (raw[r] ?? []) as unknown[];
    if (!rowHasData(row)) continue;
    if (isHelperRow(row)) continue;
    rows.push({ rowNumber: r + 1, cells: row });
  }

  return { file, department, sheetName, target, headerRows, headers, headerWarnings, rows };
}

function headerAt(sheet: ParsedSheet, index: number): string {
  return cleanText(sheet.headers[index] ?? '');
}

/* ========================================================================== */
/* Построение записей по листам (канонические позиции колонок)               */
/* ========================================================================== */

export interface LegalEntityRecord {
  department: string;
  department_id?: number | null;
  row_index: number;
  name: string | null;
  object_name: string | null;
  factual_address: string | null;
  planned_month_year: string | null;
  control_case_raw: string | null;
  control_case_zone: number | null;
  control_case_number: string | null;
  plan_event_date: string | null;
  prescription_deadline: string | null;
  unscheduled_prescription_check: string | null;
  work_suspension_date: string | null;
  enhanced_regime_1_until: string | null;
  enhanced_regime_2_until: string | null;
  enhanced_inspection_1_date: string | null;
  enhanced_inspection_2_date: string | null;
  intensified_control_until: string | null;
  intensified_control_check: string | null;
  violations_found: number | null;
  violations_fixed: number | null;
  admin_measures: string | null;
  notes: string | null;
  status: string | null;
  status_raw: string | null;
  status_code: StatusCode;
  has_data_anomaly: boolean;
  anomaly_note: string | null;
  import_hash: string;
  source_file: string;
  source_sheet: string;
  source_row: number;
  zone_id?: number | null;
  id?: string;
}

interface ImportAnomaly {
  department: string;
  sourceRow: number;
  kind: string;
  note: string;
}

function makeImportHash(department: string, target: TargetSheet, excelRow: number, name: string | null): string {
  return createHash('sha256')
    .update(`${department}|${target}|${excelRow}|${name ?? ''}`, 'utf8')
    .digest('hex')
    .slice(0, 40);
}

/**
 * «Юр. лица»: колонки A–R (0–17), строки данных начинаются после двух шапок.
 *   A № | B name | C object | D план (мес, год) | E КНД | F план. дата |
 *   G срок предписания | H внеплан. исполнение | I приостановка |
 *   J I-перевод | K II-перевод | L I-дата | M II-дата |
 *   N выявлено | O устранено | P админ. меры | Q примечания | R статус
 */
function buildLegalEntities(
  worksheet: any,
  sheet: ParsedSheet,
  anomalies: ImportAnomaly[]
): LegalEntityRecord[] {
  const records: LegalEntityRecord[] = [];
  let seq = 0;

  for (const { rowNumber, cells: row } of sheet.rows) {
    const name = cleanText(row[1]) || null;
    const objectName = cleanText(row[2]) || null;
    const plannedMonthYear = monthYear(row[3]);

    // КНД: берём значение ячейки с учётом формата (Excel мог превратить «11/8» в дату)
    const kndCell = worksheet[XLSX.utils.encode_cell({ c: 4, r: rowNumber - 1 })];
    const kndValue = kndCell ? kndValueFromCell(kndCell) : row[4];
    const knd = parseControlCaseNumber(kndValue);

    const planEvent = parseDateField(row[5]);
    const prescription = parseDateField(row[6]);
    const unscheduled = parseDateField(row[7]);
    const suspension = parseDateField(row[8]);
    const regime1 = parseDateField(row[9]);
    const regime2 = parseDateField(row[10]);
    const inspection1 = parseDateField(row[11]);
    const inspection2 = parseDateField(row[12]);

    const violationsFound = toInt(row[13]);
    const violationsFixed = toInt(row[14]);
    const adminMeasures = cleanText(row[15]) || null;
    const notes = cleanText(row[16]) || null;
    const status = normalizeStatus(row[17]);

    const meaningful =
      name ||
      objectName ||
      knd.raw ||
      planEvent.date ||
      prescription.date ||
      unscheduled.date ||
      suspension.date ||
      regime1.raw ||
      regime2.raw ||
      inspection1.raw ||
      inspection2.raw ||
      violationsFound != null ||
      adminMeasures ||
      notes ||
      status.raw;
    if (!meaningful) continue;

    const anomaly = detectAnomalies({
      status_code: status.code,
      violations_found: violationsFound,
      violations_fixed: violationsFixed,
      enhanced_regime_1_raw: regime1.raw,
      enhanced_regime_2_raw: regime2.raw,
      enhanced_inspection_1_raw: inspection1.raw,
      enhanced_inspection_2_raw: inspection2.raw,
      unscheduled_prescription_date: unscheduled.date,
      enhanced_regime_1_date: regime1.date,
      enhanced_regime_2_date: regime2.date,
      enhanced_inspection_1_date: inspection1.date,
      enhanced_inspection_2_date: inspection2.date,
    });

    seq += 1;
    if (anomaly.has_data_anomaly && anomaly.anomaly_note) {
      for (const note of anomaly.anomaly_note.split('; ')) {
        anomalies.push({
          department: sheet.department,
          sourceRow: rowNumber,
          kind: anomalyKind(note),
          note,
        });
      }
    }

    records.push({
      department: sheet.department,
      row_index: seq,
      name,
      object_name: objectName,
      factual_address: objectName,
      planned_month_year: plannedMonthYear,
      control_case_raw: knd.raw,
      control_case_zone: knd.zone,
      control_case_number: knd.caseNumber,
      plan_event_date: planEvent.date,
      prescription_deadline: prescription.date,
      unscheduled_prescription_check: unscheduled.date,
      work_suspension_date: suspension.date,
      enhanced_regime_1_until: regime1.date,
      enhanced_regime_2_until: regime2.date,
      enhanced_inspection_1_date: inspection1.date,
      enhanced_inspection_2_date: inspection2.date,
      intensified_control_until: regime1.date,
      intensified_control_check: inspection1.date,
      violations_found: violationsFound,
      violations_fixed: violationsFixed,
      admin_measures: adminMeasures,
      notes,
      status: status.raw,
      status_raw: status.raw,
      status_code: status.code,
      has_data_anomaly: anomaly.has_data_anomaly,
      anomaly_note: anomaly.anomaly_note,
      import_hash: makeImportHash(sheet.department, sheet.target, rowNumber, name),
      source_file: sheet.file,
      source_sheet: sheet.sheetName,
      source_row: rowNumber,
    });
  }

  return records;
}

export interface MultistoryRecord {
  department: string;
  department_id?: number | null;
  row_index: number;
  management_org_info: string | null;
  building_address: string | null;
  floors_count: number | null;
  vmk_date: string | null;
  violations_found: number | null;
  violations_resolved: number | null;
  violations_found_raw: string | null;
  violations_resolved_raw: string | null;
  prescription_due_date: string | null;
  enhanced_regime_1_until: string | null;
  enhanced_regime_2_until: string | null;
  enhanced_inspection_1_date: string | null;
  enhanced_inspection_2_date: string | null;
  status_raw: string | null;
  status_code: StatusCode;
  notes: string | null;
  has_data_anomaly: boolean;
  anomaly_note: string | null;
  import_hash: string;
  source_file: string;
  source_sheet: string;
  source_row: number;
  id?: string;
}

/**
 * «Многоэтажки»: A–N (0–13).
 *   A № | B management_org_info | C адрес дома | D этажность | E ВМК |
 *   F выявлено | G устранено | H срок предписания | I I-перевод | J II-перевод |
 *   K I-дата | L II-дата | M статус | N примечание
 * row_index = seq (порядковый номер содержательной строки листа, 1..N).
 */
function buildMultistoryBuildings(
  sheet: ParsedSheet,
  anomalies: ImportAnomaly[]
): MultistoryRecord[] {
  const records: MultistoryRecord[] = [];
  let seq = 0;

  for (const { rowNumber, cells: row } of sheet.rows) {
    const status = normalizeStatus(row[12]);
    const managementOrg = cleanText(row[1]) || null;
    const address = cleanText(row[2]) || null;
    const floors = toInt(row[3]);
    const notes = cleanText(row[13]) || null;

    const dateField = (value: unknown, field: string): { date: string | null; raw: string | null; check: MultistoryDateCheck } => {
      const rawTextValue = rawText(value);
      const date = parseMultistoryDate(value);
      const raw = hasDateText(rawTextValue) ? rawTextValue : null;
      return { date, raw, check: { field, raw, date } };
    };

    const vmk = dateField(row[4], 'vmk_date');
    const due = dateField(row[7], 'prescription_due_date');
    const regime1 = dateField(row[8], 'enhanced_regime_1_until');
    const regime2 = dateField(row[9], 'enhanced_regime_2_until');
    const inspection1 = dateField(row[10], 'enhanced_inspection_1_date');
    const inspection2 = dateField(row[11], 'enhanced_inspection_2_date');

    const violationsFound = parseViolationCount(row[5]);
    const fixedTextClean = cleanText(row[6]);
    let violationsResolved = parseViolationCount(row[6]);
    if (
      fixedTextClean &&
      /устранены?\s+в\s+полном\s+об[её]ме/i.test(fixedTextClean) &&
      fixedTextClean.length < 60
    ) {
      violationsResolved = violationsFound;
    }
    const violationsFoundRaw = rawMultilineText(row[5]) || null;
    const violationsResolvedRaw = rawMultilineText(row[6]) || null;

    const meaningful =
      managementOrg ||
      address ||
      floors != null ||
      vmk.date ||
      vmk.raw ||
      violationsFound != null ||
      violationsResolved != null ||
      violationsFoundRaw ||
      violationsResolvedRaw ||
      due.date ||
      due.raw ||
      regime1.date ||
      regime1.raw ||
      regime2.date ||
      regime2.raw ||
      inspection1.date ||
      inspection1.raw ||
      inspection2.date ||
      inspection2.raw ||
      status.raw ||
      notes;
    if (!meaningful) continue;

    const anomaly = detectMultistoryAnomalies({
      status_code: status.code,
      violations_found: violationsFound,
      violations_resolved: violationsResolved,
      enhanced_regime_1_raw: regime1.raw,
      enhanced_regime_2_raw: regime2.raw,
      enhanced_inspection_1_raw: inspection1.raw,
      enhanced_inspection_2_raw: inspection2.raw,
      vmk_date_raw: vmk.raw,
      enhanced_regime_1_date: regime1.date,
      enhanced_regime_2_date: regime2.date,
      enhanced_inspection_1_date: inspection1.date,
      enhanced_inspection_2_date: inspection2.date,
      dateChecks: [vmk.check, due.check, regime1.check, regime2.check, inspection1.check, inspection2.check],
    });

    seq += 1;
    if (anomaly.has_data_anomaly && anomaly.anomaly_note) {
      for (const note of anomaly.anomaly_note.split('; ')) {
        anomalies.push({
          department: sheet.department,
          sourceRow: rowNumber,
          kind: anomalyKind(note),
          note,
        });
      }
    }

    records.push({
      department: sheet.department,
      row_index: seq,
      management_org_info: managementOrg,
      building_address: address,
      floors_count: floors,
      vmk_date: vmk.date,
      violations_found: violationsFound,
      violations_resolved: violationsResolved,
      violations_found_raw: violationsFoundRaw,
      violations_resolved_raw: violationsResolvedRaw,
      prescription_due_date: due.date,
      enhanced_regime_1_until: regime1.date,
      enhanced_regime_2_until: regime2.date,
      enhanced_inspection_1_date: inspection1.date,
      enhanced_inspection_2_date: inspection2.date,
      status_raw: status.raw,
      status_code: status.code,
      notes,
      has_data_anomaly: anomaly.has_data_anomaly,
      anomaly_note: anomaly.anomaly_note,
      import_hash: makeImportHash(
        sheet.department,
        sheet.target,
        rowNumber,
        `${address ?? ''}|${managementOrg ?? ''}`
      ),
      source_file: sheet.file,
      source_sheet: sheet.sheetName,
      source_row: rowNumber,
    });
  }

  return records;
}

/** «Пожары»: A–P (0–15). Колонки правее (Q и далее) — служебные хвосты. */
function buildFires(sheet: ParsedSheet): Record<string, unknown>[] {
  const records: Record<string, unknown>[] = [];

  for (let idx = 0; idx < sheet.rows.length; idx++) {
    const row = sheet.rows[idx].cells;
    const record = {
      department: sheet.department,
      // Номер строки данных в листе — совместимость с прежним импортёром
      row_index: idx + 1,
      fire_card_number: cleanText(row[1]) || null,
      fire_date: toDate(row[2]),
      fire_time: toTime(row[3]),
      settlement: cleanText(row[4]) || null,
      address: cleanText(row[5]) || null,
      owner: cleanText(row[6]) || null,
      object: cleanText(row[7]) || null,
      cause: cleanText(row[8]) || null,
      guilty_person: cleanText(row[9]) || null,
      damage_amount: toNumeric(row[10]),
      injured: cleanText(row[11]) || null,
      deceased: cleanText(row[12]) || null,
      decision: cleanText(row[13]) || null,
      measures: cleanText(row[14]) || null,
      notes: cleanText(row[15]) || null,
    };
    const meaningful =
      record.fire_card_number ||
      record.fire_date ||
      record.settlement ||
      record.address ||
      record.owner ||
      record.object ||
      record.cause ||
      record.guilty_person ||
      record.damage_amount != null ||
      record.injured ||
      record.deceased ||
      record.decision ||
      record.measures ||
      record.notes;
    if (!meaningful) continue;
    records.push(record);
  }

  return records;
}

/**
 * «Возгорания»: A–K (0–10).
 * Исключение: в файле СВПЧ-2 «Примечание» фактически лежит в колонке M (12),
 * а K (10) пуста — определяем позицию примечания по шапке.
 */
function buildIgnitions(sheet: ParsedSheet): Record<string, unknown>[] {
  const notesIdx =
    headerAt(sheet, 10) !== 'Примечание' && headerAt(sheet, 12) === 'Примечание' ? 12 : 10;

  const records: Record<string, unknown>[] = [];

  for (let idx = 0; idx < sheet.rows.length; idx++) {
    const row = sheet.rows[idx].cells;
    const record = {
      department: sheet.department,
      row_index: idx + 1,
      ignition_date: toDate(row[1]),
      settlement: cleanText(row[2]) || null,
      address: cleanText(row[3]) || null,
      owner: cleanText(row[4]) || null,
      object: cleanText(row[5]) || null,
      area_sqm: toNumeric(row[6]),
      cause: cleanText(row[7]) || null,
      guilty_person: cleanText(row[8]) || null,
      decision: cleanText(row[9]) || null,
      notes: cleanText(row[notesIdx]) || null,
    };
    const meaningful =
      record.ignition_date ||
      record.settlement ||
      record.address ||
      record.owner ||
      record.object ||
      record.area_sqm != null ||
      record.cause ||
      record.guilty_person ||
      record.decision ||
      record.notes;
    if (!meaningful) continue;
    records.push(record);
  }

  return records;
}

/* ========================================================================== */
/* Разбор файла                                                               */
/* ========================================================================== */

interface FileResult {
  file: string;
  department: string;
  missing: boolean;
  sheets: {
    sheetName: string;
    target: TargetSheet;
    headerRows: 1 | 2;
    headerWarnings: string[];
    rows: number;
    imported: number;
    omitted: number;
  }[];
  legalEntities: LegalEntityRecord[];
  multistoryBuildings: MultistoryRecord[];
  fires: Record<string, unknown>[];
  ignitions: Record<string, unknown>[];
  anomalies: ImportAnomaly[];
}

function parseWorkbookFile(file: string, department: string, dataDir: string): FileResult {
  const filePath = join(dataDir, file);
  const result: FileResult = {
    file,
    department,
    missing: false,
    sheets: [],
    legalEntities: [],
    multistoryBuildings: [],
    fires: [],
    ignitions: [],
    anomalies: [],
  };

  if (!existsSync(filePath)) {
    result.missing = true;
    return result;
  }

  const workbook = XLSX.readFile(filePath, { cellNF: true });

  for (const sheetName of workbook.SheetNames) {
    const target = resolveTargetSheet(sheetName);
    if (!target) continue; // «Селектор», «Отчёт», месячные и «По/С нарастающей» не читаем

    const worksheet = workbook.Sheets[sheetName];
    const parsed = readSheet(worksheet, file, department, sheetName, target);

    let imported = 0;
    let kept = 0;
    switch (target) {
      case 'Юр. лица': {
        const recs = buildLegalEntities(worksheet, parsed, result.anomalies);
        result.legalEntities.push(...recs);
        kept = recs.length;
        imported = recs.length;
        break;
      }
      case 'Многоэтажки': {
        const recs = buildMultistoryBuildings(parsed, result.anomalies);
        result.multistoryBuildings.push(...recs);
        kept = recs.length;
        imported = recs.length;
        break;
      }
      case 'Пожары': {
        const recs = buildFires(parsed);
        result.fires.push(...recs);
        kept = recs.length;
        imported = recs.length;
        break;
      }
      case 'Возгорания': {
        const recs = buildIgnitions(parsed);
        result.ignitions.push(...recs);
        kept = recs.length;
        imported = recs.length;
        break;
      }
    }

    result.sheets.push({
      sheetName,
      target,
      headerRows: parsed.headerRows,
      headerWarnings: parsed.headerWarnings,
      rows: parsed.rows.length,
      imported,
      omitted: Math.max(0, parsed.rows.length - kept),
    });
  }

  return result;
}

/* ========================================================================== */
/* Запись в Supabase (только не dry-run)                                      */
/* ========================================================================== */

function getSupabaseClient() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error(
      'Не заданы SUPABASE_URL и/или SUPABASE_SERVICE_ROLE_KEY (корневой .env или переменные окружения)'
    );
  }
  return createClient(url, key, { auth: { persistSession: false } });
}

async function upsertChunked(
  supabase: any,
  table: string,
  records: Record<string, unknown>[],
  onConflict: string
): Promise<number> {
  if (records.length === 0) return 0;
  for (let i = 0; i < records.length; i += CHUNK_SIZE) {
    const chunk = records.slice(i, i + CHUNK_SIZE);
    const { error } = await supabase.from(table).upsert(chunk, { onConflict });
    if (error) {
      throw new Error(`upsert ${table} (${onConflict}), строки ${i + 1}–${i + chunk.length}: ${error.message}`);
    }
  }
  return records.length;
}

async function loadDepartments(supabase: any): Promise<Map<string, number>> {
  const { data, error } = await supabase.from('departments').select('id, name');
  if (error) {
    throw new Error(
      `Не удалось прочитать departments (${error.message}). Сначала выполните supabase/schema.sql и supabase/seed_departments.sql.`
    );
  }
  const map = new Map<string, number>();
  for (const d of data ?? []) map.set(cleanText(d.name), d.id);
  return map;
}

async function ensureZonesMap(supabase: any, zoneNumbers: number[]): Promise<Map<number, number>> {
  const unique = [...new Set(zoneNumbers.filter((z) => Number.isInteger(z) && z > 0))];
  if (unique.length === 0) return new Map();
  const { error: upsertErr } = await supabase
    .from('zones')
    .upsert(
      unique.map((zone_number) => ({ zone_number, name: `Зона ${zone_number}` })),
      { onConflict: 'zone_number', ignoreDuplicates: true }
    );
  if (upsertErr) throw upsertErr;
  const { data, error } = await supabase.from('zones').select('id, zone_number').in('zone_number', unique);
  if (error) throw error;
  return new Map((data ?? []).map((z: any) => [z.zone_number, z.id]));
}

/** Удаляет неиспользуемые зоны (не встречаются в КНД и не назначены пользователям). */
async function pruneUnusedZones(supabase: any, usedZoneNumbers: Set<number>): Promise<number> {
  const { data: zones, error } = await supabase.from('zones').select('id, zone_number');
  if (error) throw error;
  const { data: profiles } = await supabase.from('profiles').select('zone_id').not('zone_id', 'is', null);
  const keepIds = new Set((profiles ?? []).map((p: any) => p.zone_id));
  const toDelete = (zones ?? [])
    .filter((z: any) => !usedZoneNumbers.has(z.zone_number) && !keepIds.has(z.id))
    .map((z: any) => z.id);
  let removed = 0;
  for (let i = 0; i < toDelete.length; i += 100) {
    const chunk = toDelete.slice(i, i + 100);
    const { data, error: delErr } = await supabase.from('zones').delete().in('id', chunk).select('id');
    if (delErr) {
      console.warn('[WARN] Не удалось удалить неиспользуемые зоны:', delErr.message);
      return removed;
    }
    removed += (data ?? []).length;
  }
  return removed;
}

interface ExistingLegalRow {
  id: string;
  row_index: number;
  name: string | null;
  import_hash: string | null;
}

async function fetchExistingLegalRows(supabase: any, departmentId: number): Promise<ExistingLegalRow[]> {
  const all: ExistingLegalRow[] = [];
  const page = 1000;
  let from = 0;
  for (;;) {
    const { data, error } = await supabase
      .from('legal_entities')
      .select('id, row_index, name, import_hash')
      .eq('department_id', departmentId)
      .order('row_index', { ascending: true })
      .order('id', { ascending: true })
      .range(from, from + page - 1);
    if (error) throw error;
    all.push(...((data ?? []) as ExistingLegalRow[]));
    if (!data || data.length < page) break;
    from += page;
  }
  return all;
}

function nameKey(name: string | null): string {
  return cleanText(name).toLowerCase().replace(/ё/g, 'е');
}

/**
 * Запись legal_entities пачками по 500:
 *   1) строки, уже имеющие import_hash, обновляются по UNIQUE (department_id, import_hash);
 *   2) старые строки без import_hash «усыновляются» по названию и позиции,
 *      чтобы повторный импорт не создавал дубли (обновление по id);
 *   3) остальные вставляются с конфликтом по (department_id, import_hash).
 */
async function writeLegalEntities(
  supabase: any,
  records: LegalEntityRecord[],
  deptMap: Map<string, number>,
  zonesMap: Map<number, number>
): Promise<{ written: number; adopted: number; inserted: number }> {
  const byDept = new Map<string, LegalEntityRecord[]>();
  for (const r of records) {
    r.department_id = deptMap.get(cleanText(r.department)) ?? null;
    r.zone_id = r.control_case_zone != null ? (zonesMap.get(r.control_case_zone) ?? null) : null;
    if (!byDept.has(r.department)) byDept.set(r.department, []);
    byDept.get(r.department)!.push(r);
  }

  let adopted = 0;
  const toUpsertHash: LegalEntityRecord[] = [];

  for (const [department, deptRecords] of byDept) {
    const deptId = deptMap.get(cleanText(department));
    if (deptId == null) {
      throw new Error(`Подразделение «${department}» отсутствует в departments. Выполните supabase/seed_departments.sql.`);
    }
    const existing = await fetchExistingLegalRows(supabase, deptId);
    const existingHashes = new Set(existing.map((r) => r.import_hash).filter(Boolean) as string[]);

    // Кандидаты на «усыновление» — только старые строки без import_hash
    const legacyByName = new Map<string, ExistingLegalRow[]>();
    for (const row of existing) {
      if (row.import_hash) continue;
      const key = nameKey(row.name);
      if (!legacyByName.has(key)) legacyByName.set(key, []);
      legacyByName.get(key)!.push(row);
    }

    const deptAdopted: LegalEntityRecord[] = [];
    for (const rec of deptRecords) {
      if (existingHashes.has(rec.import_hash)) {
        toUpsertHash.push(rec);
        continue;
      }
      const candidates = legacyByName.get(nameKey(rec.name)) ?? [];
      if (candidates.length === 0) {
        toUpsertHash.push(rec);
        continue;
      }
      // Уточняем по номеру строки (старый импортёр мог считать подзаголовок первой строкой)
      let match = candidates.find((c) => c.row_index === rec.row_index);
      if (!match) match = candidates.find((c) => c.row_index === rec.row_index + 1);
      if (!match && candidates.length === 1) match = candidates[0];
      if (!match) {
        toUpsertHash.push(rec);
        continue;
      }
      rec.id = match.id;
      legacyByName.set(
        nameKey(rec.name),
        (legacyByName.get(nameKey(rec.name)) ?? []).filter((c) => c.id !== match!.id)
      );
      deptAdopted.push(rec);
      adopted += 1;
    }

    if (deptAdopted.length > 0) {
      // id + department_id + import_hash уже есть в записи → ON CONFLICT (id) обновит строку
      for (let i = 0; i < deptAdopted.length; i += CHUNK_SIZE) {
        const chunk = deptAdopted.slice(i, i + CHUNK_SIZE);
        const { error } = await supabase.from('legal_entities').upsert(chunk, { onConflict: 'id' });
        if (error) {
          throw new Error(`upsert legal_entities (adoption), ${department}, строки ${i + 1}–${i + chunk.length}: ${error.message}`);
        }
      }
    }
  }

  const inserted = await upsertChunked(
    supabase,
    'legal_entities',
    toUpsertHash as unknown as Record<string, unknown>[],
    'department_id,import_hash'
  );

  return { written: adopted + inserted, adopted, inserted };
}

interface ExistingMultistoryRow {
  id: string;
  row_index: number;
  building_address: string | null;
  import_hash: string | null;
}

async function fetchExistingMultistoryRows(supabase: any, departmentId: number): Promise<ExistingMultistoryRow[]> {
  const all: ExistingMultistoryRow[] = [];
  const page = 1000;
  let from = 0;
  for (;;) {
    const { data, error } = await supabase
      .from('multistory_buildings')
      .select('id, row_index, building_address, import_hash')
      .eq('department_id', departmentId)
      .order('row_index', { ascending: true })
      .order('id', { ascending: true })
      .range(from, from + page - 1);
    if (error) throw error;
    all.push(...((data ?? []) as ExistingMultistoryRow[]));
    if (!data || data.length < page) break;
    from += page;
  }
  return all;
}

function addressKey(address: string | null): string {
  return cleanText(address).toLowerCase().replace(/ё/g, 'е');
}

/**
 * Запись multistory_buildings пачками по 500:
 *   1) строки с уже известным import_hash обновляются по UNIQUE (department_id, import_hash);
 *   2) старые строки без import_hash «усыновляются» по адресу дома и позиции
 *      (старый импортёр нумеровал row_index на 1 больше: idx + 2), обновление по id;
 *   3) остальные вставляются с конфликтом по (department_id, import_hash).
 */
async function writeMultistoryBuildings(
  supabase: any,
  records: MultistoryRecord[],
  deptMap: Map<string, number>
): Promise<{ written: number; adopted: number; inserted: number }> {
  const byDept = new Map<string, MultistoryRecord[]>();
  for (const r of records) {
    r.department_id = deptMap.get(cleanText(r.department)) ?? null;
    if (!byDept.has(r.department)) byDept.set(r.department, []);
    byDept.get(r.department)!.push(r);
  }

  let adopted = 0;
  const toUpsertHash: MultistoryRecord[] = [];

  for (const [department, deptRecords] of byDept) {
    const deptId = deptMap.get(cleanText(department));
    if (deptId == null) {
      throw new Error(`Подразделение «${department}» отсутствует в departments. Выполните supabase/seed_departments.sql.`);
    }
    const existing = await fetchExistingMultistoryRows(supabase, deptId);
    const existingHashes = new Set(existing.map((r) => r.import_hash).filter(Boolean) as string[]);

    const legacyByAddress = new Map<string, ExistingMultistoryRow[]>();
    for (const row of existing) {
      if (row.import_hash) continue;
      const key = addressKey(row.building_address);
      if (!legacyByAddress.has(key)) legacyByAddress.set(key, []);
      legacyByAddress.get(key)!.push(row);
    }

    const deptAdopted: MultistoryRecord[] = [];
    for (const rec of deptRecords) {
      if (existingHashes.has(rec.import_hash)) {
        toUpsertHash.push(rec);
        continue;
      }
      const candidates = legacyByAddress.get(addressKey(rec.building_address)) ?? [];
      if (candidates.length === 0) {
        toUpsertHash.push(rec);
        continue;
      }
      // Старая нумерация: row_index = idx + 2, новая: seq = idx + 1 → сначала
      // ищем rec.row_index + 1 / rec.row_index, иначе берём первую оставшуюся
      // строку с тем же адресом (кандидаты отсортированы по row_index),
      // чтобы не оставлять дублей из-за сдвига нумерации после пустых строк.
      let match = candidates.find((c) => c.row_index === rec.row_index + 1);
      if (!match) match = candidates.find((c) => c.row_index === rec.row_index);
      if (!match) match = candidates[0];
      if (!match) {
        toUpsertHash.push(rec);
        continue;
      }
      rec.id = match.id;
      legacyByAddress.set(
        addressKey(rec.building_address),
        (legacyByAddress.get(addressKey(rec.building_address)) ?? []).filter((c) => c.id !== match!.id)
      );
      deptAdopted.push(rec);
      adopted += 1;
    }

    if (deptAdopted.length > 0) {
      for (let i = 0; i < deptAdopted.length; i += CHUNK_SIZE) {
        const chunk = deptAdopted.slice(i, i + CHUNK_SIZE);
        const { error } = await supabase.from('multistory_buildings').upsert(chunk, { onConflict: 'id' });
        if (error) {
          throw new Error(`upsert multistory_buildings (adoption), ${department}, строки ${i + 1}–${i + chunk.length}: ${error.message}`);
        }
      }
    }
  }

  const inserted = await upsertChunked(
    supabase,
    'multistory_buildings',
    toUpsertHash as unknown as Record<string, unknown>[],
    'department_id,import_hash'
  );

  return { written: adopted + inserted, adopted, inserted };
}

/* ========================================================================== */
/* Отчёт                                                                      */
/* ========================================================================== */

function printFileReport(r: FileResult): void {
  console.log(`\n[FILE] ${r.file}`);
  if (r.missing) {
    console.log('  [WARN] файл не найден — пропущен');
    return;
  }
  for (const s of r.sheets) {
    const sheetLabel = s.sheetName === s.target ? `«${s.sheetName}»` : `«${s.sheetName}» → «${s.target}»`;
    const warn = s.headerWarnings.length > 0 ? ` | шапка: ${s.headerWarnings.join('; ')}` : '';
    console.log(
      `  ${sheetLabel}: шапка ${s.headerRows} стр., строк данных ${s.rows}, принято ${s.imported}` +
        (s.omitted > 0 ? `, отброшено пустых ${s.omitted}` : '') +
        warn
    );
  }
}

function printAnomalyReport(all: FileResult[]): void {
  const anomalies = all.flatMap((r) => r.anomalies);
  console.log('\n' + '='.repeat(78));
  console.log('АНОМАЛИИ ДАННЫХ (мягкие проверки, импорт не блокируют)');
  console.log('='.repeat(78));
  if (anomalies.length === 0) {
    console.log('  Аномалий не обнаружено.');
    return;
  }
  const byKind = new Map<string, ImportAnomaly[]>();
  for (const a of anomalies) {
    if (!byKind.has(a.kind)) byKind.set(a.kind, []);
    byKind.get(a.kind)!.push(a);
  }
  const titles: Record<string, string> = {
    status_resolved_but_found_gt_fixed: 'статус resolved, но выявлено > устранено (юр. лица)',
    status_resolved_but_found_gt_resolved: 'статус resolved, но выявлено > устранено (многоэтажки)',
    ii_transfer_without_i_transfer: 'II-перевод без I-перевода',
    ii_inspection_without_i_inspection: 'II-дата без I-даты',
    i_inspection_without_transfer_or_vmk: 'I-дата без I-перевода и без ВМК',
    ii_inspection_without_transfer_or_vmk: 'II-дата без II-перевода и без ВМК',
    date_parse_failed: 'нераспознанная дата в поле срока/ВМК',
  };
  for (const [kind, list] of byKind) {
    console.log(`\n  ${titles[kind] ?? kind}: ${list.length}`);
    for (const a of list.slice(0, 20)) {
      console.log(`    - ${a.department}, строка Excel ${a.sourceRow}: ${a.note}`);
    }
    if (list.length > 20) console.log(`    … ещё ${list.length - 20}`);
  }
  console.log(`\n  ВСЕГО аномалий: ${anomalies.length}`);
}

function printTotals(results: FileResult[]): void {
  const totals = {
    files: results.filter((r) => !r.missing).length,
    legalEntities: results.reduce((s, r) => s + r.legalEntities.length, 0),
    multistoryBuildings: results.reduce((s, r) => s + r.multistoryBuildings.length, 0),
    fires: results.reduce((s, r) => s + r.fires.length, 0),
    ignitions: results.reduce((s, r) => s + r.ignitions.length, 0),
    anomalies: results.reduce((s, r) => s + r.anomalies.length, 0),
  };
  console.log('\n' + '='.repeat(78));
  console.log('ИТОГО ПО 8 ФАЙЛАМ');
  console.log('='.repeat(78));
  console.log(`  Файлов обработано:      ${totals.files}`);
  console.log(`  Юр. лица:               ${totals.legalEntities}`);
  console.log(`  Многоэтажки:            ${totals.multistoryBuildings}`);
  console.log(`  Пожары:                 ${totals.fires}`);
  console.log(`  Возгорания:             ${totals.ignitions}`);
  console.log(`  Аномалий (строк-признаков): ${totals.anomalies}`);
  return;
}

/* ========================================================================== */
/* main                                                                       */
/* ========================================================================== */

async function main(): Promise<void> {
  loadDotEnv();
  const dryRun = process.argv.includes('--dry-run');
  const dataDirArg = process.argv.find((a) => a.startsWith('--data-dir='));
  const dataDir = dataDirArg ? dataDirArg.slice('--data-dir='.length) : DATA_DIR;

  console.log('[START] Импорт выгрузок ГПН');
  console.log(`[INFO] Каталог данных: ${dataDir}`);
  console.log(`[INFO] Режим: ${dryRun ? 'DRY-RUN (без записи в БД)' : 'ЗАПИСЬ В БД'}`);

  const results: FileResult[] = [];
  for (const f of FILES) {
    const res = parseWorkbookFile(f.file, f.department, dataDir);
    results.push(res);
    printFileReport(res);
  }

  printAnomalyReport(results);
  printTotals(results);

  if (dryRun) {
    console.log('\n[DRY-RUN] Запись в БД не выполнялась. Для импорта: npm run import:data');
    return;
  }

  const supabase = getSupabaseClient();
  const deptMap = await loadDepartments(supabase);
  const missingDepts = FILES.map((f) => f.department).filter((d) => !deptMap.has(d));
  if (missingDepts.length > 0) {
    throw new Error(`В departments нет подразделений: ${missingDepts.join(', ')}. Выполните supabase/seed_departments.sql.`);
  }

  console.log('\n[DB] Запись данных...');
  const legalEntities = results.flatMap((r) => r.legalEntities);
  const multistoryBuildings = results.flatMap((r) => r.multistoryBuildings);
  const fires = results.flatMap((r) => r.fires);
  const ignitions = results.flatMap((r) => r.ignitions);

  const zoneNumbers = legalEntities
    .map((r) => r.control_case_zone)
    .filter((z): z is number => z != null && Number.isInteger(z) && z > 0);
  const zonesMap = await ensureZonesMap(supabase, zoneNumbers);
  const usedZoneNumbers = new Set(zoneNumbers);

  const legalRes = await writeLegalEntities(supabase, legalEntities, deptMap, zonesMap);
  console.log(`  legal_entities: ${legalRes.written} (обновлено/усыновлено старых: ${legalRes.adopted}, вставлено/обновлено по hash: ${legalRes.inserted})`);

  const multistoryRes = await writeMultistoryBuildings(supabase, multistoryBuildings, deptMap);
  console.log(`  multistory_buildings: ${multistoryRes.written} (усыновлено старых: ${multistoryRes.adopted}, вставлено/обновлено по hash: ${multistoryRes.inserted})`);
  const firesCount = await upsertChunked(supabase, 'fires', fires, 'department,row_index');
  console.log(`  fires: ${firesCount}`);
  const ignitionsCount = await upsertChunked(supabase, 'ignitions', ignitions, 'department,row_index');
  console.log(`  ignitions: ${ignitionsCount}`);

  const pruned = await pruneUnusedZones(supabase, usedZoneNumbers);
  console.log(`[DONE] Зоны: используется ${usedZoneNumbers.size}, удалено лишних: ${pruned}`);
  console.log('[DONE] Импорт завершён успешно.');
}

main().catch((err) => {
  console.error('[FATAL]', err instanceof Error ? err.message : err);
  process.exit(1);
});
