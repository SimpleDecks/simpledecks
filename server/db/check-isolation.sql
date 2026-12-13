-- ============================================================================
-- Verificacao Automatizada de Isolamento de Roles (PostgreSQL 18 — ADR-004)
-- Executado por scripts/verify.sh e no CI contra postgres:18 efemero.
-- ============================================================================

DO $$
DECLARE
  v_count BIGINT;
  v_table TEXT;
  v_denied BOOLEAN;
BEGIN
  -- 1. Validar privilegios de simpledeck_auth
  SET LOCAL ROLE simpledeck_auth;

  SELECT count(*) INTO v_count FROM users;
  SELECT count(*) INTO v_count FROM sessions;

  FOREACH v_table IN ARRAY ARRAY['decks', 'layouts', 'deck_revisions', 'assets'] LOOP
    v_denied := FALSE;
    BEGIN
      EXECUTE format('SELECT count(*) FROM %I', v_table) INTO v_count;
    EXCEPTION WHEN insufficient_privilege THEN
      v_denied := TRUE;
    END;
    IF NOT v_denied THEN
      RAISE EXCEPTION 'FALHA DE ISOLAMENTO: simpledeck_auth conseguiu ler a tabela %', v_table;
    END IF;
  END LOOP;

  RESET ROLE;

  -- 2. Validar privilegios de simpledeck_library
  SET LOCAL ROLE simpledeck_library;

  SELECT count(*) INTO v_count FROM decks;
  SELECT count(*) INTO v_count FROM layouts;
  SELECT count(*) INTO v_count FROM deck_revisions;
  SELECT count(*) INTO v_count FROM assets;

  FOREACH v_table IN ARRAY ARRAY['users', 'sessions'] LOOP
    v_denied := FALSE;
    BEGIN
      EXECUTE format('SELECT count(*) FROM %I', v_table) INTO v_count;
    EXCEPTION WHEN insufficient_privilege THEN
      v_denied := TRUE;
    END;
    IF NOT v_denied THEN
      RAISE EXCEPTION 'FALHA DE ISOLAMENTO: simpledeck_library conseguiu ler a tabela %', v_table;
    END IF;
  END LOOP;

  RESET ROLE;

  RAISE NOTICE 'Isolamento de roles PostgreSQL 18 validado com sucesso (simpledeck_auth <-> simpledeck_library).';
END
$$;
