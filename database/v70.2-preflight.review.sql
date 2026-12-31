-- READ-ONLY RELEASE GUARD: run before any approved database change.
-- Fingerprints captured from the live V68.5 function bodies prior to V70.2 rollout.
-- Normalize CRLF/LF line endings only, to preserve the same fingerprint on restoration.
-- A mismatch means STOP and re-review the actual installed code; do not overwrite it.
DO $guard$
DECLARE ethics_fingerprint text; sources_fingerprint text;
BEGIN
  SELECT md5(replace(p.prosrc,chr(13),'')) INTO ethics_fingerprint FROM pg_catalog.pg_proc p
  WHERE p.oid=pg_catalog.to_regprocedure('public.sd_tamkeen_ethics_report_v685(uuid,text)');
  SELECT md5(replace(p.prosrc,chr(13),'')) INTO sources_fingerprint FROM pg_catalog.pg_proc p
  WHERE p.oid=pg_catalog.to_regprocedure('public.sd_tamkeen_sources_v685(uuid)');
  IF ethics_fingerprint IS DISTINCT FROM '25296de6032b1c8f79ea1f9fa86a808a'
    OR sources_fingerprint IS DISTINCT FROM 'db778d9c16ac6bbf02468664ee1727d8' THEN
    RAISE EXCEPTION 'V70.2 STOP: existing source/report definition changed; review the current version.';
  END IF;
  IF NOT EXISTS(SELECT 1 FROM pg_catalog.pg_class c WHERE c.oid='public.sd_tamkeen_live_sources_v685'::regclass AND c.relrowsecurity)
    OR pg_catalog.has_table_privilege('authenticated','public.sd_tamkeen_live_sources_v685','SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
    OR NOT pg_catalog.has_function_privilege('authenticated','public.sd_tamkeen_ethics_report_v685(uuid,text)','EXECUTE')
    OR NOT pg_catalog.has_function_privilege('authenticated','public.sd_tamkeen_sources_v685(uuid)','EXECUTE') THEN
    RAISE EXCEPTION 'V70.2 STOP: expected RLS or authenticated privileges differ.';
  END IF;
  IF EXISTS(SELECT 1 FROM pg_catalog.pg_roles WHERE rolname='anon') THEN
    IF pg_catalog.has_table_privilege('anon','public.sd_tamkeen_live_sources_v685','SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
      OR pg_catalog.has_function_privilege('anon','public.sd_tamkeen_ethics_report_v685(uuid,text)','EXECUTE')
      OR pg_catalog.has_function_privilege('anon','public.sd_tamkeen_sources_v685(uuid)','EXECUTE') THEN
      RAISE EXCEPTION 'V70.2 STOP: unexpected anonymous privilege.';
    END IF;
  END IF;
  RAISE NOTICE 'V70.2 preflight: source definitions and access guards match the reviewed baseline.';
END;
$guard$;
