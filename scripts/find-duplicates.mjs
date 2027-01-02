#!/usr/bin/env node
/**
 * Поиск (и опционально удаление) полных дублей в реестрах «ПожНадзор».
 *
 * По умолчанию работает в режиме dry-run: только показывает найденные группы
 * дублей и ничего не удаляет. Для удаления лишних копий (оставляем первую по
 * порядку row_index) запустите с флагом --delete.
 *
 *   node scripts/find-duplicates.mjs                 # отчёт по всем реестрам
 *   node scripts/find-duplicates.mjs --table=juridical_persons
 *   node scripts/find-duplicates.mjs --delete        # удалить дубли (юр. лица)
 *
 * Удаление по умолчанию разрешено только для juridical_persons (там ключ
 * однозначно определяет запись). Для остальных реестров, где повтор строки
 * может означать отдельную проверку одного объекта, нужно явно добавить
 * --allow-other-tables вместе с --table=<имя>.
 *
 * Использует SUPABASE_SERVICE_ROLE_KEY из локального .env (только локально,
 * никогда не попадает во фронтенд).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function loadDotEnv(file) {
  if (!fs.existsSync(file)) return;
  const text = fs.readFileSync(file, 'utf8');
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z0-9_]+)\s*=\s*(.*)\s*$/);
    if (!m) continue;
    let v = m[2].trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
      v = v.slice(1, -1);
    }
    if (!process.env[m[1]]) process.env[m[1]] = v;
  }
}

loadDotEnv(path.join(root, '.env'));

const BASE = (process.env.SUPABASE_URL || '').replace(/\/+$/, '');
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!BASE || !KEY) {
  console.error('Не заданы SUPABASE_URL и/или SUPABASE_SERVICE_ROLE_KEY (см. .env).');
  process.exit(1);
}

const args = process.argv.slice(2);
const DELETE = args.includes('--delete');
const ALLOW_OTHERS = args.includes('--allow-other-tables');
const onlyArg = args.find((a) => a.startsWith('--table='));
const ONLY = onlyArg ? onlyArg.slice('--table='.length) : 'all';

const norm = (v) =>
  String(v ?? '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');

const HEADERS = {
  apikey: KEY,
  Authorization: `Bearer ${KEY}`,
};

async function fetchAll(table, select) {
  const PAGE = 1000;
  const out = [];
  for (let from = 0; ; from += PAGE) {
    const res = await fetch(
      `${BASE}/rest/v1/${table}?select=${encodeURIComponent(select)}&order=id.asc`,
      {
        headers: {
          ...HEADERS,
          Range: `${from}-${from + PAGE - 1}`,
          'Range-Unit': 'items',
        },
      }
    );
    if (!res.ok) {
      throw new Error(`${table}: HTTP ${res.status} ${await res.text()}`);
    }
    const rows = await res.json();
    out.push(...rows);
    if (rows.length < PAGE) break;
  }
  return out;
}

async function deleteByIds(table, ids) {
  const list = `(${ids.map((id) => `"${id}"`).join(',')})`;
  const res = await fetch(`${BASE}/rest/v1/${table}?id=in.${encodeURIComponent(list)}`, {
    method: 'DELETE',
    headers: { ...HEADERS, Prefer: 'return=minimal' },
  });
  if (!res.ok) {
    throw new Error(`DELETE ${table}: HTTP ${res.status} ${await res.text()}`);
  }
}

const TABLES = [
  {
    name: 'juridical_persons',
    select: 'id,row_index,department,control_case_number,control_case_raw,name,object_name,factual_address,status_raw,created_at',
    keyColumns: ['department', 'case', 'name', 'object_name', 'factual_address'],
    key: (r) =>
      [
        norm(r.department),
        norm(r.control_case_number || r.control_case_raw),
        norm(r.name),
        norm(r.object_name),
        norm(r.factual_address),
      ].join('|'),
    describe: (r) => `${r.department || '—'} · дело ${r.control_case_number || r.control_case_raw || '—'} · ${r.name || '—'}`,
  },
  {
    name: 'multistory_buildings',
    select: 'id,row_index,department,management_org_info,building_address,status_raw,created_at',
    keyColumns: ['department', 'management_org_info', 'building_address'],
    key: (r) => [norm(r.department), norm(r.management_org_info), norm(r.building_address)].join('|'),
    describe: (r) => `${r.department || '—'} · ${r.building_address || '—'} (${r.management_org_info || '—'})`,
  },
  {
    name: 'fires',
    select: 'id,row_index,department,fire_card_number,fire_date,address,settlement,owner,object,created_at',
    keyColumns: ['department', 'fire_card_number', 'fire_date', 'address', 'object'],
    key: (r) =>
      [norm(r.department), norm(r.fire_card_number), norm(r.fire_date), norm(r.address), norm(r.object)].join('|'),
    describe: (r) => `${r.department || '—'} · ${r.fire_date || '—'} · ${r.address || '—'}`,
  },
  {
    name: 'ignitions',
    select: 'id,row_index,department,ignition_date,address,settlement,owner,object,area_sqm,created_at',
    keyColumns: ['department', 'ignition_date', 'address', 'object', 'owner', 'area_sqm'],
    key: (r) =>
      [
        norm(r.department),
        norm(r.ignition_date),
        norm(r.address),
        norm(r.object),
        norm(r.owner),
        norm(r.area_sqm),
      ].join('|'),
    describe: (r) => `${r.department || '—'} · ${r.ignition_date || '—'} · ${r.address || '—'}`,
  },
];

function pickKeeper(rows) {
  // Оставляем самую раннюю запись (минимальный row_index, затем created_at, id).
  return [...rows].sort((a, b) => {
    const ra = a.row_index ?? Number.MAX_SAFE_INTEGER;
    const rb = b.row_index ?? Number.MAX_SAFE_INTEGER;
    if (ra !== rb) return ra - rb;
    const ca = a.created_at || '';
    const cb = b.created_at || '';
    if (ca !== cb) return ca.localeCompare(cb);
    return String(a.id).localeCompare(String(b.id));
  })[0];
}

const targets = TABLES.filter((t) => ONLY === 'all' || t.name === ONLY);
if (targets.length === 0) {
  console.error(`Неизвестная таблица: ${ONLY}`);
  process.exit(1);
}

let totalRedundant = 0;

for (const t of targets) {
  const rows = await fetchAll(t.name, t.select);
  const groups = new Map();
  for (const r of rows) {
    const k = t.key(r);
    const g = groups.get(k);
    if (g) g.push(r);
    else groups.set(k, [r]);
  }

  const dupGroups = [...groups.values()].filter((g) => g.length > 1);
  const redundant = [];
  for (const g of dupGroups) {
    const keeper = pickKeeper(g);
    for (const r of g) if (r.id !== keeper.id) redundant.push(r);
  }
  totalRedundant += redundant.length;

  console.log(`\n=== ${t.name} ===`);
  console.log(`Всего строк: ${rows.length}`);
  console.log(`Групп с дублями: ${dupGroups.length}, лишних копий: ${redundant.length}`);
  console.log(`Ключ дубля: ${t.keyColumns.join(' + ')}`);

  dupGroups.slice(0, 8).forEach((g, i) => {
    const keeper = pickKeeper(g);
    const rowIdx = g.map((r) => r.row_index ?? '—').join(', ');
    console.log(`  ${i + 1}. x${g.length} (row_index: ${rowIdx}; оставить id=${keeper.id}): ${t.describe(keeper)}`);
  });
  if (dupGroups.length > 8) console.log(`  … ещё ${dupGroups.length - 8} групп`);

  if (DELETE && redundant.length > 0) {
    const allowed = t.name === 'juridical_persons' || ALLOW_OTHERS;
    if (!allowed) {
      console.log(`  Удаление для ${t.name} не выполнялось: добавьте --allow-other-tables, если уверены.`);
    } else {
      const ids = redundant.map((r) => r.id);
      for (let i = 0; i < ids.length; i += 50) {
        await deleteByIds(t.name, ids.slice(i, i + 50));
      }
      console.log(`  Удалено лишних копий: ${ids.length}`);
    }
  }
}

console.log(`\nИтого лишних копий: ${totalRedundant}`);
if (!DELETE) {
  console.log('Режим проверки (dry-run): данные не изменялись. Для удаления запустите с --delete.');
}
