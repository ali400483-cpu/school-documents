\set ON_ERROR_STOP on
DO $$ BEGIN IF current_database()<>'fixture_library_v72' THEN RAISE EXCEPTION 'fixture only'; END IF; END $$;
-- Restore the two intentional revocations at end of the preceding scope test.
UPDATE public.sd_members SET is_active=true WHERE school_id='00000000-0000-0000-0000-000000000001' AND user_id='00000000-0000-0000-0000-000000000201';
UPDATE public.plan_school_users_v49 SET is_active=true WHERE user_id='00000000-0000-0000-0000-000000000201';
CREATE TABLE public.operational_plan(id uuid PRIMARY KEY,school_id uuid NOT NULL,details jsonb NOT NULL,attachments jsonb NOT NULL);
CREATE TABLE public.sd_plan_program_links_v67(id uuid PRIMARY KEY,sd_school_id uuid,element_id uuid,program_id uuid,status text);
CREATE TABLE public.sd_evidence(id uuid PRIMARY KEY,school_id uuid,element_id uuid,title text,url text,file_path text,file_type text,file_name text,file_size bigint,description text,external_content_sha256 text,updated_at timestamptz,is_published boolean);
CREATE TABLE public.sd_tamkeen_live_sources_v685(id uuid PRIMARY KEY,sd_school_id uuid,source_type text,is_active boolean);
CREATE TABLE public.sd_tamkeen_evidence_links_v684(id uuid PRIMARY KEY,sd_school_id uuid,element_id uuid,source_id uuid,source_type text,evidence_title text,evidence_kind text,status text,approved_snapshot jsonb,reviewed_by uuid,reviewed_at timestamptz,updated_at timestamptz);
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM PUBLIC,anon,authenticated;
INSERT INTO public.operational_plan VALUES
 ('00000000-0000-0000-0000-000000000401','00000000-0000-0000-0000-000000000301','{"status":"planned","score":17,"title":"Program A"}','[{"name":"original attachment"}]'),
 ('00000000-0000-0000-0000-000000000402','00000000-0000-0000-0000-000000000301','{"status":"planned","title":"Second program"}','[]'),
 ('00000000-0000-0000-0000-000000000403','00000000-0000-0000-0000-000000000302','{"status":"planned","title":"Program B"}','[]');
INSERT INTO public.sd_plan_program_links_v67 VALUES
 ('00000000-0000-0000-0000-000000000411','00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000121','00000000-0000-0000-0000-000000000401','approved'),
 ('00000000-0000-0000-0000-000000000412','00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000121','00000000-0000-0000-0000-000000000402','approved'),
 ('00000000-0000-0000-0000-000000000413','00000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000122','00000000-0000-0000-0000-000000000403','approved'),
 ('00000000-0000-0000-0000-000000000414','00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000121','00000000-0000-0000-0000-000000000401','suggested'),
 ('00000000-0000-0000-0000-000000000415','00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000121','00000000-0000-0000-0000-000000000403','approved');
INSERT INTO public.sd_evidence VALUES
 ('00000000-0000-0000-0000-000000000421','00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000121','Private file',NULL,'private/synthetic.pdf','application/pdf','synthetic.pdf',100,'synthetic metadata',repeat('a',64),now(),false),
 ('00000000-0000-0000-0000-000000000422','00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000121','Published URL','https://example.invalid/evidence',NULL,NULL,NULL,NULL,'already published',NULL,now(),true),
 ('00000000-0000-0000-0000-000000000423','00000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000122','Other school','https://example.invalid/other',NULL,NULL,NULL,NULL,NULL,NULL,now(),false),
 ('00000000-0000-0000-0000-000000000424','00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000125','Other criterion','https://example.invalid/criterion',NULL,NULL,NULL,NULL,NULL,NULL,now(),false);
INSERT INTO public.sd_tamkeen_live_sources_v685 VALUES ('00000000-0000-0000-0000-000000000431','00000000-0000-0000-0000-000000000001','ethics_report',true);
INSERT INTO public.sd_tamkeen_evidence_links_v684 VALUES
 ('00000000-0000-0000-0000-000000000441','00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000121','00000000-0000-0000-0000-000000000431','ethics_report','Reviewed report','supporting','approved','{"synthetic":"snapshot","score":90}','00000000-0000-0000-0000-000000000201',now(),now()),
 ('00000000-0000-0000-0000-000000000442','00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000121','00000000-0000-0000-0000-000000000431','ethics_report','Pending report','primary','pending',NULL,NULL,NULL,now()),
 ('00000000-0000-0000-0000-000000000443','00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000121','00000000-0000-0000-0000-000000000431','ethics_report','Approved no snapshot','primary','approved',NULL,'00000000-0000-0000-0000-000000000201',now(),now());
