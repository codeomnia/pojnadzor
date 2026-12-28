-- Migration 001: Initial schema for Pojnadzor (ГПН УПО ГУпЧС МВД ПМР)
-- Закон ПМР «О порядке проведения проверок при осуществлении государственного контроля (надзора)» (ред. от 11.07.2026)
-- Только текстовые и числовые данные. Сканы и Storage не используются.

-- ============================================================
-- 1. Справочник зон инспекторов
-- Первая цифра «Номера контрольно наблюдательного дела» = номер зоны
-- ============================================================
CREATE TABLE zones (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  zone_number INTEGER UNIQUE NOT NULL CHECK (zone_number > 0),
  name TEXT,
  inspector_id UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================================
-- 2. Профили пользователей (Supabase Auth + роли ГПН)
-- ============================================================
CREATE TABLE profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT,
  department TEXT,              -- ОВПП Днестровск / СВПЧ - 1 … - 9
  role TEXT NOT NULL DEFAULT 'inspector' CHECK (role IN ('inspector', 'head', 'admin')),
  zone_id INTEGER REFERENCES zones(id),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================================
-- 3. Юр. лица и ИП
-- ============================================================
CREATE TABLE juridical_persons (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  department TEXT NOT NULL,
  row_index INTEGER NOT NULL,               -- № п/п из выгрузки

  name TEXT,                                -- Наименование, юридический адрес юр. лица (ФИО ИП)
  object_name TEXT,                         -- Наименование объекта, фактический адрес деятельности
  factual_address TEXT,

  planned_month_year TEXT,                  -- Дата планируемого мероприятия по контролю (месяц, год)

  -- Номер контрольно наблюдательного дела (разбирается на зону + номер)
  control_case_raw TEXT,                    -- как в файле (для сверки)
  control_case_zone INTEGER,                -- номер зоны инспектора (первая часть)
  control_case_number TEXT,                 -- номер дела без зоны

  plan_event_date DATE,                     -- Плановое мероприятие по контролю (дата проведения)
  prescription_deadline DATE,               -- Срок исполнения предписания (дата)

  unscheduled_prescription_check DATE,      -- Внеплановое мероприятие по контролю на предмет исполнения предписания (дата проведения)

  work_suspension_date DATE,                -- Приостановка работы организации (дата приостановки)
  intensified_control_until DATE,           -- Перевод на усиленный режим контроля сроком до (дата)
  intensified_control_check DATE,           -- Внеплановое мероприятие в период усиленного режима контроля (дата проведения)

  violations_found INTEGER,                 -- Количество выявленных нарушений
  violations_fixed INTEGER,                 -- Количество устранённых нарушений

  admin_measures TEXT,                      -- Меры административного воздействия
  notes TEXT,                               -- Примечания (ликвидация, реорганизация и т.п.)
  status TEXT,                              -- Статус

  zone_id INTEGER REFERENCES zones(id),

  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================================
-- 4. Многоэтажки
-- ============================================================
CREATE TABLE apartment_buildings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  department TEXT NOT NULL,
  row_index INTEGER NOT NULL,

  name TEXT,                                -- Наименование, юридический адрес юридического лица
  building_address TEXT,                    -- Адрес жилого дома
  floors INTEGER,                           -- Этажность

  vmk_date DATE,                            -- ВМК (дата проведения)
  violations_found TEXT,                    -- Выявленные нарушения
  violations_fixed TEXT,                    -- Устранённые нарушения

  prescription_deadline DATE,               -- Срок исполнения предписания

  intensified_control_until DATE,           -- Перевод на усиленный режим контроля (надзора) сроком до (дата)
  intensified_control_check DATE,           -- Внеплановое мероприятие по контролю в период усиленного режима контроля (дата проведения)

  status TEXT,
  notes TEXT,

  zone_id INTEGER REFERENCES zones(id),

  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================================
-- 5. Пожары
-- ============================================================
CREATE TABLE fires (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  department TEXT NOT NULL,
  row_index INTEGER NOT NULL,

  fire_card_number TEXT,                    -- № карточки, отметка о включении случая в госстат. отчетность (№3 из карточки)
  fire_date DATE,                           -- Дата возникновения пожара (№4)
  fire_time TIME,                           -- Время обнаружения пожара (№44)

  settlement TEXT,                          -- Населённый пункт (№1)
  address TEXT,                             -- Адрес (информация выводится с самого верхнего поля карточки учета пожаров)

  owner TEXT,                               -- Собственник (наименование юридического лица, Ф.И.О. физического лица)
  object TEXT,                              -- Объект пожара (№12)
  cause TEXT,                               -- Причина пожара (№21)
  guilty_person TEXT,                       -- Виновное лицо (наименование юридического лица, Ф.И.О. физического лица)

  damage_amount NUMERIC,                    -- Материальный ущерб в руб. ПМР (№ 30)

  injured TEXT,                             -- Получили травмы (Ф.И.О., год рождения, социальное положение)
  deceased TEXT,                            -- Сведения о погибших (Ф.И.О., год рождения, социальное положение)

  decision TEXT,                            -- Принятое решение по пожару (№ уголовного дела, постановление об отказе, дата, кем принято решение, ст. УК, УПК, кем проведено дознание, проверка)
  measures TEXT,                            -- Принятые меры по пожару, сведения о возмещении материального ущерба

  notes TEXT,                               -- Примечание

  zone_id INTEGER REFERENCES zones(id),

  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================================
-- 6. Возгорания
-- ============================================================
CREATE TABLE ignitions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  department TEXT NOT NULL,
  row_index INTEGER NOT NULL,

  ignition_date DATE,                       -- Дата возникновения возгорания

  settlement TEXT,                          -- Населённый пункт
  address TEXT,                             -- Адрес (улица, № дома или район местности)

  owner TEXT,                               -- Собственник (наименование юридического лица, Ф.И.О. физического лица)
  object TEXT,                              -- Объект возгорания

  area_sqm NUMERIC,                         -- Площадь возгорания (в метрах квадратных)

  cause TEXT,                               -- Причина возгорания
  guilty_person TEXT,                       -- Виновное лицо (наименование юридического лица, Ф.И.О. физического лица)

  decision TEXT,                            -- Принятое решение (кем проведено дознание, проверка, какое принято решение и когда)

  notes TEXT,                               -- Примечание

  zone_id INTEGER REFERENCES zones(id),

  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================================
-- Индексы для ускорения выборок по подразделению и зоне
-- ============================================================
CREATE INDEX idx_juridical_persons_dept ON juridical_persons(department);
CREATE INDEX idx_juridical_persons_zone ON juridical_persons(zone_id);
CREATE INDEX idx_juridical_persons_control_zone ON juridical_persons(control_case_zone);

CREATE INDEX idx_apartment_buildings_dept ON apartment_buildings(department);
CREATE INDEX idx_apartment_buildings_zone ON apartment_buildings(zone_id);

CREATE INDEX idx_fires_dept ON fires(department);
CREATE INDEX idx_fires_zone ON fires(zone_id);
CREATE INDEX idx_fires_date ON fires(fire_date);

CREATE INDEX idx_ignitions_dept ON ignitions(department);
CREATE INDEX idx_ignitions_zone ON ignitions(zone_id);
CREATE INDEX idx_ignitions_date ON ignitions(ignition_date);

-- ============================================================
-- RLS: Row Level Security
-- ============================================================
ALTER TABLE zones ENABLE ROW LEVEL SECURITY;
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE juridical_persons ENABLE ROW LEVEL SECURITY;
ALTER TABLE apartment_buildings ENABLE ROW LEVEL SECURITY;
ALTER TABLE fires ENABLE ROW LEVEL SECURITY;
ALTER TABLE ignitions ENABLE ROW LEVEL SECURITY;

-- Админы видят всё
CREATE POLICY "admin_all" ON zones FOR ALL USING (auth.jwt() ->> 'role' = 'admin');
CREATE POLICY "admin_all" ON profiles FOR ALL USING (auth.jwt() ->> 'role' = 'admin');
CREATE POLICY "admin_all" ON juridical_persons FOR ALL USING (auth.jwt() ->> 'role' = 'admin');
CREATE POLICY "admin_all" ON apartment_buildings FOR ALL USING (auth.jwt() ->> 'role' = 'admin');
CREATE POLICY "admin_all" ON fires FOR ALL USING (auth.jwt() ->> 'role' = 'admin');
CREATE POLICY "admin_all" ON ignitions FOR ALL USING (auth.jwt() ->> 'role' = 'admin');

-- Инспекторы: читают и пишут данные своего подразделения / зоны
CREATE POLICY "inspector_own_dept" ON zones FOR ALL USING (auth.uid() = inspector_id);
CREATE POLICY "inspector_own_profile" ON profiles FOR ALL USING (auth.uid() = id);

CREATE POLICY "inspector_own_dept_jp" ON juridical_persons
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM profiles p WHERE p.id = auth.uid()
      AND (p.department = juridical_persons.department OR p.zone_id = juridical_persons.zone_id)
    )
  );

CREATE POLICY "inspector_own_dept_ab" ON apartment_buildings
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM profiles p WHERE p.id = auth.uid()
      AND (p.department = apartment_buildings.department OR p.zone_id = apartment_buildings.zone_id)
    )
  );

CREATE POLICY "inspector_own_dept_fires" ON fires
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM profiles p WHERE p.id = auth.uid()
      AND (p.department = fires.department OR p.zone_id = fires.zone_id)
    )
  );

CREATE POLICY "inspector_own_dept_ignitions" ON ignitions
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM profiles p WHERE p.id = auth.uid()
      AND (p.department = ignitions.department OR p.zone_id = ignitions.zone_id)
    )
  );

-- ============================================================
-- Комментарии к таблицам
-- ============================================================
COMMENT ON TABLE zones IS 'Справочник зон инспекторов ГПН. Первая цифра номера контрольно-наблюдательного дела.';
COMMENT ON TABLE juridical_persons IS 'Юридические лица и ИП из выгрузки «Юр. лица».';
COMMENT ON TABLE apartment_buildings IS 'Многоэтажные дома из выгрузки «Многоэтажки».';
COMMENT ON TABLE fires IS 'Пожары из выгрузки «Пожары».';
COMMENT ON TABLE ignitions IS 'Возгорания из выгрузки «Возгорания».';
