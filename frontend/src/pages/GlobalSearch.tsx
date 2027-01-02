import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { supabase } from '@/lib/supabase';
import { PageHeader } from '@/components/PageHeader';
import { formatIsoDateValue } from '@/lib/format';
import {
  Search,
  Building2,
  Landmark,
  ShieldAlert,
  AlertTriangle,
  ArrowRight,
  ExternalLink,
  Loader2,
  X,
} from 'lucide-react';

interface Hit {
  id: string;
  title: string;
  subtitle: string;
  href: string;
}

interface Section {
  key: string;
  label: string;
  icon: React.ElementType;
  tone: string;
  hits: Hit[];
  registryHref: string;
  registryLabel: string;
}

/** Убираем символы, ломающие синтаксис PostgREST-фильтров. */
function sanitizeTerm(q: string): string {
  return q
    .trim()
    .replace(/[%,()*"\\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function text(v: unknown): string {
  return v === null || v === undefined ? '' : String(v).trim();
}

function joinParts(parts: (string | null | undefined)[]): string {
  return parts.map(text).filter(Boolean).join(' · ');
}

export default function GlobalSearchPage() {
  const [params, setParams] = useSearchParams();
  const qParam = params.get('q') ?? '';
  const [input, setInput] = useState(qParam);
  const [sections, setSections] = useState<Section[]>([]);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState('');
  const [failed, setFailed] = useState(false);

  // Внешнее изменение URL (переход по ссылке) — синхронизируем поле.
  useEffect(() => {
    setInput(qParam);
  }, [qParam]);

  // Ввод с задержкой переносим в URL (?q=), чтобы ссылка сохраняла поиск.
  useEffect(() => {
    const t = window.setTimeout(() => {
      if (input === qParam) return;
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (input.trim()) next.set('q', input);
          else next.delete('q');
          return next;
        },
        { replace: true }
      );
    }, 350);
    return () => window.clearTimeout(t);
  }, [input, qParam, setParams]);

  useEffect(() => {
    const term = sanitizeTerm(qParam);
    if (term.length < 2) {
      setSections([]);
      setSearched('');
      setLoading(false);
      setFailed(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setFailed(false);
    const pat = `%${term}%`;
    const encoded = encodeURIComponent(qParam.trim());

    (async () => {
      const [j, a, f, i] = await Promise.all([
        supabase
          .from('juridical_persons')
          .select('id,name,object_name,factual_address,control_case_raw,department,status_raw')
          .or(
            `name.ilike.${pat},object_name.ilike.${pat},factual_address.ilike.${pat},control_case_raw.ilike.${pat}`
          )
          .order('department', { ascending: true })
          .order('row_index', { ascending: true })
          .limit(15),
        supabase
          .from('apartment_buildings')
          .select('id,management_org_info,building_address,department,status_raw')
          .or(`management_org_info.ilike.${pat},building_address.ilike.${pat}`)
          .order('department', { ascending: true })
          .order('row_index', { ascending: true })
          .limit(15),
        supabase
          .from('fires')
          .select('id,fire_date,settlement,address,owner,object,department')
          .or(
            `address.ilike.${pat},settlement.ilike.${pat},owner.ilike.${pat},object.ilike.${pat},fire_card_number.ilike.${pat}`
          )
          .order('department', { ascending: true })
          .order('row_index', { ascending: true })
          .limit(15),
        supabase
          .from('ignitions')
          .select('id,ignition_date,settlement,address,owner,object,department')
          .or(`address.ilike.${pat},settlement.ilike.${pat},owner.ilike.${pat},object.ilike.${pat}`)
          .order('department', { ascending: true })
          .order('row_index', { ascending: true })
          .limit(15),
      ]);
      if (cancelled) return;

      if (j.error && a.error && f.error && i.error) {
        console.error('Global search failed:', j.error, a.error, f.error, i.error);
        setFailed(true);
      }

      const juridicalHits: Hit[] = ((j.data ?? []) as any[]).map((r) => ({
        id: r.id,
        title: text(r.name) || text(r.object_name) || 'Без названия',
        subtitle: joinParts([
          text(r.object_name) !== text(r.name) ? r.object_name : null,
          r.control_case_raw ? `дело № ${r.control_case_raw}` : null,
          r.department,
          r.status_raw,
        ]),
        href: `/juridical-persons/${r.id}`,
      }));

      const apartmentHits: Hit[] = ((a.data ?? []) as any[]).map((r) => ({
        id: r.id,
        title: text(r.building_address) || text(r.management_org_info) || 'Без адреса',
        subtitle: joinParts([r.management_org_info, r.department, r.status_raw]),
        href: `/apartment-buildings/${r.id}`,
      }));

      const fireHits: Hit[] = ((f.data ?? []) as any[]).map((r) => ({
        id: r.id,
        title: joinParts([
          'Пожар',
          formatIsoDateValue(r.fire_date) ?? text(r.fire_date),
          text(r.settlement),
        ]),
        subtitle: joinParts([r.address, r.object, r.owner ? `собств.: ${r.owner}` : null, r.department]),
        href: `/fires/${r.id}`,
      }));

      const ignitionHits: Hit[] = ((i.data ?? []) as any[]).map((r) => ({
        id: r.id,
        title: joinParts([
          'Возгорание',
          formatIsoDateValue(r.ignition_date) ?? text(r.ignition_date),
          text(r.settlement),
        ]),
        subtitle: joinParts([r.address, r.object, r.owner ? `собств.: ${r.owner}` : null, r.department]),
        href: `/ignitions/${r.id}`,
      }));

      setSections([
        {
          key: 'juridical',
          label: 'Юр. лица и ИП',
          icon: Building2,
          tone: 'from-blue-500 to-indigo-600',
          hits: juridicalHits,
          registryHref: `/juridical-persons?q=${encoded}`,
          registryLabel: 'Искать в реестре юрлиц',
        },
        {
          key: 'apartment',
          label: 'Многоэтажки',
          icon: Landmark,
          tone: 'from-sky-500 to-cyan-500',
          hits: apartmentHits,
          registryHref: `/apartment-buildings?q=${encoded}`,
          registryLabel: 'Искать в реестре многоэтажек',
        },
        {
          key: 'fires',
          label: 'Пожары',
          icon: ShieldAlert,
          tone: 'from-rose-500 to-red-600',
          hits: fireHits,
          registryHref: `/fires?q=${encoded}`,
          registryLabel: 'Искать в картотеке пожаров',
        },
        {
          key: 'ignitions',
          label: 'Возгорания',
          icon: AlertTriangle,
          tone: 'from-amber-500 to-orange-500',
          hits: ignitionHits,
          registryHref: `/ignitions?q=${encoded}`,
          registryLabel: 'Искать в картотеке возгораний',
        },
      ]);
      setSearched(term);
      setLoading(false);
    })();

    return () => {
      cancelled = true;
    };
  }, [qParam, setParams]);

  const totalHits = sections.reduce((sum, s) => sum + s.hits.length, 0);
  const hasQuery = sanitizeTerm(qParam).length >= 2;

  return (
    <div className="space-y-5 sm:space-y-6">
      <PageHeader
        title="Поиск по реестрам"
        subtitle="Организации, дома, пожары и возгорания — в одном запросе"
        icon={Search}
        tone="from-brand-500 to-amber-500"
      />

      <div className="card p-4 sm:p-5">
        <div className="relative">
          <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-ink-400" />
          <input
            autoFocus
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Название организации, адрес, ФИО, № дела или карточки…"
            className="input-field !py-3.5 pl-12 pr-11 text-[15px]"
            aria-label="Поисковый запрос"
          />
          {input && (
            <button
              type="button"
              onClick={() => setInput('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-ink-400 hover:bg-ink-100 hover:text-ink-700 dark:hover:bg-ink-800 dark:hover:text-ink-200"
              aria-label="Очистить"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
        <p className="mt-2 text-[11px] text-ink-400 dark:text-ink-500">
          Минимум 2 символа. Ищем одновременно в юр. лицах, многоэтажках, пожарах и
          возгораниях (до 15 совпадений в каждом реестре).
        </p>
      </div>

      {loading && (
        <div className="flex items-center gap-2 px-1 text-sm text-ink-500 dark:text-ink-400">
          <Loader2 className="h-4 w-4 animate-spin" /> Поиск…
        </div>
      )}

      {failed && !loading && (
        <div className="card border-red-200 p-4 text-sm text-red-700 dark:border-red-500/30 dark:text-red-300">
          Не удалось выполнить поиск. Проверьте подключение и попробуйте ещё раз.
        </div>
      )}

      {!loading && !hasQuery && (
        <div className="card p-8 text-center">
          <span className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-ink-100 text-ink-400 dark:bg-ink-800">
            <Search className="h-6 w-6" />
          </span>
          <p className="text-sm font-semibold text-ink-800 dark:text-ink-100">
            Начните вводить запрос
          </p>
          <p className="mt-1 text-xs text-ink-500 dark:text-ink-400">
            Например: название организации, улица, населённый пункт или номер дела
          </p>
        </div>
      )}

      {!loading && hasQuery && !failed && totalHits === 0 && (
        <div className="card p-8 text-center">
          <p className="text-sm font-semibold text-ink-800 dark:text-ink-100">
            По запросу «{searched}» ничего не найдено
          </p>
          <p className="mt-1 text-xs text-ink-500 dark:text-ink-400">
            Проверьте написание или попробуйте более короткий запрос
          </p>
        </div>
      )}

      {!loading &&
        hasQuery &&
        sections.map((s) => (
          <section key={s.key} className="card overflow-hidden">
            <div className="flex items-center justify-between gap-3 border-b border-ink-200/70 px-4 py-3 dark:border-ink-800/70">
              <div className="flex items-center gap-2.5">
                <span
                  className={`flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br ${s.tone} text-white shadow-sm`}
                >
                  <s.icon className="h-4 w-4" />
                </span>
                <h2 className="text-sm font-extrabold tracking-tight text-ink-900 dark:text-white">
                  {s.label}
                </h2>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold tabular-nums ${
                    s.hits.length > 0
                      ? 'bg-ink-100 text-ink-600 dark:bg-ink-800 dark:text-ink-200'
                      : 'bg-ink-50 text-ink-400 dark:bg-ink-800/50 dark:text-ink-500'
                  }`}
                >
                  {s.hits.length}
                </span>
              </div>
              <Link
                to={s.registryHref}
                className="inline-flex shrink-0 items-center gap-1 text-[11px] font-semibold text-brand-600 hover:underline dark:text-rose-300"
              >
                {s.registryLabel} <ExternalLink className="h-3 w-3" />
              </Link>
            </div>

            {s.hits.length === 0 ? (
              <p className="px-4 py-4 text-xs text-ink-400 dark:text-ink-500">
                Совпадений нет
              </p>
            ) : (
              <ul className="divide-y divide-ink-100 dark:divide-ink-800/70">
                {s.hits.map((h) => (
                  <li key={h.id}>
                    <Link
                      to={h.href}
                      className="group flex items-center gap-3 px-4 py-3 transition-colors hover:bg-brand-50/40 dark:hover:bg-brand-500/[0.06]"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13.5px] font-semibold text-ink-900 dark:text-white">
                          {h.title}
                        </span>
                        {h.subtitle && (
                          <span className="mt-0.5 block truncate text-[12px] text-ink-500 dark:text-ink-400">
                            {h.subtitle}
                          </span>
                        )}
                      </span>
                      <ArrowRight className="h-4 w-4 shrink-0 text-ink-300 transition-transform group-hover:translate-x-0.5 group-hover:text-brand-500" />
                    </Link>
                  </li>
                ))}
              </ul>
            )}

            {s.hits.length >= 15 && (
              <div className="border-t border-ink-100 px-4 py-2.5 dark:border-ink-800/70">
                <Link
                  to={s.registryHref}
                  className="text-[11px] font-semibold text-brand-600 hover:underline dark:text-rose-300"
                >
                  Показаны первые 15 — открыть все результаты в реестре →
                </Link>
              </div>
            )}
          </section>
        ))}
    </div>
  );
}
