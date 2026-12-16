CREATE TABLE IF NOT EXISTS users (
  id            SERIAL PRIMARY KEY,
  nombre        VARCHAR(80)  NOT NULL,
  email         VARCHAR(160) NOT NULL UNIQUE,
  password_hash TEXT         NOT NULL,
  plan          VARCHAR(10)  NOT NULL DEFAULT 'free' CHECK (plan IN ('free', 'premium')),
  created_at    TIMESTAMPTZ  NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS password_resets (
  id         SERIAL PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  code_hash  TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  used       BOOLEAN NOT NULL DEFAULT false,
  attempts   INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_password_resets_user ON password_resets(user_id);

CREATE TABLE IF NOT EXISTS events (
  id            SERIAL PRIMARY KEY,
  owner_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  client_id     UUID,
  titulo        VARCHAR(120) NOT NULL CHECK (titulo <> ''),
  descripcion   TEXT NOT NULL DEFAULT '' CHECK (char_length(descripcion) <= 2000),
  categoria     VARCHAR(40) NOT NULL DEFAULT 'general',
  etiquetas     TEXT[] NOT NULL DEFAULT '{}',
  starts_at     TIMESTAMPTZ NOT NULL,
  ends_at       TIMESTAMPTZ NOT NULL,
  zona_horaria  VARCHAR(60) NOT NULL DEFAULT 'America/Santiago',
  lugar         VARCHAR(200),
  latitude      DOUBLE PRECISION CHECK (latitude BETWEEN -90 AND 90),
  longitude     DOUBLE PRECISION CHECK (longitude BETWEEN -180 AND 180),
  estado        VARCHAR(12) NOT NULL DEFAULT 'borrador'
                CHECK (estado IN ('borrador', 'publicado', 'en_curso', 'suspendido', 'cancelado', 'finalizado')),
  visibilidad   VARCHAR(10) NOT NULL DEFAULT 'privado' CHECK (visibilidad IN ('privado', 'publico')),
  cupo          INTEGER CHECK (cupo IS NULL OR cupo > 0),
  provider      VARCHAR(10) CHECK (provider IN ('google', 'outlook', 'ics')),
  external_id   VARCHAR(300),
  version       INTEGER NOT NULL DEFAULT 1,
  deleted_at    TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (ends_at > starts_at),
  CHECK ((provider IS NULL) = (external_id IS NULL))
);
CREATE INDEX IF NOT EXISTS idx_events_owner ON events(owner_id, starts_at);
CREATE INDEX IF NOT EXISTS idx_events_public ON events(visibilidad, estado, starts_at);
CREATE INDEX IF NOT EXISTS idx_events_updated ON events(updated_at);
CREATE UNIQUE INDEX IF NOT EXISTS uq_events_client ON events(owner_id, client_id) WHERE client_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_events_external ON events(owner_id, provider, external_id) WHERE provider IS NOT NULL AND deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS attendances (
  event_id   INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  estado     VARCHAR(12) NOT NULL CHECK (estado IN ('asistire', 'quizas', 'no_asistire')),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (event_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_attendances_user ON attendances(user_id);

CREATE TABLE IF NOT EXISTS user_preferences (
  user_id               INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  push_activado         BOOLEAN NOT NULL DEFAULT true,
  canal_recordatorios   BOOLEAN NOT NULL DEFAULT true,
  canal_cambios_estado  BOOLEAN NOT NULL DEFAULT true,
  recordatorios_min     INTEGER[] NOT NULL DEFAULT '{60}',
  silencio_desde        VARCHAR(5),
  silencio_hasta        VARCHAR(5),
  zona_horaria          VARCHAR(60) NOT NULL DEFAULT 'America/Santiago',
  alto_contraste        BOOLEAN NOT NULL DEFAULT false,
  escala_texto          VARCHAR(10) NOT NULL DEFAULT 'normal' CHECK (escala_texto IN ('normal', 'grande', 'muy_grande')),
  reducir_movimiento    BOOLEAN NOT NULL DEFAULT false,
  atajos_teclado        BOOLEAN NOT NULL DEFAULT true,
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS event_reminders (
  event_id    INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  minutos     INTEGER[] NOT NULL,
  PRIMARY KEY (event_id, user_id)
);

CREATE TABLE IF NOT EXISTS device_tokens (
  id               SERIAL PRIMARY KEY,
  user_id          INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expo_push_token  TEXT NOT NULL UNIQUE,
  device_id        VARCHAR(100) NOT NULL,
  plataforma       VARCHAR(10) NOT NULL CHECK (plataforma IN ('android', 'ios', 'web')),
  nombre           VARCHAR(100),
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_seen_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_device_tokens_user ON device_tokens(user_id);

CREATE TABLE IF NOT EXISTS notifications (
  id            SERIAL PRIMARY KEY,
  user_id       INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  event_id      INTEGER REFERENCES events(id) ON DELETE CASCADE,
  tipo          VARCHAR(20) NOT NULL CHECK (tipo IN ('recordatorio', 'cambio_estado', 'prueba')),
  titulo        VARCHAR(120) NOT NULL,
  cuerpo        VARCHAR(300) NOT NULL,
  dedupe_key    VARCHAR(160) NOT NULL,
  leida         BOOLEAN NOT NULL DEFAULT false,
  push_estado   VARCHAR(12) NOT NULL DEFAULT 'pendiente'
                CHECK (push_estado IN ('pendiente', 'enviada', 'error', 'diferida', 'omitida')),
  push_intentos INTEGER NOT NULL DEFAULT 0,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, dedupe_key)
);
CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS calendar_connections (
  id                 SERIAL PRIMARY KEY,
  user_id            INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider           VARCHAR(10) NOT NULL CHECK (provider IN ('google', 'outlook')),
  modo               VARCHAR(10) NOT NULL CHECK (modo IN ('real', 'sandbox')),
  cuenta             VARCHAR(160),
  access_token_enc   TEXT,
  refresh_token_enc  TEXT,
  expires_at         TIMESTAMPTZ,
  auto_sync          BOOLEAN NOT NULL DEFAULT false,
  last_sync_at       TIMESTAMPTZ,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, provider)
);

CREATE TABLE IF NOT EXISTS calendar_links (
  id            SERIAL PRIMARY KEY,
  event_id      INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  user_id       INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider      VARCHAR(10) NOT NULL CHECK (provider IN ('google', 'outlook')),
  external_id   VARCHAR(300) NOT NULL,
  etag          VARCHAR(200),
  sync_estado   VARCHAR(10) NOT NULL DEFAULT 'ok' CHECK (sync_estado IN ('ok', 'error', 'pendiente')),
  ultimo_error  VARCHAR(300),
  intentos      INTEGER NOT NULL DEFAULT 0,
  synced_at     TIMESTAMPTZ,
  UNIQUE (event_id, user_id, provider),
  UNIQUE (user_id, provider, external_id)
);

CREATE TABLE IF NOT EXISTS sandbox_calendar_events (
  id           SERIAL PRIMARY KEY,
  user_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider     VARCHAR(10) NOT NULL CHECK (provider IN ('google', 'outlook')),
  external_id  VARCHAR(300) NOT NULL,
  titulo       VARCHAR(200) NOT NULL,
  descripcion  TEXT NOT NULL DEFAULT '',
  lugar        VARCHAR(200),
  starts_at    TIMESTAMPTZ NOT NULL,
  ends_at      TIMESTAMPTZ NOT NULL,
  UNIQUE (user_id, provider, external_id)
);

CREATE TABLE IF NOT EXISTS geo_cache (
  clave       VARCHAR(300) PRIMARY KEY,
  respuesta   JSONB NOT NULL,
  expires_at  TIMESTAMPTZ NOT NULL
);
