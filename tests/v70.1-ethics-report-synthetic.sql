-- Disposable PostgreSQL fixture only. Never run against a production database.
\set ON_ERROR_STOP on
BEGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE anonymous NOLOGIN;
CREATE ROLE anon NOLOGIN;
CREATE SCHEMA auth;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
 SELECT nullif(current_setting('fixture.uid',true),'')::uuid
$$;
CREATE TABLE public.fixture_access(sd_school_id uuid,user_id uuid,role text,can_manage boolean);
CREATE FUNCTION public.sd_tamkeen_role_v684(p_school uuid) RETURNS text LANGUAGE sql STABLE AS $$
 SELECT role FROM public.fixture_access WHERE sd_school_id=p_school AND user_id=auth.uid()
$$;
CREATE FUNCTION public.sd_can_manage_school(p_school uuid) RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT can_manage FROM public.fixture_access WHERE sd_school_id=p_school AND user_id=auth.uid()
$$;
CREATE TABLE public.sd_tamkeen_bridge_schools_v684(sd_school_id uuid PRIMARY KEY,tamkeen_school_id uuid,is_active boolean);
CREATE TABLE public.t360_members(user_id uuid PRIMARY KEY,is_active boolean);
CREATE TABLE public.t360_school_memberships(school_id uuid,user_id uuid,role text,is_active boolean);
CREATE TABLE public.t360_ethics_reviews_v1(school_id uuid,cycle_key text,teacher_id uuid,review_kind text,status text,acknowledged_at timestamptz,submitted_at timestamptz,PRIMARY KEY(school_id,cycle_key,teacher_id,review_kind));
CREATE TABLE public.sd_tamkeen_live_sources_v685(id uuid PRIMARY KEY,sd_school_id uuid,source_type text,source_key text,title text,description text,keywords text[],is_active boolean);
ALTER TABLE public.sd_tamkeen_live_sources_v685 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.sd_tamkeen_live_sources_v685 FROM PUBLIC,authenticated,anonymous;
CREATE FUNCTION public.ee_is_admin() RETURNS boolean LANGUAGE sql STABLE AS $$SELECT EXISTS(SELECT 1 FROM public.fixture_access WHERE user_id=auth.uid() AND role='admin' AND can_manage)$$;
CREATE FUNCTION public.sd_tamkeen_sources_v684(p_school uuid) RETURNS jsonb LANGUAGE sql STABLE AS $$SELECT '[{"source_type":"existing_fixture"}]'::jsonb$$;

-- Simulate an existing restricted function ACL. The reviewed replacement must not broaden it.
CREATE FUNCTION public.sd_tamkeen_ethics_report_v685(p_sd_school_id uuid,p_cycle_key text DEFAULT 'first-cycle') RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$SELECT '{}'::jsonb$$;
REVOKE ALL ON FUNCTION public.sd_tamkeen_ethics_report_v685(uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.sd_tamkeen_ethics_report_v685(uuid,text) TO authenticated;
CREATE FUNCTION public.sd_tamkeen_sources_v685(p_sd_school_id uuid) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$SELECT '[]'::jsonb$$;
REVOKE ALL ON FUNCTION public.sd_tamkeen_sources_v685(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.sd_tamkeen_sources_v685(uuid) TO authenticated;
\ir ../database/v70.1-ethics-report-details.review.sql
\ir ../database/v70.2-verified-source-links.review.sql

INSERT INTO public.sd_tamkeen_bridge_schools_v684 VALUES
 ('00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000101',true),
 ('00000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000102',true);
INSERT INTO public.fixture_access VALUES
 ('00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000201','admin',true),
 ('00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000299','admin',false),
 ('00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000211','teacher',false),
 ('00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000212','teacher',false),
 ('00000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000202','admin',true);
INSERT INTO public.t360_members VALUES
 ('00000000-0000-0000-0000-000000000211',true),('00000000-0000-0000-0000-000000000212',true),('00000000-0000-0000-0000-000000000213',true),('00000000-0000-0000-0000-000000000214',false),('00000000-0000-0000-0000-000000000221',true);
INSERT INTO public.t360_school_memberships VALUES
 ('00000000-0000-0000-0000-000000000101','00000000-0000-0000-0000-000000000211','teacher',true),
 ('00000000-0000-0000-0000-000000000101','00000000-0000-0000-0000-000000000212','teacher',true),
 ('00000000-0000-0000-0000-000000000101','00000000-0000-0000-0000-000000000213','teacher',true),
 ('00000000-0000-0000-0000-000000000101','00000000-0000-0000-0000-000000000214','teacher',true),
 ('00000000-0000-0000-0000-000000000102','00000000-0000-0000-0000-000000000221','teacher',true);
INSERT INTO public.t360_ethics_reviews_v1 VALUES
 ('00000000-0000-0000-0000-000000000101','first-cycle','00000000-0000-0000-0000-000000000211','self','submitted',now(),now()),
 ('00000000-0000-0000-0000-000000000101','first-cycle','00000000-0000-0000-0000-000000000212','self','draft',null,null),
 ('00000000-0000-0000-0000-000000000101','first-cycle','00000000-0000-0000-0000-000000000211','admin','submitted',null,now()),
 ('00000000-0000-0000-0000-000000000101','first-cycle','00000000-0000-0000-0000-000000000212','admin','draft',null,null),
 ('00000000-0000-0000-0000-000000000101','second-cycle','00000000-0000-0000-0000-000000000213','self','submitted',now(),now()),
 ('00000000-0000-0000-0000-000000000102','first-cycle','00000000-0000-0000-0000-000000000221','self','submitted',now(),now()),
 ('00000000-0000-0000-0000-000000000102','first-cycle','00000000-0000-0000-0000-000000000221','admin','submitted',null,now());

-- Supply strictly synthetic full records for the V70.5 anonymous proof.
ALTER TABLE public.t360_ethics_reviews_v1 ADD COLUMN read_domains jsonb DEFAULT '[]', ADD COLUMN scores jsonb DEFAULT '{}', ADD COLUMN notes jsonb DEFAULT '{}', ADD COLUMN revision integer DEFAULT 1, ADD COLUMN submitted_by uuid;
UPDATE public.t360_ethics_reviews_v1 SET submitted_by=teacher_id, read_domains='[1,2,3,4,5,6,7,8]', scores=(SELECT jsonb_object_agg(i::text,'5'::text) FROM generate_series(1,64) i), notes='{"private":"DO_NOT_EXPORT"}'
WHERE school_id='00000000-0000-0000-0000-000000000101' AND cycle_key='first-cycle' AND review_kind='self' AND status='submitted';
\ir ../database/v70.5-ethics-practice-sample.review.sql

-- These URLs are synthetic fixture configuration only, never production activation.
INSERT INTO public.sd_tamkeen_live_sources_v685(id,sd_school_id,source_type,source_key,title,description,keywords,is_active,official_report_url,official_report_url_verified_at) VALUES
 ('00000000-0000-0000-0000-000000000301','00000000-0000-0000-0000-000000000001','ethics_report','first-cycle','Fixture A','',ARRAY[]::text[],true,'https://ibn-roshd.tamkeen-schools.com/?school=ibn-roshd-jazan&open=ethics',now()),
 ('00000000-0000-0000-0000-000000000302','00000000-0000-0000-0000-000000000001','ethics_report','second-cycle','Unverified','',ARRAY[]::text[],true,null,null),
 ('00000000-0000-0000-0000-000000000303','00000000-0000-0000-0000-000000000002','ethics_report','first-cycle','Fixture B','',ARRAY[]::text[],true,'https://qodrat-national.tamkeen-schools.com/?school=qodrat-national&open=ethics',now());

DO $$BEGIN
 BEGIN UPDATE public.sd_tamkeen_live_sources_v685 SET official_report_url='https://ibn-roshd.tamkeen-schools.com/?school=ibn-roshd-jazan&open=ethics&token=fixture' WHERE id='00000000-0000-0000-0000-000000000301'; RAISE EXCEPTION 'Unexpected credential-bearing URL allowed'; EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN UPDATE public.sd_tamkeen_live_sources_v685 SET official_report_url_verified_at=NULL WHERE id='00000000-0000-0000-0000-000000000301'; RAISE EXCEPTION 'Unverified URL allowed'; EXCEPTION WHEN check_violation THEN NULL; END;
END$$;

DO $$BEGIN
 IF has_function_privilege('anonymous','public.sd_tamkeen_ethics_report_v685(uuid,text)','EXECUTE') THEN RAISE EXCEPTION 'Unexpected anonymous EXECUTE'; END IF;
 IF NOT has_function_privilege('authenticated','public.sd_tamkeen_ethics_report_v685(uuid,text)','EXECUTE') THEN RAISE EXCEPTION 'Authenticated ACL lost'; END IF;
 IF has_function_privilege('anonymous','public.sd_tamkeen_sources_v685(uuid)','EXECUTE') OR has_table_privilege('authenticated','public.sd_tamkeen_live_sources_v685','UPDATE') THEN RAISE EXCEPTION 'Source configuration privilege broadened'; END IF;
END$$;
SET LOCAL ROLE authenticated;
DO $$DECLARE a jsonb; sources jsonb; row_a jsonb; unverified jsonb; s constant uuid:='00000000-0000-0000-0000-000000000001';BEGIN
 PERFORM set_config('fixture.uid','00000000-0000-0000-0000-000000000201',true);
 a:=public.sd_tamkeen_ethics_report_v685(s);
 IF (a->>'total_teachers')::int IS DISTINCT FROM 3 OR (a->>'completed')::int IS DISTINCT FROM 1 OR (a->>'in_progress')::int IS DISTINCT FROM 1 OR (a->>'remaining')::int IS DISTINCT FROM 2 OR (a->>'not_started')::int IS DISTINCT FROM 1 OR (a->>'completion_rate')::numeric IS DISTINCT FROM 33.33 THEN RAISE EXCEPTION 'Original metrics changed: %',a; END IF;
 IF a->'admin_followup' IS DISTINCT FROM '{"submitted":1,"draft":1,"not_started":1}'::jsonb THEN RAISE EXCEPTION 'Admin counts incorrect: %',a; END IF;
 IF NOT (a ? 'generated_at') OR a->>'scope' IS DISTINCT FROM 'admin' THEN RAISE EXCEPTION 'Original fields missing'; END IF;
 IF a->'official_charter_reference'->>'url' IS DISTINCT FROM 'https://www.moe.gov.sa/media/uploads/d3/d36cf3cc192042786adf084658028366a5e663150a4b9adf9ac45bebd8de5308.pdf' THEN RAISE EXCEPTION 'Official reference missing'; END IF;
 IF a->'practice_sample' IS DISTINCT FROM '{"schema_version":1,"kind":"redacted_completed_acknowledgement","cycle":"first-cycle","read_domains":8,"answered_items":64,"acknowledgement_recorded":true,"submission_recorded":true}'::jsonb THEN RAISE EXCEPTION 'Missing or unexpected anonymous practice sample'; END IF;
 IF a::text LIKE '%DO_NOT_EXPORT%' OR a->'practice_sample' ? 'teacher_id' OR a->'practice_sample' ? 'scores' THEN RAISE EXCEPTION 'Private record details leaked'; END IF;
 IF public.sd_tamkeen_ethics_report_v685(s,'second-cycle') ? 'practice_sample' THEN RAISE EXCEPTION 'Incomplete fixture example leaked'; END IF;
 sources:=public.sd_tamkeen_sources_v685(s);
 IF jsonb_array_length(sources) IS DISTINCT FROM 3 OR sources->0->>'source_type' IS DISTINCT FROM 'existing_fixture' THEN RAISE EXCEPTION 'Existing or school-specific sources changed'; END IF;
 SELECT value INTO row_a FROM jsonb_array_elements(sources) WHERE value->>'source_id'='00000000-0000-0000-0000-000000000301';
 SELECT value INTO unverified FROM jsonb_array_elements(sources) WHERE value->>'source_id'='00000000-0000-0000-0000-000000000302';
 IF row_a->>'report_url' IS DISTINCT FROM 'https://ibn-roshd.tamkeen-schools.com/?school=ibn-roshd-jazan&open=ethics' OR row_a->>'report_link_verified_at' IS NULL OR unverified->>'report_url' IS NOT NULL THEN RAISE EXCEPTION 'Verified/unverified links incorrect'; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(sources) WHERE value->>'source_id'='00000000-0000-0000-0000-000000000303') THEN RAISE EXCEPTION 'Other school source leaked'; END IF;
 IF row_a->'report'->'practice_sample' IS DISTINCT FROM a->'practice_sample' THEN RAISE EXCEPTION 'Source payload lost practice sample'; END IF;
 -- Administrator without school membership cannot read another school.
 BEGIN PERFORM public.sd_tamkeen_ethics_report_v685('00000000-0000-0000-0000-000000000002'); RAISE EXCEPTION 'Wrong school allowed'; EXCEPTION WHEN OTHERS THEN IF SQLERRM <> 'Access denied' THEN RAISE; END IF; END;
 BEGIN PERFORM public.sd_tamkeen_sources_v685('00000000-0000-0000-0000-000000000002'); RAISE EXCEPTION 'Wrong school source allowed'; EXCEPTION WHEN OTHERS THEN IF SQLERRM <> 'Access denied' THEN RAISE; END IF; END;
 -- Teacher's self scope must remain private and have no administrator records or metrics.
 PERFORM set_config('fixture.uid','00000000-0000-0000-0000-000000000211',true);
 a:=public.sd_tamkeen_ethics_report_v685(s);
 IF (a->>'total_teachers')::int IS DISTINCT FROM 1 OR (a->>'completed')::int IS DISTINCT FROM 1 OR a ? 'admin_followup' OR a ? 'practice_sample' OR a->>'scope' IS DISTINCT FROM 'teacher' THEN RAISE EXCEPTION 'Teacher access leaked or changed: %',a; END IF;
 PERFORM set_config('fixture.uid','00000000-0000-0000-0000-000000000212',true);
 a:=public.sd_tamkeen_ethics_report_v685(s);
 IF (a->>'in_progress')::int IS DISTINCT FROM 1 OR (a->>'completed')::int IS DISTINCT FROM 0 OR a ? 'admin_followup' OR a ? 'practice_sample' THEN RAISE EXCEPTION 'Teacher draft scope changed'; END IF;
 PERFORM set_config('fixture.uid','00000000-0000-0000-0000-000000000299',true);
 BEGIN PERFORM public.sd_tamkeen_ethics_report_v685(s); RAISE EXCEPTION 'Unmanaged administrator allowed'; EXCEPTION WHEN OTHERS THEN IF SQLERRM <> 'Access denied' THEN RAISE; END IF; END;
 PERFORM set_config('fixture.uid','',true);
 BEGIN PERFORM public.sd_tamkeen_ethics_report_v685(s); RAISE EXCEPTION 'Anonymous user allowed'; EXCEPTION WHEN OTHERS THEN IF SQLERRM <> 'Access denied' THEN RAISE; END IF; END;
END$$;
RESET ROLE;
-- V70.7 source teacher pilot and aggregate isolation.
CREATE FUNCTION public.t360_ethics_school_v1() RETURNS uuid LANGUAGE sql STABLE AS $$SELECT '00000000-0000-0000-0000-000000000101'::uuid$$;
CREATE FUNCTION public.t360_ethics_role_v1(sid uuid,uid uuid) RETURNS text LANGUAGE sql STABLE AS $$SELECT m.role FROM public.t360_school_memberships m JOIN public.t360_members t ON t.user_id=m.user_id WHERE m.school_id=sid AND m.user_id=uid AND m.is_active AND t.is_active$$;
\ir ../database/v70.7-teacher-practice-forward.review.sql
DO $$BEGIN
 IF has_table_privilege('authenticated','public.sd_tamkeen_teacher_practice_v707','SELECT') OR has_table_privilege('authenticated','public.sd_tamkeen_teacher_practice_v707','INSERT') OR has_function_privilege('anon','public.t360_ethics_evidence_forward_v707(uuid,text)','EXECUTE') THEN RAISE EXCEPTION 'Forward privileges too broad'; END IF;
END$$;
SET LOCAL ROLE authenticated;
DO $$DECLARE sid constant uuid:='00000000-0000-0000-0000-000000000101'; doc constant uuid:='00000000-0000-0000-0000-000000000001'; a jsonb;BEGIN
 PERFORM set_config('fixture.uid','00000000-0000-0000-0000-000000000211',true);
 a:=public.t360_ethics_evidence_state_v707(sid,'first-cycle');
 IF a IS DISTINCT FROM '{"available":true,"eligible":true,"sent":false}'::jsonb THEN RAISE EXCEPTION 'Completed teacher ineligible: %',a; END IF;
 IF public.t360_ethics_evidence_forward_v707(sid,'first-cycle')->>'sent' IS DISTINCT FROM 'true' OR public.t360_ethics_evidence_forward_v707(sid,'first-cycle')->>'sent' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'Forward failed'; END IF;
 IF public.t360_ethics_evidence_state_v707(sid,'first-cycle')->>'sent' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'Forward not persisted'; END IF;
 IF public.sd_tamkeen_ethics_report_v685(doc) ? 'teacher_forwarded_count' THEN RAISE EXCEPTION 'Teacher aggregate leaked'; END IF;
 BEGIN PERFORM public.t360_ethics_evidence_forward_v707('00000000-0000-0000-0000-000000000102','first-cycle'); RAISE EXCEPTION 'Wrong school allowed'; EXCEPTION WHEN OTHERS THEN IF SQLERRM <> 'Access denied' THEN RAISE; END IF; END;
 BEGIN PERFORM public.t360_ethics_evidence_forward_v707(sid,'second-cycle'); RAISE EXCEPTION 'Wrong cycle allowed'; EXCEPTION WHEN OTHERS THEN IF SQLERRM <> 'Access denied' THEN RAISE; END IF; END;
 PERFORM set_config('fixture.uid','00000000-0000-0000-0000-000000000212',true);
 BEGIN PERFORM public.t360_ethics_evidence_forward_v707(sid,'first-cycle'); RAISE EXCEPTION 'Draft allowed'; EXCEPTION WHEN OTHERS THEN IF SQLERRM <> 'Access denied' THEN RAISE; END IF; END;
 PERFORM set_config('fixture.uid','00000000-0000-0000-0000-000000000201',true);
 a:=public.sd_tamkeen_ethics_report_v685(doc);
 IF a->>'teacher_forwarded_count' IS DISTINCT FROM '1' OR a->'practice_sample'->>'origin' IS DISTINCT FROM 'teacher_account' OR a->>'completed' IS DISTINCT FROM '1' OR a::text LIKE '%DO_NOT_EXPORT%' THEN RAISE EXCEPTION 'Wrong aggregate or privacy: %',a; END IF;
 BEGIN PERFORM public.t360_ethics_evidence_forward_v707(sid,'first-cycle'); RAISE EXCEPTION 'Admin impersonation allowed'; EXCEPTION WHEN OTHERS THEN IF SQLERRM <> 'Access denied' THEN RAISE; END IF; END;
END$$;
RESET ROLE;
DO $$BEGIN IF (SELECT count(*) FROM public.sd_tamkeen_teacher_practice_v707)<>1 THEN RAISE EXCEPTION 'Duplicate forwarding'; END IF; END$$;

-- The baseline guard must reject modified definitions before any attempted overwrite.
DO $$ BEGIN
 IF md5(replace((SELECT prosrc FROM pg_proc WHERE oid='public.sd_tamkeen_ethics_report_v685(uuid,text)'::regprocedure),chr(13),''))='25296de6032b1c8f79ea1f9fa86a808a' THEN RAISE EXCEPTION 'Fixture must contain the revised definition before rollback'; END IF;
END$$;
\ir ../database/v70.2-rollback.review.sql
\ir ../database/v70.2-preflight.review.sql
-- Rollback must restore old behavior while retaining all link configuration for later re-review.
DO $$BEGIN
 IF (SELECT official_report_url FROM public.sd_tamkeen_live_sources_v685 WHERE id='00000000-0000-0000-0000-000000000301') IS DISTINCT FROM 'https://ibn-roshd.tamkeen-schools.com/?school=ibn-roshd-jazan&open=ethics' THEN RAISE EXCEPTION 'Rollback lost configured source URL'; END IF;
 IF has_function_privilege('anon','public.sd_tamkeen_sources_v685(uuid)','EXECUTE') OR has_table_privilege('authenticated','public.sd_tamkeen_live_sources_v685','UPDATE') THEN RAISE EXCEPTION 'Rollback widened permissions'; END IF;
END$$;
SET LOCAL ROLE authenticated;
DO $$DECLARE a jsonb; old_sources jsonb; s constant uuid:='00000000-0000-0000-0000-000000000001';BEGIN
 PERFORM set_config('fixture.uid','00000000-0000-0000-0000-000000000201',true);
 a:=public.sd_tamkeen_ethics_report_v685(s);
 IF (a->>'total_teachers')::int IS DISTINCT FROM 3 OR (a->>'completed')::int IS DISTINCT FROM 1 OR a ? 'admin_followup' OR a ? 'practice_sample' THEN RAISE EXCEPTION 'Rollback did not restore baseline report'; END IF;
 old_sources:=public.sd_tamkeen_sources_v685(s);
 IF jsonb_array_length(old_sources) IS DISTINCT FROM 3 OR EXISTS(SELECT 1 FROM jsonb_array_elements(old_sources) WHERE value ? 'report_url') THEN RAISE EXCEPTION 'Rollback did not restore baseline source behavior'; END IF;
END$$;
RESET ROLE;
ROLLBACK;
