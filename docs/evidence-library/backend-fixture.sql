\set ON_ERROR_STOP on
-- Disposable synthetic fixture. All identifiers are invented.
DO $$ BEGIN IF current_database()<>'fixture_library_v72' THEN RAISE EXCEPTION 'fixture only'; END IF; END $$;
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE SCHEMA auth;
GRANT USAGE ON SCHEMA auth TO authenticated,anon;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE SET search_path='' AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE SET search_path='' AS $$ SELECT coalesce(nullif(current_setting('request.jwt.claims',true),'')::jsonb,'{}'::jsonb) $$;
CREATE TABLE public.sd_schools(id uuid PRIMARY KEY,is_active boolean NOT NULL);
CREATE TABLE public.sd_template_standards(id uuid PRIMARY KEY,standard_number integer NOT NULL,is_active boolean NOT NULL);
CREATE TABLE public.sd_template_elements(id uuid PRIMARY KEY,standard_id uuid,element_number integer,title text,details text,is_active boolean);
CREATE TABLE public.sd_standards(id uuid PRIMARY KEY,school_id uuid,template_id uuid,standard_number integer,is_active boolean);
CREATE TABLE public.sd_elements(id uuid PRIMARY KEY,school_id uuid,standard_id uuid,template_id uuid,element_number integer,title text,details text,is_active boolean);
CREATE TABLE public.sd_members(school_id uuid,user_id uuid,role text,is_active boolean,PRIMARY KEY(school_id,user_id));
CREATE TABLE public.sd_plan_bridge_schools_v65(sd_school_id uuid,plan_school_id uuid);
CREATE TABLE public.portal365_school_links(portal_school_id uuid,documents_school_id uuid,is_active boolean);
CREATE TABLE public.portal365_schools(id uuid PRIMARY KEY,is_active boolean);
CREATE TABLE public.plan_school_settings_v49(school_id uuid PRIMARY KEY,is_enabled boolean,is_public boolean);
CREATE TABLE public.plan_members(school_id uuid,user_id uuid,role text);
CREATE TABLE public.plan_school_users_v49(school_id uuid,user_id uuid,is_active boolean);
CREATE FUNCTION public.sd_can_manage_school(p_school uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$ SELECT EXISTS(SELECT 1 FROM public.sd_members m JOIN public.sd_schools s ON s.id=m.school_id AND s.is_active WHERE m.school_id=p_school AND m.user_id=auth.uid() AND m.role='school_admin' AND m.is_active) $$;
CREATE FUNCTION public.plan_can_access_school_v49(p_school uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$ SELECT EXISTS(SELECT 1 FROM public.plan_members m JOIN public.plan_school_users_v49 u ON u.school_id=m.school_id AND u.user_id=m.user_id AND u.is_active JOIN public.portal365_schools s ON s.id=m.school_id AND s.is_active JOIN public.plan_school_settings_v49 cfg ON cfg.school_id=s.id AND cfg.is_enabled WHERE m.school_id=p_school AND m.user_id=auth.uid() AND m.role IN ('admin','member')) $$;
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM PUBLIC,anon,authenticated;
-- A/B/C/D schools, D inactive. A and B explicitly mapped. C is not linked.
INSERT INTO public.sd_schools VALUES ('00000000-0000-0000-0000-000000000001',true),('00000000-0000-0000-0000-000000000002',true),('00000000-0000-0000-0000-000000000003',true),('00000000-0000-0000-0000-000000000004',false);
INSERT INTO public.sd_template_standards VALUES ('00000000-0000-0000-0000-000000000100',17,true);
INSERT INTO public.sd_template_elements VALUES ('00000000-0000-0000-0000-000000000101','00000000-0000-0000-0000-000000000100',4,'Synthetic criterion','Synthetic details',true),('00000000-0000-0000-0000-000000000102','00000000-0000-0000-0000-000000000100',5,'Synthetic missing details',NULL,true);
INSERT INTO public.sd_standards VALUES 
 ('00000000-0000-0000-0000-000000000111','00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000100',17,true),
 ('00000000-0000-0000-0000-000000000112','00000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000100',17,true),
 ('00000000-0000-0000-0000-000000000113','00000000-0000-0000-0000-000000000003','00000000-0000-0000-0000-000000000100',17,true);
INSERT INTO public.sd_elements VALUES
 ('00000000-0000-0000-0000-000000000121','00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000111','00000000-0000-0000-0000-000000000101',4,'Synthetic criterion','Synthetic details',true),
 ('00000000-0000-0000-0000-000000000122','00000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000112','00000000-0000-0000-0000-000000000101',4,'Synthetic criterion',NULL,true),
 ('00000000-0000-0000-0000-000000000123','00000000-0000-0000-0000-000000000003','00000000-0000-0000-0000-000000000113','00000000-0000-0000-0000-000000000101',4,'Synthetic criterion','Synthetic details',true),
 ('00000000-0000-0000-0000-000000000125','00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000111','00000000-0000-0000-0000-000000000102',5,'Synthetic missing details',NULL,true);
INSERT INTO public.sd_members VALUES
 ('00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000201','school_admin',true),
 ('00000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000202','school_admin',true),
 ('00000000-0000-0000-0000-000000000003','00000000-0000-0000-0000-000000000201','school_admin',true),
 ('00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000203','teacher',true),
 ('00000000-0000-0000-0000-000000000004','00000000-0000-0000-0000-000000000201','school_admin',true);
INSERT INTO public.portal365_schools VALUES ('00000000-0000-0000-0000-000000000301',true),('00000000-0000-0000-0000-000000000302',true);
INSERT INTO public.plan_school_settings_v49 VALUES ('00000000-0000-0000-0000-000000000301',true,false),('00000000-0000-0000-0000-000000000302',true,false);
INSERT INTO public.sd_plan_bridge_schools_v65 VALUES ('00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000301'),('00000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000302');
INSERT INTO public.portal365_school_links VALUES ('00000000-0000-0000-0000-000000000301','00000000-0000-0000-0000-000000000001',true),('00000000-0000-0000-0000-000000000302','00000000-0000-0000-0000-000000000002',true);
INSERT INTO public.plan_members VALUES ('00000000-0000-0000-0000-000000000301','00000000-0000-0000-0000-000000000201','admin'),('00000000-0000-0000-0000-000000000302','00000000-0000-0000-0000-000000000202','admin');
INSERT INTO public.plan_school_users_v49 VALUES ('00000000-0000-0000-0000-000000000301','00000000-0000-0000-0000-000000000201',true),('00000000-0000-0000-0000-000000000302','00000000-0000-0000-0000-000000000202',true);
