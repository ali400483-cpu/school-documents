\set ON_ERROR_STOP on
-- Run after catalog-postgres-test.sql in the same disposable fixture database.
BEGIN;
INSERT INTO public.fixture_managers VALUES ('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000201');
CREATE TABLE public.t360_preparations(id uuid PRIMARY KEY,teacher_id uuid,subject_id uuid,lesson_date date,status text,
 objectives text,strategies text,teaching_aids text,procedures text,activities text,assessment text,differentiation text,performance_tasks text,family_guidance text,homework text);
ALTER TABLE public.t360_weekly_plan_items ADD COLUMN homework text,ADD COLUMN performance_tasks text,ADD COLUMN family_guidance text;
ALTER TABLE public.ee_support_plans ADD COLUMN completed_at timestamptz;
CREATE TABLE public.ee_indicators(id uuid PRIMARY KEY,title text,is_active boolean);
CREATE TABLE public.ee_ratings(id uuid PRIMARY KEY,evaluation_id uuid,indicator_id uuid,not_observed boolean,score smallint,observation_notes text);
CREATE TABLE public.ee_support_targets(id uuid PRIMARY KEY,plan_id uuid,indicator_id uuid);
CREATE TABLE public.ee_support_actions(id uuid PRIMARY KEY,target_id uuid,status text,completed_at timestamptz,completion_notes text);
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM PUBLIC,anon,authenticated;
INSERT INTO public.t360_preparations(id,teacher_id,subject_id,lesson_date,status,strategies,assessment)
 SELECT preparation_id,teacher_id,subject_id,lesson_date,preparation_status,'PRIVATE_NOTE_SENTINEL',CASE WHEN preparation_status='approved' THEN 'PRIVATE_NOTE_SENTINEL' END FROM public.t360_live_preparations_v180;
UPDATE public.t360_weekly_plan_items SET homework='PRIVATE_WEEKLY_SENTINEL';
UPDATE public.ee_support_plans SET completed_at='2026-12-05' WHERE status='completed';
INSERT INTO public.ee_indicators VALUES
 ('00000000-0000-4000-8000-000000000801','مؤشر تجريبي مشترك',true),
 ('00000000-0000-4000-8000-000000000802','مؤشر تجريبي خاص بالمدرسة الأخرى',true),
 ('00000000-0000-4000-8000-000000000803','مؤشر غير نشط',false);
INSERT INTO public.ee_ratings VALUES
 ('00000000-0000-4000-8000-000000000901','00000000-0000-4000-8000-000000000601','00000000-0000-4000-8000-000000000801',false,3,'PRIVATE_VISIT_SENTINEL'),
 ('00000000-0000-4000-8000-000000000902','00000000-0000-4000-8000-000000000601','00000000-0000-4000-8000-000000000802',true,NULL,'PRIVATE_VISIT_SENTINEL'),
 ('00000000-0000-4000-8000-000000000903','00000000-0000-4000-8000-000000000602','00000000-0000-4000-8000-000000000802',false,3,'PRIVATE_VISIT_SENTINEL'),
 ('00000000-0000-4000-8000-000000000904','00000000-0000-4000-8000-000000000603','00000000-0000-4000-8000-000000000802',false,3,'PRIVATE_VISIT_SENTINEL'),
 ('00000000-0000-4000-8000-000000000905','00000000-0000-4000-8000-000000000604','00000000-0000-4000-8000-000000000802',false,2,'PRIVATE_VISIT_SENTINEL'),
 ('00000000-0000-4000-8000-000000000906','00000000-0000-4000-8000-000000000605','00000000-0000-4000-8000-000000000802',false,1,'PRIVATE_VISIT_SENTINEL'),
 ('00000000-0000-4000-8000-000000000907','00000000-0000-4000-8000-000000000606','00000000-0000-4000-8000-000000000802',false,3,'PRIVATE_VISIT_SENTINEL'),
 ('00000000-0000-4000-8000-000000000908','00000000-0000-4000-8000-000000000601','00000000-0000-4000-8000-000000000803',false,3,'PRIVATE_VISIT_SENTINEL');
INSERT INTO public.ee_support_targets VALUES
 ('00000000-0000-4000-8000-000000001001','00000000-0000-4000-8000-000000000701','00000000-0000-4000-8000-000000000801'),
 ('00000000-0000-4000-8000-000000001002','00000000-0000-4000-8000-000000000702','00000000-0000-4000-8000-000000000802'),
 ('00000000-0000-4000-8000-000000001003','00000000-0000-4000-8000-000000000704','00000000-0000-4000-8000-000000000802'),
 ('00000000-0000-4000-8000-000000001004','00000000-0000-4000-8000-000000000705','00000000-0000-4000-8000-000000000802');
INSERT INTO public.ee_support_actions VALUES
 ('00000000-0000-4000-8000-000000001101','00000000-0000-4000-8000-000000001001','completed','2026-12-05','PRIVATE_SUPPORT_SENTINEL'),
 ('00000000-0000-4000-8000-000000001102','00000000-0000-4000-8000-000000001002','completed','2026-12-05','PRIVATE_SUPPORT_SENTINEL'),
 ('00000000-0000-4000-8000-000000001103','00000000-0000-4000-8000-000000001003','completed','2026-12-05','PRIVATE_SUPPORT_SENTINEL'),
 ('00000000-0000-4000-8000-000000001104','00000000-0000-4000-8000-000000001004','completed','2026-12-05','PRIVATE_SUPPORT_SENTINEL');
CREATE FUNCTION public.fixture_feature_count(payload jsonb,feature text,expected bigint) RETURNS void LANGUAGE plpgsql SET search_path='' AS $$
DECLARE r jsonb;
BEGIN
 SELECT x INTO r FROM jsonb_array_elements(payload->'features') x WHERE x->>'feature_key'=feature;
 IF expected=0 THEN IF r IS NOT NULL THEN RAISE EXCEPTION 'Unexpected feature: %',r;END IF; RETURN; END IF;
 IF r IS NULL OR (r->>'records_count')::bigint<>expected OR (SELECT count(*) FROM jsonb_object_keys(r))<>5 THEN
    RAISE EXCEPTION 'Wrong verified feature: % / %',feature,r;
 END IF;
END
$$;
COMMIT;
\ir features-rpc-draft.sql

SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000201',false);
SELECT set_config('request.jwt.claims','{"is_anonymous":false}',false);
DO $$ DECLARE r jsonb; BEGIN
 r:=public.sd_tamkeen_report_features_v72('00000000-0000-4000-8000-000000000001','2026-12-01','2026-12-31');
 IF r->'catalog'->>'school_id'<>'00000000-0000-4000-8000-000000000001' OR r::text LIKE '%PRIVATE_%'
 OR r::text LIKE '%000000000203%' OR r::text LIKE '%"score"%' THEN RAISE EXCEPTION 'Private data leak'; END IF;
 PERFORM public.fixture_feature_count(r,'prep:strategies',1);
 PERFORM public.fixture_feature_count(r,'prep:assessment',1);
 PERFORM public.fixture_feature_count(r,'weekly:homework',1);
 PERFORM public.fixture_feature_count(r,'observed:00000000-0000-4000-8000-000000000801',1);
 PERFORM public.fixture_feature_count(r,'observed:00000000-0000-4000-8000-000000000802',0);
 PERFORM public.fixture_feature_count(r,'observed:00000000-0000-4000-8000-000000000803',0);
 PERFORM public.fixture_feature_count(r,'support:00000000-0000-4000-8000-000000000801',1);
 PERFORM public.fixture_feature_count(r,'support:00000000-0000-4000-8000-000000000802',0);
 IF jsonb_array_length(r->'features')<>5 THEN RAISE EXCEPTION 'Wrong feature count'; END IF;
 BEGIN
 PERFORM public.sd_tamkeen_report_features_v72('00000000-0000-4000-8000-000000000002','2026-12-01','2026-12-31');
 RAISE EXCEPTION 'Wrong-school feature access';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 RAISE NOTICE 'V72_FEATURES_A_PRIVACY_AND_CONTENT=PASS';
END $$;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000202',false);
DO $$ DECLARE r jsonb; BEGIN
 r:=public.sd_tamkeen_report_features_v72('00000000-0000-4000-8000-000000000002','2026-12-01','2026-12-31');
 PERFORM public.fixture_feature_count(r,'observed:00000000-0000-4000-8000-000000000801',0);
 PERFORM public.fixture_feature_count(r,'observed:00000000-0000-4000-8000-000000000802',2);
 PERFORM public.fixture_feature_count(r,'support:00000000-0000-4000-8000-000000000801',0);
 PERFORM public.fixture_feature_count(r,'support:00000000-0000-4000-8000-000000000802',1);
 RAISE NOTICE 'V72_FEATURES_B_NO_LEAK=PASS';
END $$;
RESET ROLE;
SET ROLE anon;
DO $$ BEGIN
 BEGIN PERFORM public.sd_tamkeen_report_features_v72('00000000-0000-4000-8000-000000000001','2026-12-01','2026-12-31');
 RAISE EXCEPTION 'Anonymous access';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
END $$;
RESET ROLE;
SELECT 'V72_FEATURES_POSTGRES=PASS' AS verdict;
