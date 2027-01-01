\set ON_ERROR_STOP on
\ir catalog-postgres-fixture.sql
\ir catalog-rpc-draft.sql

-- Check function attributes and grants independently of UI.
DO $$
BEGIN
 IF (SELECT prosecdef FROM pg_proc WHERE oid='public.sd_tamkeen_report_catalog_v72(uuid,date,date)'::regprocedure) THEN
   RAISE EXCEPTION 'Exposed RPC must be invoker';
 END IF;
 IF NOT (SELECT prosecdef FROM pg_proc WHERE oid='sd_evidence_v72_private.report_catalog(uuid,date,date)'::regprocedure) THEN
   RAISE EXCEPTION 'Private provider must be definer';
 END IF;
 IF has_function_privilege('anon','public.sd_tamkeen_report_catalog_v72(uuid,date,date)','EXECUTE')
 OR has_function_privilege('anon','sd_evidence_v72_private.report_catalog(uuid,date,date)','EXECUTE')
 OR has_schema_privilege('anon','sd_evidence_v72_private','USAGE') THEN
   RAISE EXCEPTION 'Anonymous privilege leak';
 END IF;
 IF NOT has_function_privilege('authenticated','public.sd_tamkeen_report_catalog_v72(uuid,date,date)','EXECUTE') THEN
   RAISE EXCEPTION 'Authenticated role cannot call wrapper';
 END IF;
 RAISE NOTICE 'V72_GRANTS=PASS';
END
$$;

SET ROLE anon;
SELECT public.fixture_expect_denied('00000000-0000-4000-8000-000000000001');
RESET ROLE;
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','',false);
SELECT set_config('request.jwt.claims','{}',false);
SELECT public.fixture_expect_denied('00000000-0000-4000-8000-000000000001');
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000201',false);
SELECT set_config('request.jwt.claims','{"is_anonymous":true}',false);
SELECT public.fixture_expect_denied('00000000-0000-4000-8000-000000000001');
SELECT set_config('request.jwt.claims','{"is_anonymous":false}',false);
DO $$
DECLARE r jsonb;
BEGIN
 r:=public.sd_tamkeen_report_catalog_v72('00000000-0000-4000-8000-000000000001','2026-12-01','2026-12-31');
 IF r->>'school_id'<>'00000000-0000-4000-8000-000000000001'
 OR r->>'from'<>'2026-12-01' OR r->>'to'<>'2026-12-31'
 OR jsonb_array_length(r->'sources')<>4 THEN
  RAISE EXCEPTION 'Invalid school/period payload: %',r;
 END IF;
 PERFORM public.fixture_counts(r,'preparation_report',1,1);
 PERFORM public.fixture_counts(r,'weekly_plan_report',1,2);
 PERFORM public.fixture_counts(r,'classroom_visit_report',1,2);
 PERFORM public.fixture_counts(r,'professional_development_report',1,1);
 -- Empty window remains empty, not a fabricated result.
 r:=public.sd_tamkeen_report_catalog_v72('00000000-0000-4000-8000-000000000001','2026-10-01','2026-10-31');
 PERFORM public.fixture_counts(r,'classroom_visit_report',0,0);
 PERFORM public.fixture_counts(r,'weekly_plan_report',0,0);
 RAISE NOTICE 'V72_A_SOURCE_COUNTS_AND_PERIOD=PASS';
END
$$;
-- A has an admin membership in B but lacks management permission.
SELECT public.fixture_expect_denied('00000000-0000-4000-8000-000000000002');
SELECT public.fixture_expect_denied('00000000-0000-4000-8000-000000000003');
SELECT public.fixture_expect_denied('00000000-0000-4000-8000-000000000004');
SELECT public.fixture_expect_denied('00000000-0000-4000-8000-000000000005');
DO $$
BEGIN
 BEGIN
  PERFORM sd_evidence_v72_private.report_catalog('00000000-0000-4000-8000-000000000002','2026-12-01','2026-12-31');
  RAISE EXCEPTION 'Direct private call bypassed school access';
 EXCEPTION WHEN insufficient_privilege THEN NULL;
 END;
 BEGIN
  PERFORM public.sd_tamkeen_report_catalog_v72('00000000-0000-4000-8000-000000000001','2025-01-01','2026-12-31');
  RAISE EXCEPTION 'Expected period rejection';
 EXCEPTION WHEN invalid_parameter_value THEN NULL;
 END;
 BEGIN
  PERFORM public.sd_tamkeen_report_catalog_v72('00000000-0000-4000-8000-000000000001','2026-12-31','2026-12-01');
  RAISE EXCEPTION 'Expected reversed period rejection';
 EXCEPTION WHEN invalid_parameter_value THEN NULL;
 END;
 BEGIN
  PERFORM public.sd_tamkeen_report_catalog_v72('00000000-0000-4000-8000-000000000001',NULL,'2026-12-01');
  RAISE EXCEPTION 'Expected null date rejection';
 EXCEPTION WHEN invalid_parameter_value THEN NULL;
 END;
 BEGIN
  PERFORM * FROM public.ee_evaluations;
  RAISE EXCEPTION 'Base table exposure';
 EXCEPTION WHEN insufficient_privilege THEN NULL;
 END;
 RAISE NOTICE 'V72_WRONG_SCHOOL_PERIOD_AND_BASE_TABLES=PASS';
END
$$;

SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000202',false);
DO $$
DECLARE r jsonb;
BEGIN
 r:=public.sd_tamkeen_report_catalog_v72('00000000-0000-4000-8000-000000000002','2026-12-01','2026-12-31');
 IF r->>'school_id'<>'00000000-0000-4000-8000-000000000002' THEN RAISE EXCEPTION 'Wrong B school'; END IF;
 PERFORM public.fixture_counts(r,'preparation_report',1,0);
 PERFORM public.fixture_counts(r,'weekly_plan_report',1,0);
 PERFORM public.fixture_counts(r,'classroom_visit_report',2,0);
 PERFORM public.fixture_counts(r,'professional_development_report',1,0);
 RAISE NOTICE 'V72_B_SOURCE_COUNTS_NO_CROSS_SCHOOL=PASS';
END
$$;
SELECT public.fixture_expect_denied('00000000-0000-4000-8000-000000000001');
-- Teacher, EE permission missing, and management permission missing.
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000203',false);
SELECT public.fixture_expect_denied('00000000-0000-4000-8000-000000000001');
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000207',false);
SELECT public.fixture_expect_denied('00000000-0000-4000-8000-000000000001');
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000208',false);
SELECT public.fixture_expect_denied('00000000-0000-4000-8000-000000000001');
RESET ROLE;
-- Mid-session revocation of school access.
DELETE FROM public.fixture_managers WHERE school_id='00000000-0000-4000-8000-000000000001'
 AND user_id='00000000-0000-4000-8000-000000000201';
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000201',false);
SELECT public.fixture_expect_denied('00000000-0000-4000-8000-000000000001');
RESET ROLE;
DO $$ BEGIN RAISE NOTICE 'V72_ROLE_DENIALS_AND_REVOCATION=PASS'; END $$;
SELECT 'V72_DISPOSABLE_POSTGRES=PASS' AS verdict;
