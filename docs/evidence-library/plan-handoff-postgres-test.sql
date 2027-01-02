\set ON_ERROR_STOP on
\ir plan-handoff-fixture.sql
\ir plan-handoff-fixture-draft.sql
-- This file runs after the existing reference-scope suite in the same disposable database.
CREATE FUNCTION public.fixture_plan_denied(p_school uuid,p_link uuid,p_kind text,p_source uuid,p_state text)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER AS $$
BEGIN
 BEGIN
  IF p_kind IS NULL THEN PERFORM public.sd_library_plan_evidence_v72_fixture(p_school,p_link);
  ELSE PERFORM public.sd_library_plan_candidate_v72_fixture(p_school,p_link,p_kind,p_source); END IF;
 EXCEPTION WHEN OTHERS THEN IF SQLSTATE=p_state THEN RAISE NOTICE 'PASS plan denial %',p_state; RETURN; END IF; RAISE; END;
 RAISE EXCEPTION 'unexpected permitted handoff';
END $$;
SELECT public.fixture_assert(NOT has_function_privilege('anon','public.sd_library_plan_evidence_v72_fixture(uuid,uuid)','EXECUTE'),'plan anonymous read blocked');
SELECT public.fixture_assert(NOT has_function_privilege('anon','public.sd_library_plan_attach_v72_fixture(uuid,uuid,text,uuid,text,text,boolean)','EXECUTE'),'plan anonymous attach blocked');
SELECT public.fixture_assert(NOT has_table_privilege('authenticated','sd_library_plan_fixture_private.handoffs','SELECT')
 AND NOT has_table_privilege('authenticated','sd_library_plan_fixture_private.handoffs','INSERT'),'handoff receipts are private');
SET ROLE authenticated;
SET request.jwt.claim.sub='00000000-0000-0000-0000-000000000201';
SET request.jwt.claims='{"is_anonymous":false}';
DO $$
DECLARE a uuid:='00000000-0000-0000-0000-000000000001'; b uuid:='00000000-0000-0000-0000-000000000002';
 l uuid:='00000000-0000-0000-0000-000000000411'; l2 uuid:='00000000-0000-0000-0000-000000000412';
 f uuid:='00000000-0000-0000-0000-000000000421'; t uuid:='00000000-0000-0000-0000-000000000441';
 c jsonb; result jsonb; v jsonb;
BEGIN
 v:=public.sd_library_plan_evidence_v72_fixture(a,l);
 PERFORM public.fixture_assert(jsonb_array_length(v->'evidence')=0,'a published document and approved source do not imply program attachment');
 c:=public.sd_library_plan_candidate_v72_fixture(a,l,'documents',f);
 PERFORM public.fixture_assert(c->>'requires_explicit_review'='true' AND c->>'counts_as_evidence'='false' AND NOT (c ? 'url' OR c ? 'file_path'),'private document candidate requires review; no raw path');
 BEGIN PERFORM public.sd_library_plan_attach_v72_fixture(a,l,'documents',f,c->>'source_revision',c->>'reference_fingerprint',false);
  RAISE EXCEPTION 'unreviewed attach succeeded'; EXCEPTION WHEN sqlstate '22023' THEN RAISE NOTICE 'PASS explicit confirmation required'; END;
 BEGIN PERFORM public.sd_library_plan_attach_v72_fixture(a,l,'documents',f,repeat('0',64),c->>'reference_fingerprint',true);
  RAISE EXCEPTION 'stale attach succeeded'; EXCEPTION WHEN sqlstate '22023' THEN RAISE NOTICE 'PASS stale source denied'; END;
 BEGIN PERFORM public.sd_library_plan_attach_v72_fixture(a,l,'documents',f,c->>'source_revision',repeat('0',32),true);
  RAISE EXCEPTION 'stale reference succeeded'; EXCEPTION WHEN sqlstate '22023' THEN RAISE NOTICE 'PASS stale criterion denied'; END;
 result:=public.sd_library_plan_attach_v72_fixture(a,l,'documents',f,c->>'source_revision',c->>'reference_fingerprint',true);
 PERFORM public.fixture_assert(result->>'inserted'='1' AND result->>'program_changed'='false' AND result->>'publication_changed'='false','private document attaches without modifying plan or publication');
 result:=public.sd_library_plan_attach_v72_fixture(a,l,'documents',f,c->>'source_revision',c->>'reference_fingerprint',true);
 PERFORM public.fixture_assert(result->>'inserted'='0','duplicate request is idempotent');
 PERFORM public.fixture_assert(jsonb_array_length(public.sd_library_plan_evidence_v72_fixture(a,l2)->'evidence')=0,'second program on same criterion is not auto-populated');
 c:=public.sd_library_plan_candidate_v72_fixture(a,l,'tamkeen',t);
 PERFORM public.fixture_assert(c->>'evidence_kind'='supporting' AND NOT(c ? 'approved_snapshot'),'approved Tamkeen snapshot keeps supporting label and private content');
 result:=public.sd_library_plan_attach_v72_fixture(a,l,'tamkeen',t,c->>'source_revision',c->>'reference_fingerprint',true);
 v:=public.sd_library_plan_evidence_v72_fixture(a,l);
 PERFORM public.fixture_assert(jsonb_array_length(v->'evidence')=2 AND v::text NOT LIKE '%"score"%' AND v::text NOT LIKE '%"approved_snapshot"%' AND v::text NOT LIKE '%private/synthetic.pdf%' AND v::text NOT LIKE '%reviewed_by%','both approved receipts visible with no scores, raw snapshots, path or reviewer identity');
 PERFORM public.fixture_plan_denied(a,l,'documents','00000000-0000-0000-0000-000000000423','22023');
 PERFORM public.fixture_plan_denied(a,l,'documents','00000000-0000-0000-0000-000000000424','22023');
 PERFORM public.fixture_plan_denied(a,l,'tamkeen','00000000-0000-0000-0000-000000000442','22023');
 PERFORM public.fixture_plan_denied(a,l,'tamkeen','00000000-0000-0000-0000-000000000443','22023');
 PERFORM public.fixture_plan_denied(a,'00000000-0000-0000-0000-000000000414',NULL,NULL,'22023');
 PERFORM public.fixture_plan_denied(a,'00000000-0000-0000-0000-000000000415',NULL,NULL,'22023');
 PERFORM public.fixture_plan_denied(b,'00000000-0000-0000-0000-000000000413',NULL,NULL,'42501');
END $$;
RESET ROLE;
SELECT public.fixture_assert((SELECT NOT is_published FROM public.sd_evidence WHERE id='00000000-0000-0000-0000-000000000421'),'private document remains private');
SELECT public.fixture_assert((SELECT details='{"status":"planned","score":17,"title":"Program A"}'::jsonb AND attachments='[{"name":"original attachment"}]'::jsonb FROM public.operational_plan WHERE id='00000000-0000-0000-0000-000000000401'),'program status, existing attachments, score unchanged');
UPDATE public.sd_evidence SET title='Edited private file',updated_at=clock_timestamp() WHERE id='00000000-0000-0000-0000-000000000421';
SET ROLE authenticated;
DO $$ DECLARE a uuid:='00000000-0000-0000-0000-000000000001'; l uuid:='00000000-0000-0000-0000-000000000411'; f uuid:='00000000-0000-0000-0000-000000000421'; c jsonb; v jsonb;
BEGIN
 v:=public.sd_library_plan_evidence_v72_fixture(a,l);
 PERFORM public.fixture_assert(jsonb_array_length(v->'evidence')=1 AND v::text NOT LIKE '%Edited private file%','edited document needs renewed approval');
 c:=public.sd_library_plan_candidate_v72_fixture(a,l,'documents',f);
 PERFORM public.sd_library_plan_attach_v72_fixture(a,l,'documents',f,c->>'source_revision',c->>'reference_fingerprint',true);
 v:=public.sd_library_plan_evidence_v72_fixture(a,l);
 PERFORM public.fixture_assert(jsonb_array_length(v->'evidence')=2 AND v::text LIKE '%Edited private file%','new version appears after explicit review');
END $$;
RESET ROLE;
SELECT public.fixture_assert((SELECT count(*)=3 FROM sd_library_plan_fixture_private.handoffs),'historical approval preserved without duplicate current display');
UPDATE public.sd_tamkeen_live_sources_v685 SET is_active=false WHERE id='00000000-0000-0000-0000-000000000431';
SET ROLE authenticated;
SELECT public.fixture_assert(jsonb_array_length(public.sd_library_plan_evidence_v72_fixture('00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000411')->'evidence')=1,'revoked live source hidden');
RESET ROLE;
UPDATE public.sd_plan_program_links_v67 SET status='rejected' WHERE id='00000000-0000-0000-0000-000000000411';
SET ROLE authenticated;
SELECT public.fixture_plan_denied('00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000411',NULL,NULL,'22023');
RESET ROLE;
UPDATE public.sd_plan_program_links_v67 SET status='approved' WHERE id='00000000-0000-0000-0000-000000000411';
SET ROLE authenticated;
SET request.jwt.claim.sub='00000000-0000-0000-0000-000000000202';
SELECT public.fixture_assert(jsonb_array_length(public.sd_library_plan_evidence_v72_fixture('00000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000413')->'evidence')=0,'school B sees no school A receipts');
SELECT public.fixture_plan_denied('00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000411',NULL,NULL,'42501');
SET request.jwt.claim.sub='00000000-0000-0000-0000-000000000201';
SET request.jwt.claims='{"is_anonymous":true}';
SELECT public.fixture_plan_denied('00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000411',NULL,NULL,'42501');
SET request.jwt.claims='{"is_anonymous":false}';
RESET ROLE;
UPDATE public.plan_school_users_v49 SET is_active=false WHERE user_id='00000000-0000-0000-0000-000000000201';
SET ROLE authenticated;
SELECT public.fixture_plan_denied('00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000411',NULL,NULL,'42501');
RESET ROLE;
UPDATE public.plan_school_users_v49 SET is_active=true WHERE user_id='00000000-0000-0000-0000-000000000201';
UPDATE public.sd_members SET is_active=false WHERE school_id='00000000-0000-0000-0000-000000000001' AND user_id='00000000-0000-0000-0000-000000000201';
SET ROLE authenticated;
SELECT public.fixture_plan_denied('00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000411',NULL,NULL,'42501');
RESET ROLE;
SELECT public.fixture_assert((SELECT count(*)=3 FROM sd_library_plan_fixture_private.handoffs),'history retained after access/source revocation');
\echo PLAN_HANDOFF_FIXTURE_PASS
