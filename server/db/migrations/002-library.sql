-- ============================================================================
-- Migracao 002: Biblioteca de Decks, Layouts e Assets (PostgreSQL 18 — Spec 05)
-- ============================================================================

CREATE TABLE IF NOT EXISTS decks (
  id UUID PRIMARY KEY,
  owner_id UUID NOT NULL,
  folder_name TEXT NOT NULL DEFAULT 'default',
  slug TEXT NOT NULL,
  title TEXT NOT NULL,
  default_layout TEXT NOT NULL DEFAULT 'default.mdl',
  mdx_content TEXT NOT NULL,
  revision INTEGER NOT NULL DEFAULT 1 CHECK (revision >= 1),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (owner_id, folder_name, slug)
);

CREATE TABLE IF NOT EXISTS layouts (
  id UUID PRIMARY KEY,
  owner_id UUID NOT NULL,
  name TEXT NOT NULL,
  mdl_content TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (owner_id, name)
);

CREATE TABLE IF NOT EXISTS deck_revisions (
  id UUID PRIMARY KEY,
  deck_id UUID NOT NULL REFERENCES decks(id) ON DELETE CASCADE,
  owner_id UUID NOT NULL,
  revision INTEGER NOT NULL CHECK (revision >= 1),
  mdx_content TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (deck_id, revision)
);

CREATE TABLE IF NOT EXISTS assets (
  id UUID PRIMARY KEY,
  owner_id UUID NOT NULL,
  deck_id UUID REFERENCES decks(id) ON DELETE CASCADE,
  filename TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  size_bytes INTEGER NOT NULL CHECK (size_bytes > 0 AND size_bytes <= 5242880),
  sha256 TEXT NOT NULL,
  storage_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_decks_owner_id ON decks(owner_id);
CREATE INDEX IF NOT EXISTS idx_layouts_owner_id ON layouts(owner_id);
CREATE INDEX IF NOT EXISTS idx_deck_revisions_deck_id ON deck_revisions(deck_id);
CREATE INDEX IF NOT EXISTS idx_assets_owner_id ON assets(owner_id);

REVOKE ALL ON TABLE decks, layouts, deck_revisions, assets FROM PUBLIC, simpledeck_auth;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE decks, layouts, deck_revisions, assets TO simpledeck_library;
