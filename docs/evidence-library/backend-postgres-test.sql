\set ON_ERROR_STOP on
\ir backend-fixture.sql
\ir backend-scope-fixture-draft.sql
CREATE FUNCTION public.fixture_assert(p_ok boolean,p_msg text) RETURNS void LANGUAGE plpgsql AS $$ BEGIN IF p_ok IS DISTINCT FROM true THEN RAISE EXCEPTION 'FAIL %',p_msg; END IF; RAISE NOTICE 'PASS %',p_msg; END $$;
CREATE FUNCTION public.fixture_expect_error(p_school uuid,p_element uuid,p_state text) RETURNS void LANGUAGE plpgsql SECURITY INVOKER AS $$
BEGIN
 BEGIN PERFORM public.sd_library_reference_scope_v72_fixture(p_school,p_element); EXCEPTION WHEN OTHERS THEN
  IF SQLSTATE=p_state THEN RAISE NOTICE 'PASS denial %',p_state; RETURN; END IF; RAISE;
 END;
 RAISE EXCEPTION 'unexpected allowed result';
END $$;
SELECT public.fixture_assert(NOT has_function_privilege('anon','public.sd_library_reference_scope_v72_fixture(uuid,uuid)','EXECUTE'),'anonymous role no grant');
SELECT public.fixture_assert(NOT has_table_privilege('authenticated','public.sd_elements','SELECT'),'no raw table read grant');
SET ROLE authenticated;
SET request.jwt.claim.sub='00000000-0000-0000-0000-000000000201';
SET request.jwt.claims='{"is_anonymous":false}';
DO $$ DECLARE a jsonb; BEGIN
 a:=public.sd_library_reference_scope_v72_fixture('00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000121');
 PERFORM public.fixture_assert(a->>'reference_id'='17.4' AND a->>'current_fingerprint'=md5('Synthetic criterion'||chr(31)||'Synthetic details') AND a->>'plan_scope_status'='authorized_candidate_only' AND a->>'plan_content_access_verified'='false' AND a->>'counts_as_evidence'='false' AND a->>'auto_approval'='false','A exact template, candidate only');
 a:=public.sd_library_reference_scope_v72_fixture('00000000-0000-0000-0000-000000000003','00000000-0000-0000-0000-000000000123');
 PERFORM public.fixture_assert(a->>'plan_scope_status'='not_linked','unmapped C is not granted plan access');
 a:=public.sd_library_reference_scope_v72_fixture('00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000125');
 PERFORM public.fixture_assert(a->>'has_official_details'='false','missing details explicitly blocked downstream');
END $$;
SELECT public.fixture_expect_error('00000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000122','42501');
SELECT public.fixture_expect_error('00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000122','22023');
SELECT public.fixture_expect_error('00000000-0000-0000-0000-000000000004','00000000-0000-0000-0000-000000000121','42501');
SET request.jwt.claim.sub='00000000-0000-0000-0000-000000000202';
SELECT public.fixture_assert(public.sd_library_reference_scope_v72_fixture('00000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000122')->>'plan_scope_status'='authorized_candidate_only','B separately authorized with template detail fallback');
SET request.jwt.claim.sub='00000000-0000-0000-0000-000000000203';
SELECT public.fixture_expect_error('00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000121','42501');
SET request.jwt.claim.sub='00000000-0000-0000-0000-000000000201';
SET request.jwt.claims='{"is_anonymous":true}';
SELECT public.fixture_expect_error('00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000121','42501');
SET request.jwt.claims='{"is_anonymous":false}';
SET request.jwt.claim.sub='';
SELECT public.fixture_expect_error('00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000121','42501');
RESET ROLE;
UPDATE public.sd_elements SET details='Changed school details' WHERE id='00000000-0000-0000-0000-000000000121';
SET ROLE authenticated; SET request.jwt.claim.sub='00000000-0000-0000-0000-000000000201';
SELECT public.fixture_expect_error('00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000121','22023');
RESET ROLE; UPDATE public.sd_elements SET details='Synthetic details' WHERE id='00000000-0000-0000-0000-000000000121';
INSERT INTO public.sd_elements SELECT '00000000-0000-0000-0000-000000000126',school_id,standard_id,template_id,element_number,title,details,is_active FROM public.sd_elements WHERE id='00000000-0000-0000-0000-000000000121';
SET ROLE authenticated;
SELECT public.fixture_expect_error('00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000121','22023');
RESET ROLE; DELETE FROM public.sd_elements WHERE id='00000000-0000-0000-0000-000000000126';
UPDATE public.sd_template_standards SET is_active=false; SET ROLE authenticated;
SELECT public.fixture_expect_error('00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000121','22023');
RESET ROLE; UPDATE public.sd_template_standards SET is_active=true;
INSERT INTO public.portal365_school_links VALUES ('00000000-0000-0000-0000-000000000301','00000000-0000-0000-0000-000000000003',true);
SET ROLE authenticated;
SELECT public.fixture_assert(public.sd_library_reference_scope_v72_fixture('00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000121')->>'plan_scope_status'='mapping_conflict','shared portal fails closed');
RESET ROLE; DELETE FROM public.portal365_school_links WHERE documents_school_id='00000000-0000-0000-0000-000000000003';
UPDATE public.plan_school_settings_v49 SET is_enabled=false WHERE school_id='00000000-0000-0000-0000-000000000301'; SET ROLE authenticated;
SELECT public.fixture_assert(public.sd_library_reference_scope_v72_fixture('00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000121')->>'plan_scope_status'='unavailable','disabled plan stays unavailable');
RESET ROLE; UPDATE public.plan_school_settings_v49 SET is_enabled=true WHERE school_id='00000000-0000-0000-0000-000000000301';
UPDATE public.plan_school_users_v49 SET is_active=false WHERE user_id='00000000-0000-0000-0000-000000000201'; SET ROLE authenticated;
SELECT public.fixture_assert(public.sd_library_reference_scope_v72_fixture('00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000121')->>'plan_scope_status'='plan_permission_missing','revoked plan user fails closed');
RESET ROLE; UPDATE public.sd_members SET is_active=false WHERE school_id='00000000-0000-0000-0000-000000000001' AND user_id='00000000-0000-0000-0000-000000000201'; SET ROLE authenticated;
SELECT public.fixture_expect_error('00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000121','42501');
RESET ROLE;
\echo LIBRARY_SCOPE_FIXTURE_PASS

\ir plan-handoff-postgres-test.sql
