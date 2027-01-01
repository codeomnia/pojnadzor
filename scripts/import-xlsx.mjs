/**
 * Устаревший импортёр import-xlsx.mjs.
 *
 * С этапа 3 импорт выгрузок выполняет scripts/import_tables.ts
 * (склейка двухстрочной шапки, status_raw/status_code, аномалии,
 *  идемпотентный upsert в legal_entities по (department_id, import_hash)).
 *
 * Файл оставлен для обратной совместимости команды `npm run import`
 * и просто запускает новый импортёр (включая поддержку `-- --dry-run`).
 * Требуется Node.js 22.18+ / 24 (нативная поддержка TypeScript).
 */
import './import_tables.ts';
