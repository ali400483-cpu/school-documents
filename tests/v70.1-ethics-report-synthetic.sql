-- Disposable PostgreSQL fixture only. Never run against a production database.
\set ON_ERROR_STOP on
BEGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE anonymous NOLOGIN;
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

-- Simulate an existing restricted function ACL. The reviewed replacement must not broaden it.
CREATE FUNCTION public.sd_tamkeen_ethics_report_v685(p_sd_school_id uuid,p_cycle_key text DEFAULT 'first-cycle') RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$SELECT '{}'::jsonb$$;
REVOKE ALL ON FUNCTION public.sd_tamkeen_ethics_report_v685(uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.sd_tamkeen_ethics_report_v685(uuid,text) TO authenticated;
\ir ../database/v70.1-ethics-report-details.review.sql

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

DO $$BEGIN
 IF has_function_privilege('anonymous','public.sd_tamkeen_ethics_report_v685(uuid,text)','EXECUTE') THEN RAISE EXCEPTION 'Unexpected anonymous EXECUTE'; END IF;
 IF NOT has_function_privilege('authenticated','public.sd_tamkeen_ethics_report_v685(uuid,text)','EXECUTE') THEN RAISE EXCEPTION 'Authenticated ACL lost'; END IF;
END$$;
SET LOCAL ROLE authenticated;
DO $$DECLARE a jsonb; s constant uuid:='00000000-0000-0000-0000-000000000001';BEGIN
 PERFORM set_config('fixture.uid','00000000-0000-0000-0000-000000000201',true);
 a:=public.sd_tamkeen_ethics_report_v685(s);
 IF (a->>'total_teachers')::int IS DISTINCT FROM 3 OR (a->>'completed')::int IS DISTINCT FROM 1 OR (a->>'in_progress')::int IS DISTINCT FROM 1 OR (a->>'remaining')::int IS DISTINCT FROM 2 OR (a->>'not_started')::int IS DISTINCT FROM 1 OR (a->>'completion_rate')::numeric IS DISTINCT FROM 33.33 THEN RAISE EXCEPTION 'Original metrics changed: %',a; END IF;
 IF a->'admin_followup' IS DISTINCT FROM '{"submitted":1,"draft":1,"not_started":1}'::jsonb THEN RAISE EXCEPTION 'Admin counts incorrect: %',a; END IF;
 IF NOT (a ? 'generated_at') OR a->>'scope' IS DISTINCT FROM 'admin' THEN RAISE EXCEPTION 'Original fields missing'; END IF;
 -- Administrator without school membership cannot read another school.
 BEGIN PERFORM public.sd_tamkeen_ethics_report_v685('00000000-0000-0000-0000-000000000002'); RAISE EXCEPTION 'Wrong school allowed'; EXCEPTION WHEN OTHERS THEN IF SQLERRM <> 'Access denied' THEN RAISE; END IF; END;
 -- Teacher's self scope must remain private and have no administrator records or metrics.
 PERFORM set_config('fixture.uid','00000000-0000-0000-0000-000000000211',true);
 a:=public.sd_tamkeen_ethics_report_v685(s);
 IF (a->>'total_teachers')::int IS DISTINCT FROM 1 OR (a->>'completed')::int IS DISTINCT FROM 1 OR a ? 'admin_followup' OR a->>'scope' IS DISTINCT FROM 'teacher' THEN RAISE EXCEPTION 'Teacher access leaked or changed: %',a; END IF;
 PERFORM set_config('fixture.uid','00000000-0000-0000-0000-000000000212',true);
 a:=public.sd_tamkeen_ethics_report_v685(s);
 IF (a->>'in_progress')::int IS DISTINCT FROM 1 OR (a->>'completed')::int IS DISTINCT FROM 0 OR a ? 'admin_followup' THEN RAISE EXCEPTION 'Teacher draft scope changed'; END IF;
 PERFORM set_config('fixture.uid','00000000-0000-0000-0000-000000000299',true);
 BEGIN PERFORM public.sd_tamkeen_ethics_report_v685(s); RAISE EXCEPTION 'Unmanaged administrator allowed'; EXCEPTION WHEN OTHERS THEN IF SQLERRM <> 'Access denied' THEN RAISE; END IF; END;
 PERFORM set_config('fixture.uid','',true);
 BEGIN PERFORM public.sd_tamkeen_ethics_report_v685(s); RAISE EXCEPTION 'Anonymous user allowed'; EXCEPTION WHEN OTHERS THEN IF SQLERRM <> 'Access denied' THEN RAISE; END IF; END;
END$$;
RESET ROLE;
ROLLBACK;
