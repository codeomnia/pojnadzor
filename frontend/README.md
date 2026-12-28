# Фронтенд «ПожНадзор» — React + Vite + TypeScript + Tailwind CSS

## Технологии

- React 18 + TypeScript
- Vite (сборка и dev-сервер)
- Tailwind CSS (стилизация, адаптивность)
- @supabase/supabase-js (клиент Supabase)
- React Router DOM (маршрутизация)
- lucide-react (иконки)

## Структура

```
frontend/
├── _redirects          # SPA fallback для Cloudflare Pages
├── _headers            # Заголовки безопасности
├── index.html
├── package.json
├── vite.config.ts
├── tailwind.config.js
├── postcss.config.js
├── tsconfig.json
├── .env.example
├── .env                # VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY
├── src/
│   ├── main.tsx
│   ├── App.tsx         # Роутинг + AuthProvider
│   ├── index.css       # Tailwind + кастомные компоненты
│   ├── lib/
│   │   └── supabase.ts # Supabase клиент + типы БД
│   ├── hooks/
│   │   └── useAuth.ts  # Авторизация, профили, роли
│   ├── components/
│   │   ├── layout.tsx  # Sidebar (адаптивный), Navbar, StatCard, Badge, фильтр
│   │   ├── DataTable.tsx
│   │   └── ui/
│   │       ├── button.tsx
│   │       └── table.tsx
│   ├── pages/
│   │   ├── Login.tsx
│   │   ├── Dashboard.tsx
│   │   ├── JuridicalPersons.tsx
│   │   ├── InspectionCard.tsx      # Карточка проверки со сроками Закона ПМР
│   │   ├── ApartmentBuildings.tsx
│   │   ├── Fires.tsx
│   │   ├── Ignitions.tsx
│   │   └── Inspections.tsx         # Контроль сроков актов
│   └── types/
│       └── index.ts
```

## Адаптивность

- **Десктоп (≥768px):** фиксированный sidebar слева, основное содержимое справа.
- **Мобильный (<768px):** sidebar — выезжающий drawer (гамбургер-меню), overlay при открытии, таблицы с горизонтальной прокруткой, карточки статистики в одну колонку.

## Запуск

```bash
cd frontend
npm install
cp .env.example .env
# отредактировать .env (VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY)
npm run dev      # http://localhost:5173
npm run build    # сборка в dist/
npm run preview  # предпросмотр сборки
```

## Развёртывание на Cloudflare Pages

1. Подключить репозиторий GitHub к Cloudflare Pages.
2. Настройки сборки:
   - Build command: `npm run build`
   - Build output directory: `dist`
   - Root directory: `frontend`
3. Добавить переменные окружения:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
4. `_redirects` гарантирует работу React Router (SPA fallback).
5. `_headers` задаёт заголовки безопасности.

## Безопасность

- Фронтенд использует только `VITE_SUPABASE_ANON_KEY` (anon key).
- `SUPABASE_SERVICE_ROLE_KEY` хранится только на сервере (скрипт импорта).
- RLS на уровне БД ограничивает доступ инспекторов своим подразделением/зоной.

## Соответствие Закону ПМР (ред. от 11.07.2026)

| Требование | Статья | Реализация |
|---|---|---|
| Плановые проверки не чаще 1 раза в 3 года | ст. 8 | Поля дат в карточке юр. лица |
| Плановая проверка до 1 месяца | ст. 7 | Поле `plan_event_date` + контроль |
| Внеплановая проверка до 15 раб. дней | ст. 7 | Выбор типа проверки + расчёт |
| Уведомление Прокуратуры о внеплановой — в день приказа | ст. 7-1 | Флаг уведомления в карточке |
| Акт плановой: 10 раб. дней | ст. 10 | Авторасчёт `addWorkingDays(date, 10)` |
| Акт внеплановой: 3 раб. дня | ст. 10 | Авторасчёт `addWorkingDays(date, 3)` |
| Вручение под расписку — 3 раб. дня | ст. 10 | Поля статуса вручения |
| По почте — 5 раб. дней | ст. 10 | Поля статуса отправки |
| Усиленный режим до 3 мес. / 6 мес. | ст. 8 | Поля `intensified_control_until` |
