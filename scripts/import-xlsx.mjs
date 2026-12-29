/**
 * import-xlsx.mjs
 * Импорт выгрузок ГПН УПО ГУпЧС МВД ПМР в Supabase (PostgreSQL + RLS)
 * Идемпотентный: повторный запуск обновляет существующие строки (upsert)
 *
 * Запуск:  node scripts/import-xlsx.mjs
 * Переменные окружения: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY
 * Ключ сервисной роли НЕ попадает во фронтенд.
 */

import * as XLSXns from 'xlsx';
const XLSX = XLSXns.default ?? XLSXns;
import { createClient } from '@supabase/supabase-js';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

const SUPABASE_URL = process.env.SUPABASE_URL;
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!SUPABASE_URL || !SERVICE_ROLE_KEY) {
  console.error('ОШИБКА: задайте SUPABASE_URL и SUPABASE_SERVICE_ROLE_KEY');
  process.exit(1);
}

const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
});

const DATA_DIR = join(process.cwd(), 'data');

const FILES = [
  { file: 'ОВПП Днестровск (отчёт по пожарам, проделанной работе за месяц).xlsx', department: 'ОВПП Днестровск' },
  { file: 'СВПЧ - 1 (отчёт по пожарам, проделанной работе за месяц).xlsx', department: 'СВПЧ - 1' },
  { file: 'СВПЧ - 2 (отчёт по пожарам, проделанной работе за месяц).xlsx', department: 'СВПЧ - 2' },
  { file: 'СВПЧ - 3 (отчёт по пожарам, проделанной работе за месяц).xlsx', department: 'СВПЧ - 3' },
  { file: 'СВПЧ - 6 (отчёт по пожарам, проделанной работе за месяц).xlsx', department: 'СВПЧ - 6' },
  { file: 'СВПЧ - 7 (отчёт по пожарам, проделанной работе за месяц).xlsx', department: 'СВПЧ - 7' },
  { file: 'СВПЧ - 8 (отчёт по пожарам, проделанной работе за месяц).xlsx', department: 'СВПЧ - 8' },
  { file: 'СВПЧ - 9 (отчёт по пожарам, проделанной работе за месяц).xlsx', department: 'СВПЧ - 9' },
];

const TARGET_SHEETS = new Set(['Юр. лица', 'Многоэтажки', 'Пожары', 'Возгорания']);

/* ------------------------------------------------------------------ */
/* Вспомогательные функции                                            */
/* ------------------------------------------------------------------ */

function cleanHeader(h) {
  return String(h ?? '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
}

/**
 * Парсит «Номер контрольно наблюдательного дела».
 * Примеры: «1.123», «2/45», '3\\78', '4.12.456'.
 * Первая часть до разделителя (точка / прямой / обратный слэш) = номер зоны инспектора.
 * Остальное = номер дела.
 */
function parseControlCaseNumber(raw) {
  if (raw == null) return { raw: null, zone: null, caseNumber: null };
  const s = String(raw).replace(/\u00a0/g, ' ').trim();
  if (!s) return { raw: null, zone: null, caseNumber: null };

  const sepIdx = s.search(/[.\/\\]/);
  if (sepIdx === -1) {
    const asInt = parseInt(s, 10);
    return {
      raw: s,
      zone: Number.isNaN(asInt) ? null : asInt,
      caseNumber: null,
    };
  }

  const zonePart = s.slice(0, sepIdx).trim();
  const casePart = s.slice(sepIdx + 1).trim();

  return {
    raw: s,
    zone: parseInt(zonePart, 10) || null,
    caseNumber: casePart || null,
  };
}

function toDate(value) {
  if (value == null) return null;
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString().slice(0, 10);
  }
  const s = String(value).trim();
  if (!s) return null;
  const n = Number(s);
  if (!Number.isNaN(n) && n > 30000 && n < 60000) {
    return new Date((n - 25569) * 86400 * 1000).toISOString().slice(0, 10);
  }
  // ISO YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  // DD.MM.YYYY или DD.MM.YY (часто встречается в выгрузках ПМР/РФ)
  const dmy = s.match(/^(\d{1,2})\.(\d{1,2})\.(\d{2,4})$/);
  if (dmy) {
    const day = dmy[1].padStart(2, '0');
    const month = dmy[2].padStart(2, '0');
    const year = dmy[3].length === 2 ? `20${dmy[3]}` : dmy[3];
    const iso = `${year}-${month}-${day}`;
    const y = Number(year);
    const mo = Number(month);
    const da = Number(day);
    const parsed = new Date(Date.UTC(y, mo - 1, da));
    const valid =
      parsed.getUTCFullYear() === y &&
      parsed.getUTCMonth() === mo - 1 &&
      parsed.getUTCDate() === da;
    return valid ? iso : null;
  }
  return null;
}

/** Приводит значение времени к формату HH:MM:SS (TIME в PostgreSQL). */
function toTime(value) {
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
  const s = String(value).trim();
  if (!s) return null;
  let m = s.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?/);
  if (m) {
    return [m[1], m[2], m[3] || '00'].map((n) => String(n).padStart(2, '0')).join(':');
  }
  // «12 час. 45 мин.», «12 ч 45 мин», «12 часов 45 минут»
  const hPart = s.match(/(\d{1,2})\s*(?:час|ч)/i);
  if (hPart) {
    const minPart = s.match(/(\d{1,2})\s*мин/i);
    const h = Math.min(23, parseInt(hPart[1], 10));
    const mi = minPart ? Math.min(59, parseInt(minPart[1], 10)) : 0;
    return [h, mi, 0].map((n) => String(n).padStart(2, '0')).join(':');
  }
  return null;
}

function toInt(value) {
  if (value == null) return null;
  const n = parseInt(String(value).replace(/\s/g, ''), 10);
  return Number.isNaN(n) ? null : n;
}

function toNumeric(value) {
  if (value == null) return null;
  const n = parseFloat(String(value).replace(/\s/g, '').replace(/,/g, '.'));
  return Number.isNaN(n) ? null : n;
}

function rowHasData(row) {
  return row.some((cell) => String(cell ?? '').trim() !== '');
}

/* ------------------------------------------------------------------ */
/* Тематические импортеры (универсальный upsert)                      */
/* ------------------------------------------------------------------ */

async function upsertRecords(table, records) {
  if (records.length === 0) return 0;
  const CHUNK_SIZE = 500;
  for (let i = 0; i < records.length; i += CHUNK_SIZE) {
    const chunk = records.slice(i, i + CHUNK_SIZE);
    const { error } = await supabase
      .from(table)
      .upsert(chunk, { onConflict: 'department,row_index' });
    if (error) throw error;
  }
  return records.length;
}

async function ensureZonesMap(zoneNumbers) {
  const unique = [...new Set(zoneNumbers.filter((z) => Number.isInteger(z) && z > 0))];
  if (unique.length === 0) return new Map();

  const { error: upsertErr } = await supabase
    .from('zones')
    .upsert(
      unique.map((zone_number) => ({ zone_number, name: `Зона ${zone_number}` })),
      { onConflict: 'zone_number', ignoreDuplicates: true }
    );
  if (upsertErr) throw upsertErr;

  const { data, error: selectErr } = await supabase
    .from('zones')
    .select('id, zone_number')
    .in('zone_number', unique);
  if (selectErr) throw selectErr;

  return new Map((data ?? []).map((z) => [z.zone_number, z.id]));
}

async function importJuridicalPersons(rows, headers, department) {
  const parsedRows = rows.map((r) => {
    const get = (name) => {
      const idx = headers.indexOf(name);
      return idx >= 0 ? r[idx] : null;
    };
    return {
      get,
      parsed: parseControlCaseNumber(get('Номер контрольно наблюдательного дела')),
    };
  });

  const zonesMap = await ensureZonesMap(parsedRows.map((x) => x.parsed.zone));

  const records = parsedRows.map(({ get, parsed }, i) => {
    return {
      department,
      row_index: i + 1,
      name:
        get('Наименование, юридический адрес юридического лица (ФИО индивидуального предпринимателя)') ||
        get('Наименование, юридический адрес юридического лица') ||
        null,
      object_name: get('Наименование объекта, фактический адрес осуществления деятельности') || null,
      factual_address: get('Наименование объекта, фактический адрес осуществления деятельности') || null,
      planned_month_year: get('Дата планируемого мероприятия по контролю (месяц, год)') || null,
      control_case_raw: parsed.raw,
      control_case_zone: parsed.zone,
      control_case_number: parsed.caseNumber,
      zone_id: parsed.zone ? (zonesMap.get(parsed.zone) ?? null) : null,
      plan_event_date: toDate(get('Плановое мероприятие по контролю (дата проведения)')),
      prescription_deadline: toDate(get('Срок исполнения предписания (дата)')),
      unscheduled_prescription_check: toDate(
        get('Внеплановое мероприятие по контролю на предмет исполнения предписания (дата проведения)')
      ),
      work_suspension_date: toDate(
        get('Приостановка работы организации (отдельного производства), производственного участка, эксплуатации здания, помщения, проведения отдельного вида работ (дата приостановки, дата принятия решения о возможности дальнейшей эксплуатации)')
      ),
      intensified_control_until: toDate(
        get('Перевод на усиленный режим контроля (надзора) сроком до (дата)')
      ),
      intensified_control_check: toDate(
        get('Внеплановое мероприятие по контролю в период усиленного режима контроля (дата проведения)')
      ),
      violations_found: toInt(get('Количество выявленных нарушений')),
      violations_fixed: toInt(get('Количество устраненных нарушений')),
      admin_measures: get(
        'Меры административного воздействия (№ протокола, от какого числа, физ.л/ИП/юр.л. ), штраф/предупреждение, РУ МЗП/сумма штрафа)'
      ) || null,
      notes: get('Примечания (данные о ликвида ции, реорганизации, отсутствии деятельности, контрольных мероприятиях на основании заявлений, жалоб и др.)') || null,
      status: get('Статус') || null,
    };
  });

  const meaningful = records.filter(
    (r) =>
      r.name || r.object_name || r.control_case_raw || r.plan_event_date ||
      r.prescription_deadline || r.unscheduled_prescription_check || r.work_suspension_date ||
      r.intensified_control_until || r.intensified_control_check || r.admin_measures ||
      r.notes || r.status
  );
  return upsertRecords('juridical_persons', meaningful);
}

async function importApartmentBuildings(rows, headers, department) {
  const records = rows.map((r, i) => {
    const get = (name) => {
      const idx = headers.indexOf(name);
      return idx >= 0 ? r[idx] : null;
    };
    return {
      department,
      row_index: i + 1,
      name: get('Наименование, юридический адрес юридического лица') || null,
      building_address: get('Адрес жилого дома') || null,
      floors: toInt(get('Этажность')),
      vmk_date: toDate(get('ВМК (дата проведения)')),
      violations_found: get('Выявленные нарушения') || null,
      violations_fixed: get('Устраненные нарушения') || null,
      prescription_deadline: toDate(get('Срок исполнения предписания')),
      intensified_control_until: toDate(
        get('Перевод на усиленный режим контроля (надзора) сроком до (дата)')
      ),
      intensified_control_check: toDate(
        get('Внеплановое мероприятие по контролю в период усиленного режима контроля (дата проведения)')
      ),
      status: get('Статус') || null,
      notes: get('Примечание') || null,
    };
  });

  const meaningful = records.filter(
    (r) =>
      r.name || r.building_address || r.floors != null || r.vmk_date ||
      r.violations_found || r.violations_fixed || r.prescription_deadline ||
      r.intensified_control_until || r.intensified_control_check || r.status || r.notes
  );
  return upsertRecords('apartment_buildings', meaningful);
}

async function importFires(rows, headers, department) {
  const records = rows.map((r, i) => {
    const get = (name) => {
      const idx = headers.indexOf(name);
      return idx >= 0 ? r[idx] : null;
    };
    return {
      department,
      row_index: i + 1,
      fire_card_number: get('№ карточки, отметка о включении случая в госстат. отчетность (№3 из карточки)') || null,
      fire_date: toDate(get('Дата возникновения пожара (№4)')),
      fire_time: toTime(get('Время обнаружения пожара (№44)')),
      settlement: get('Населенный пункт (№1)') || null,
      address: get('Адрес (информация выводится с самого верхнего поля карточки учета пожаров)') || null,
      owner: get('Собственник (наименование юридического лица, Ф.И.О. физического лица)') || null,
      object: get('Объект пожара (№12)') || null,
      cause: get('Причина пожара (№21)') || null,
      guilty_person: get('Виновное лицо (наименование юридического лица, Ф.И.О. физического лица)') || null,
      damage_amount: toNumeric(get('Материальный ущерб в руб. ПМР (№ 30)')),
      injured: get('Получили травмы (Ф.И.О., год рождения, социальное положение)') || null,
      deceased: get('Сведения о погибших (Ф.И.О., год рождения, социальное положение)') || null,
      decision: get(
        'Принятое решение по пожару (№ уголовного дела, постановление об отказе в возбуждении уголовного дела, дата, кем принято решение, ст. УК, УПК, кем проведено дознание, проверка)'
      ) || null,
      measures: get(
        'Принятые меры по пожару (представление информации и т.п.), сведения о возмещении материального ущерба от пожаров'
      ) || null,
      notes: get('Примечание') || null,
    };
  });

  const meaningful = records.filter(
    (r) =>
      r.fire_card_number || r.fire_date || r.settlement || r.address || r.owner ||
      r.object || r.cause || r.guilty_person || r.damage_amount != null ||
      r.injured || r.deceased || r.decision || r.measures || r.notes
  );
  return upsertRecords('fires', meaningful);
}

async function importIgnitions(rows, headers, department) {
  const records = rows.map((r, i) => {
    const get = (name) => {
      const idx = headers.indexOf(name);
      return idx >= 0 ? r[idx] : null;
    };
    return {
      department,
      row_index: i + 1,
      ignition_date: toDate(get('Дата возникновения возгорания')),
      settlement: get('Населенный пункт') || null,
      address: get('Адрес (улица, № дома или район местности)') || null,
      owner: get('Собственник (наименование юридического лица, Ф.И.О. физического лица)') || null,
      object: get('Объект возгорания') || null,
      area_sqm: toNumeric(get('Площадь возгорания (в метрах квадратных)') || get('Площадь возгорания (метров квадратных)')),
      cause: get('Причина возгорания') || null,
      guilty_person: get('Виновное лицо (наименование юридического лица, Ф.И.О. физического лица)') || null,
      decision: get('Принятое решение (кем проведено дознание, проверка, какое принято решение и когда)') || null,
      notes: get('Примечание') || null,
    };
  });

  const meaningful = records.filter(
    (r) =>
      r.ignition_date || r.settlement || r.address || r.owner || r.object ||
      r.area_sqm != null || r.cause || r.guilty_person || r.decision || r.notes
  );
  return upsertRecords('ignitions', meaningful);
}

/* ------------------------------------------------------------------ */
/* Основной процесс                                                   */
/* ------------------------------------------------------------------ */

async function importFile(filePath, department) {
  if (!existsSync(filePath)) {
    console.warn(`Пропуск (файл не найден): ${filePath}`);
    return { imported: 0, updated: 0 };
  }

  console.log(`\n[INFO] Файл: ${filePath}`);
  const workbook = XLSX.readFile(filePath);

  let totalImported = 0;
  let totalUpdated = 0;

  for (const sheetName of workbook.SheetNames) {
    const trimmed = sheetName.trim();

    if (!TARGET_SHEETS.has(trimmed)) {
      console.log(`  [SKIP] Лист "${sheetName}" не в целевом списке`);
      continue;
    }

    const worksheet = workbook.Sheets[sheetName];
    const raw = XLSX.utils.sheet_to_json(worksheet, { header: 1, defval: '' });

    if (raw.length === 0) {
      console.log(`  [SKIP] Лист "${sheetName}" пуст`);
      continue;
    }

    const rawHeaders = raw[0];
    const headers = rawHeaders.map(cleanHeader);
    const dataRows = raw.slice(1).filter(rowHasData);

    console.log(`  [IMPORT] "${sheetName}" — строк данных: ${dataRows.length}`);

    let count = 0;
    switch (trimmed) {
      case 'Юр. лица':
        count = await importJuridicalPersons(dataRows, headers, department);
        break;
      case 'Многоэтажки':
        count = await importApartmentBuildings(dataRows, headers, department);
        break;
      case 'Пожары':
        count = await importFires(dataRows, headers, department);
        break;
      case 'Возгорания':
        count = await importIgnitions(dataRows, headers, department);
        break;
    }

    totalImported += count;
    console.log(`  [OK] ${count} строк обработано`);
  }

  console.log(`[INFO] Всего обработано в файле: ${totalImported} строк`);
  return { imported: totalImported, updated: totalUpdated };
}

async function main() {
  console.log('[START] Импорт выгрузок ГПН в Supabase');
  console.log(`[INFO] ДИР: ${DATA_DIR}`);

  let totalFiles = 0;
  let totalRows = 0;
  for (const f of FILES) {
    const path = join(DATA_DIR, f.file);
    const res = await importFile(path, f.department);
    totalFiles += 1;
    totalRows += res.imported;
  }

  console.log(`\n[DONE] Обработано файлов: ${totalFiles}, строк: ${totalRows}`);
}

main().catch((err) => {
  console.error('[FATAL]', err);
  process.exit(1);
});
