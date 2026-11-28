/**
 * Migraciones versionadas. Nunca editar una migración ya publicada: añadir una nueva al final.
 * Convenciones: fechas en milisegundos UTC (INTEGER), montos en centavos (INTEGER).
 */
export const migrations: string[] = [
  // v1: esquema inicial
  `
  CREATE TABLE categories (
    id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL,
    color TEXT NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('task', 'money'))
  );

  CREATE TABLE items (
    id TEXT PRIMARY KEY NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('task', 'event')),
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    start_at INTEGER NOT NULL,
    end_at INTEGER,
    estimated_min INTEGER NOT NULL DEFAULT 0,
    priority INTEGER NOT NULL DEFAULT 1,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'done', 'failed')),
    category_id TEXT REFERENCES categories(id) ON DELETE SET NULL,
    remind_before_min INTEGER NOT NULL DEFAULT 10,
    backup_calendar INTEGER NOT NULL DEFAULT 0,
    recurrence TEXT CHECK (recurrence IN ('daily', 'weekly', 'monthly')),
    notification_id TEXT,
    completed_at INTEGER,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );
  CREATE INDEX idx_items_start ON items(start_at);
  CREATE INDEX idx_items_status ON items(status);

  CREATE TABLE time_entries (
    id TEXT PRIMARY KEY NOT NULL,
    item_id TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
    start_at INTEGER NOT NULL,
    end_at INTEGER,
    seconds INTEGER NOT NULL DEFAULT 0,
    source TEXT NOT NULL CHECK (source IN ('timer', 'manual'))
  );
  CREATE INDEX idx_time_item ON time_entries(item_id);
  CREATE INDEX idx_time_start ON time_entries(start_at);

  CREATE TABLE money_templates (
    id TEXT PRIMARY KEY NOT NULL,
    concept TEXT NOT NULL,
    amount_cents INTEGER NOT NULL,
    due_day INTEGER NOT NULL CHECK (due_day BETWEEN 1 AND 31),
    category_id TEXT REFERENCES categories(id) ON DELETE SET NULL,
    remind INTEGER NOT NULL DEFAULT 1,
    active INTEGER NOT NULL DEFAULT 1,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE money_entries (
    id TEXT PRIMARY KEY NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('income', 'fixed', 'variable')),
    concept TEXT NOT NULL,
    amount_cents INTEGER NOT NULL,
    expected_cents INTEGER,
    date INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'done')),
    category_id TEXT REFERENCES categories(id) ON DELETE SET NULL,
    item_id TEXT REFERENCES items(id) ON DELETE SET NULL,
    template_id TEXT REFERENCES money_templates(id) ON DELETE SET NULL,
    period TEXT,
    notification_id TEXT,
    created_at INTEGER NOT NULL,
    UNIQUE (template_id, period)
  );
  CREATE INDEX idx_money_date ON money_entries(date);

  CREATE TABLE sync_queue (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    item_id TEXT NOT NULL,
    op TEXT NOT NULL CHECK (op IN ('upsert', 'delete')),
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'error')),
    attempts INTEGER NOT NULL DEFAULT 0,
    last_error TEXT,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );
  CREATE INDEX idx_queue_item ON sync_queue(item_id);

  CREATE TABLE calendar_links (
    item_id TEXT PRIMARY KEY NOT NULL,
    event_id TEXT NOT NULL,
    calendar_id TEXT NOT NULL,
    code TEXT NOT NULL,
    synced_at INTEGER NOT NULL
  );

  CREATE TABLE app_usage_daily (
    date TEXT NOT NULL,
    package TEXT NOT NULL,
    app_name TEXT NOT NULL,
    seconds INTEGER NOT NULL,
    PRIMARY KEY (date, package)
  );

  CREATE TABLE app_flags (
    package TEXT PRIMARY KEY NOT NULL,
    distracting INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE settings (
    key TEXT PRIMARY KEY NOT NULL,
    value TEXT NOT NULL
  );

  INSERT INTO categories (id, name, color, kind) VALUES
    ('cat-trabajo', 'Trabajo', '#2563EB', 'task'),
    ('cat-estudio', 'Estudio', '#7C3AED', 'task'),
    ('cat-personal', 'Personal', '#059669', 'task'),
    ('cat-salud', 'Salud', '#DC2626', 'task'),
    ('cat-hogar', 'Hogar', '#D97706', 'money'),
    ('cat-comida', 'Comida', '#EA580C', 'money'),
    ('cat-transporte', 'Transporte', '#0891B2', 'money'),
    ('cat-servicios', 'Servicios', '#4F46E5', 'money'),
    ('cat-ocio', 'Ocio', '#DB2777', 'money'),
    ('cat-otros', 'Otros', '#6B7280', 'money');
  `,
];
