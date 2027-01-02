-- V70.6 disposable PostgreSQL fixture only; no production connections.
\set ON_ERROR_STOP on
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE anon NOLOGIN;
CREATE SCHEMA auth;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$SELECT nullif(current_setting('fixture.uid',true),'')::uuid$$;
CREATE SCHEMA storage;
CREATE TABLE storage.buckets(id text PRIMARY KEY,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
CREATE TABLE storage.objects(id uuid DEFAULT gen_random_uuid() PRIMARY KEY,bucket_id text,name text,metadata jsonb,UNIQUE(bucket_id,name));
ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
GRANT USAGE ON SCHEMA storage TO authenticated,anon;
GRANT SELECT,INSERT,UPDATE,DELETE ON storage.objects TO authenticated,anon;
-- Existing permissive policy deliberately attempts access to all buckets.
CREATE POLICY fixture_broad ON storage.objects FOR ALL TO authenticated,anon USING(true) WITH CHECK(true);
CREATE TABLE public.sd_schools(id uuid PRIMARY KEY,is_active boolean NOT NULL DEFAULT true);
CREATE TABLE public.sd_elements(id uuid PRIMARY KEY,school_id uuid,is_active boolean);
CREATE TABLE public.sd_tamkeen_live_sources_v685(id uuid PRIMARY KEY,sd_school_id uuid,source_type text,is_active boolean);
CREATE TABLE public.sd_tamkeen_evidence_links_v684(id uuid PRIMARY KEY,sd_school_id uuid,element_id uuid,source_id uuid,source_type text,status text,approved_snapshot jsonb,reviewed_at timestamptz,review_notes text);
CREATE TABLE public.fixture_access(sd_school_id uuid,user_id uuid,role text,can_manage boolean);
CREATE FUNCTION public.sd_tamkeen_role_v684(p_school uuid) RETURNS text LANGUAGE sql STABLE AS $$SELECT role FROM public.fixture_access WHERE sd_school_id=p_school AND user_id=auth.uid()$$;
CREATE FUNCTION public.sd_can_manage_school(p_school uuid) RETURNS boolean LANGUAGE sql STABLE AS $$SELECT can_manage FROM public.fixture_access WHERE sd_school_id=p_school AND user_id=auth.uid()$$;
CREATE FUNCTION public.ee_is_admin() RETURNS boolean LANGUAGE sql STABLE AS $$SELECT EXISTS(SELECT 1 FROM public.fixture_access WHERE user_id=auth.uid() AND role='admin' AND can_manage)$$;
CREATE FUNCTION public.sd_tamkeen_live_links_v685(p_sd_school_id uuid,p_element_id uuid) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$SELECT '[]'::jsonb$$;
REVOKE ALL ON FUNCTION public.sd_tamkeen_live_links_v685(uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.sd_tamkeen_live_links_v685(uuid,uuid) TO authenticated;
\ir ../database/v70.6-private-pdf-archives.review.sql
INSERT INTO public.sd_schools(id) VALUES ('00000000-0000-0000-0000-000000000001'),('00000000-0000-0000-0000-000000000002');
INSERT INTO public.sd_elements VALUES ('00000000-0000-0000-0000-000000000101','00000000-0000-0000-0000-000000000001',true);
INSERT INTO public.sd_tamkeen_live_sources_v685 VALUES ('00000000-0000-0000-0000-000000000201','00000000-0000-0000-0000-000000000001','ethics_report',true);
INSERT INTO public.sd_tamkeen_evidence_links_v684(id,sd_school_id,element_id,source_id,source_type,status,approved_snapshot,reviewed_at) VALUES
('00000000-0000-0000-0000-000000000301','00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000101','00000000-0000-0000-0000-000000000201','ethics_report','approved','{"completed":19}',now()),
('00000000-0000-0000-0000-000000000302','00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000101','00000000-0000-0000-0000-000000000201','ethics_report','pending',NULL,NULL);
INSERT INTO public.fixture_access VALUES
('00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000401','admin',true),
('00000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000402','admin',true),
('00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000403','teacher',false);
DO $$BEGIN
 IF has_table_privilege('authenticated','public.sd_tamkeen_pdf_archives_v706','INSERT') OR has_function_privilege('anon','public.sd_tamkeen_pdf_state_v706(uuid,uuid)','EXECUTE') THEN RAISE EXCEPTION 'Direct privileges leaked'; END IF;
END$$;
SET ROLE authenticated;
DO $$DECLARE
 s constant uuid:='00000000-0000-0000-0000-000000000001'; l constant uuid:='00000000-0000-0000-0000-000000000301'; r jsonb; ref text; path text; extra text; n integer;
BEGIN
 PERFORM set_config('fixture.uid','00000000-0000-0000-0000-000000000401',false);
 IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(public.sd_tamkeen_live_links_v685(s,'00000000-0000-0000-0000-000000000101')) x WHERE x->>'id'=l::text AND x->>'pdf_archive_available'='true') THEN RAISE EXCEPTION 'Archive capability missing'; END IF;
 r:=public.sd_tamkeen_pdf_state_v706(s,l);ref:=r->>'snapshot_ref';
 path:=s::text||'/'||l::text||'/'||ref||'/00000000-0000-0000-0000-000000000501.pdf';
 extra:=s::text||'/'||l::text||'/'||ref||'/00000000-0000-0000-0000-000000000502.pdf';
 IF r->>'file_path' IS NOT NULL OR r->'approved_snapshot' IS DISTINCT FROM '{"completed":19}'::jsonb THEN RAISE EXCEPTION 'Snapshot state incorrect'; END IF;
 BEGIN PERFORM public.sd_tamkeen_pdf_state_v706(s,'00000000-0000-0000-0000-000000000302'); RAISE EXCEPTION 'Pending link allowed'; EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'Approved snapshot unavailable' THEN RAISE; END IF; END;
 BEGIN PERFORM public.sd_tamkeen_pdf_register_v706(s,l,ref,path,123); RAISE EXCEPTION 'Missing object allowed'; EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'PDF upload not verified' THEN RAISE; END IF; END;
 INSERT INTO storage.objects(bucket_id,name,metadata) VALUES('sd-live-evidence-pdf',path,'{"mimetype":"application/pdf","size":123}');
 INSERT INTO storage.objects(bucket_id,name,metadata) VALUES('sd-live-evidence-pdf',extra,'{"mimetype":"application/pdf","size":123}');
 r:=public.sd_tamkeen_pdf_register_v706(s,l,ref,path,123);
 IF r->>'file_path' IS DISTINCT FROM path OR r->>'existing' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'Archive registration failed'; END IF;
 r:=public.sd_tamkeen_pdf_register_v706(s,l,ref,extra,123);
 IF r->>'file_path' IS DISTINCT FROM path OR r->>'existing' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'Duplicate archive created'; END IF;
 DELETE FROM storage.objects WHERE name=path;GET DIAGNOSTICS n=ROW_COUNT;IF n<>0 THEN RAISE EXCEPTION 'Registered file deletable'; END IF;
 UPDATE storage.objects SET metadata='{}' WHERE name=path;GET DIAGNOSTICS n=ROW_COUNT;IF n<>0 THEN RAISE EXCEPTION 'Registered file mutable'; END IF;
 DELETE FROM storage.objects WHERE name=extra;GET DIAGNOSTICS n=ROW_COUNT;IF n<>1 THEN RAISE EXCEPTION 'Orphan cleanup not allowed'; END IF;
 PERFORM set_config('fixture.uid','00000000-0000-0000-0000-000000000402',false);
 IF EXISTS(SELECT 1 FROM storage.objects WHERE name=path) THEN RAISE EXCEPTION 'Cross school storage read'; END IF;
 BEGIN PERFORM public.sd_tamkeen_pdf_state_v706(s,l); RAISE EXCEPTION 'Cross school read allowed'; EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'Access denied' THEN RAISE; END IF; END;
 PERFORM set_config('fixture.uid','00000000-0000-0000-0000-000000000403',false);
 IF EXISTS(SELECT 1 FROM storage.objects WHERE name=path) THEN RAISE EXCEPTION 'Teacher storage read'; END IF;
 BEGIN PERFORM public.sd_tamkeen_pdf_state_v706(s,l); RAISE EXCEPTION 'Teacher read allowed'; EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'Access denied' THEN RAISE; END IF; END;
END$$;
RESET ROLE;
SET ROLE anon;
DO $$BEGIN IF EXISTS(SELECT 1 FROM storage.objects WHERE bucket_id='sd-live-evidence-pdf') THEN RAISE EXCEPTION 'Public archive leaked'; END IF; END$$;
RESET ROLE;
