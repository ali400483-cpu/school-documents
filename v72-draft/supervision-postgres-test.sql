\set ON_ERROR_STOP on
-- Disposable fixture DB only. Run after V72 catalog/features synthetic checks.
BEGIN;
CREATE ROLE service_role NOLOGIN;
CREATE SCHEMA tl;
CREATE TABLE tl.platforms(id uuid PRIMARY KEY,project_ref text,is_active boolean);
CREATE TABLE tl.schools(id uuid PRIMARY KEY,is_active boolean);
CREATE TABLE tl.school_platforms(school_id uuid,platform_id uuid,external_school_id text,is_active boolean);
CREATE TABLE tl.terms(id uuid PRIMARY KEY,school_id uuid,status text,start_date date,end_date date);
CREATE TABLE tl.daily_supervision_assignments(id uuid PRIMARY KEY,term_id uuid,duty_date date,status text,completed_at timestamptz,private_note text);
CREATE TABLE tl.field_reports(duty_id uuid PRIMARY KEY,submitted_at timestamptz);
CREATE TABLE tl.field_report_items(duty_id uuid,indicator_key text,rating text,observation text);
REVOKE ALL ON SCHEMA tl FROM PUBLIC,anon,authenticated,service_role;
INSERT INTO tl.platforms VALUES ('10000000-0000-4000-8000-000000000001','fixture-source',true),('10000000-0000-4000-8000-000000000002','fixture-other',true);
INSERT INTO tl.schools VALUES ('10000000-0000-4000-8000-000000000011',true),('10000000-0000-4000-8000-000000000012',true),('10000000-0000-4000-8000-000000000013',false);
INSERT INTO tl.school_platforms VALUES
 ('10000000-0000-4000-8000-000000000011','10000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000101',true),
 ('10000000-0000-4000-8000-000000000012','10000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000102',true),
 ('10000000-0000-4000-8000-000000000013','10000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000104',true);
INSERT INTO tl.terms VALUES
 ('10000000-0000-4000-8000-000000000021','10000000-0000-4000-8000-000000000011','published','2024-01-01','2024-12-31'),
 ('10000000-0000-4000-8000-000000000022','10000000-0000-4000-8000-000000000012','archived','2024-01-01','2024-12-31'),
 ('10000000-0000-4000-8000-000000000023','10000000-0000-4000-8000-000000000011','draft','2024-01-01','2024-12-31');
INSERT INTO tl.daily_supervision_assignments VALUES
 ('10000000-0000-4000-8000-000000000031','10000000-0000-4000-8000-000000000021','2024-02-01','completed','2024-02-01 15:00+03','PRIVATE_ASSIGNMENT'),
 ('10000000-0000-4000-8000-000000000032','10000000-0000-4000-8000-000000000021','2024-02-02','completed','2024-02-02 15:00+03','PRIVATE_ASSIGNMENT'),
 ('10000000-0000-4000-8000-000000000033','10000000-0000-4000-8000-000000000021','2024-02-03','assigned',null,'PRIVATE_ASSIGNMENT'),
 ('10000000-0000-4000-8000-000000000034','10000000-0000-4000-8000-000000000021','2024-02-04','cancelled',null,'PRIVATE_ASSIGNMENT'),
 ('10000000-0000-4000-8000-000000000035','10000000-0000-4000-8000-000000000022','2024-02-01','completed','2024-02-01 15:00+03','OTHER_PRIVATE_ASSIGNMENT'),
 ('10000000-0000-4000-8000-000000000036','10000000-0000-4000-8000-000000000023','2024-02-01','completed','2024-02-01 15:00+03','DRAFT_PRIVATE'),
 ('10000000-0000-4000-8000-000000000037','10000000-0000-4000-8000-000000000021','2024-03-01','completed','2024-03-01 15:00+03','OUTSIDE_PRIVATE'),
 ('10000000-0000-4000-8000-000000000038','10000000-0000-4000-8000-000000000021','2024-02-06','completed','2024-02-05 15:00+03','PREMATURE_PRIVATE');
INSERT INTO tl.field_reports VALUES
 ('10000000-0000-4000-8000-000000000031','2024-02-01 16:00+03'),
 ('10000000-0000-4000-8000-000000000032',null),
 ('10000000-0000-4000-8000-000000000035','2024-02-01 16:00+03'),
 ('10000000-0000-4000-8000-000000000036','2024-02-01 16:00+03'),
 ('10000000-0000-4000-8000-000000000037','2024-03-01 16:00+03'),
 ('10000000-0000-4000-8000-000000000038','2024-02-06 16:00+03');
INSERT INTO tl.field_report_items VALUES
 ('10000000-0000-4000-8000-000000000031','student_safety','good','PRIVATE_OBSERVATION'),
 ('10000000-0000-4000-8000-000000000031','clean_toilets','not_observed','PRIVATE_OBSERVATION'),
 ('10000000-0000-4000-8000-000000000031','arbitrary_private_key','poor','PRIVATE_OBSERVATION'),
 ('10000000-0000-4000-8000-000000000032','school_safety','good','PRIVATE_OBSERVATION'),
 ('10000000-0000-4000-8000-000000000035','electrical_safety','poor','OTHER_PRIVATE_OBSERVATION'),
 ('10000000-0000-4000-8000-000000000036','clean_stairs','good','DRAFT_PRIVATE'),
 ('10000000-0000-4000-8000-000000000037','classroom_discipline','good','OUTSIDE_PRIVATE'),
 ('10000000-0000-4000-8000-000000000038','school_facilities','good','PREMATURE_PRIVATE');
CREATE TABLE public.portal365_schools(id uuid PRIMARY KEY,is_active boolean);
CREATE TABLE public.portal365_school_links(portal_school_id uuid,documents_school_id uuid,is_active boolean);
INSERT INTO public.portal365_schools VALUES ('00000000-0000-4000-8000-000000000101',true),('00000000-0000-4000-8000-000000000102',true);
INSERT INTO public.portal365_school_links VALUES ('00000000-0000-4000-8000-000000000101','00000000-0000-4000-8000-000000000001',true),('00000000-0000-4000-8000-000000000102','00000000-0000-4000-8000-000000000002',true);
REVOKE ALL ON public.portal365_schools,public.portal365_school_links FROM PUBLIC,anon,authenticated;
COMMIT;
\ir supervision-rpc-draft.sql
\ir supervision-scope-draft.sql
SET ROLE service_role;
DO $$ DECLARE a jsonb;b jsonb;BEGIN
 a:=public.tl_evidence_supervision_v72('10000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000101','fixture-source','2024-02-01','2024-02-29');
 b:=public.tl_evidence_supervision_v72('10000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000102','fixture-source','2024-02-01','2024-02-29');
 IF a->>'confirmed_count'<>'1' OR a->>'review_count'<>'3' OR jsonb_array_length(a->'features')<>1 OR a->'features'->0->>'feature_key'<>'supervision:student_safety'
 OR b->>'confirmed_count'<>'1' OR b->>'review_count'<>'0' OR b->'features'->0->>'feature_key'<>'supervision:electrical_safety'
 OR a::text LIKE '%PRIVATE%' OR b::text LIKE '%PRIVATE%' OR a::text LIKE '%electrical_safety%' OR b::text LIKE '%student_safety%' THEN RAISE EXCEPTION 'Scope, confirmed criteria or privacy error: % / %',a,b; END IF;
 BEGIN PERFORM public.tl_evidence_supervision_v72('10000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000101','fixture-other','2024-02-01','2024-02-29');RAISE EXCEPTION 'Expected project denial';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 BEGIN PERFORM public.tl_evidence_supervision_v72('10000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000104','fixture-source','2024-02-01','2024-02-29');RAISE EXCEPTION 'Expected inactive denial';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 BEGIN PERFORM public.tl_evidence_supervision_v72('10000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000101','fixture-source','2024-02-29','2024-02-01');RAISE EXCEPTION 'Expected period denial';EXCEPTION WHEN invalid_parameter_value THEN NULL;END;
 RAISE NOTICE 'V72_SUPERVISION_CONTENT_PRIVACY_AND_ISOLATION=PASS';
END $$;
RESET ROLE;
SET ROLE authenticated;
DO $$ BEGIN
 BEGIN PERFORM public.tl_evidence_supervision_v72('10000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000101','fixture-source','2024-02-01','2024-02-29');RAISE EXCEPTION 'Browser must not invoke LIVE service RPC';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
END $$;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000201',false);
SELECT set_config('request.jwt.claims','{}',false);
DO $$ BEGIN
 IF public.sd_tamkeen_supervision_scope_v72('00000000-0000-4000-8000-000000000001')<>'00000000-0000-4000-8000-000000000101'::uuid THEN RAISE EXCEPTION 'Wrong scope';END IF;
 BEGIN PERFORM public.sd_tamkeen_supervision_scope_v72('00000000-0000-4000-8000-000000000002');RAISE EXCEPTION 'Wrong school accepted';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
END $$;
RESET ROLE;
INSERT INTO public.portal365_school_links VALUES ('00000000-0000-4000-8000-000000000102','00000000-0000-4000-8000-000000000001',true);
SET ROLE authenticated;
DO $$ BEGIN
 BEGIN PERFORM public.sd_tamkeen_supervision_scope_v72('00000000-0000-4000-8000-000000000001');RAISE EXCEPTION 'Ambiguous school mapping accepted';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
END $$;
RESET ROLE;
SET ROLE anon;
DO $$ BEGIN
 BEGIN PERFORM public.sd_tamkeen_supervision_scope_v72('00000000-0000-4000-8000-000000000001');RAISE EXCEPTION 'Anonymous scope accepted';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
END $$;
RESET ROLE;
SELECT 'V72_SUPERVISION_SCOPE_AND_GRANTS=PASS' AS verdict;
