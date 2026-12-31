-- V70.6 REVIEW ONLY. No automatic deployment. The private PDF is a derivative of
-- the authoritative approved JSON. Do not expose it as a second sd_evidence row.
BEGIN;
CREATE TABLE IF NOT EXISTS public.sd_tamkeen_pdf_archives_v706 (
  link_id uuid NOT NULL REFERENCES public.sd_tamkeen_evidence_links_v684(id),
  snapshot_ref text NOT NULL CHECK (snapshot_ref ~ '^[0-9a-f]{32}$'),
  sd_school_id uuid NOT NULL REFERENCES public.sd_schools(id),
  file_path text NOT NULL UNIQUE,
  file_size bigint NOT NULL CHECK (file_size BETWEEN 1 AND 10485760),
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(link_id,snapshot_ref)
);
ALTER TABLE public.sd_tamkeen_pdf_archives_v706 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.sd_tamkeen_pdf_archives_v706 FROM PUBLIC,anon,authenticated;

INSERT INTO storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
VALUES('sd-live-evidence-pdf','sd-live-evidence-pdf',false,10485760,ARRAY['application/pdf'])
ON CONFLICT(id) DO NOTHING;
DO $$BEGIN
 IF NOT EXISTS(SELECT 1 FROM storage.buckets WHERE id='sd-live-evidence-pdf' AND public=false AND file_size_limit=10485760 AND allowed_mime_types=ARRAY['application/pdf']) THEN RAISE EXCEPTION 'Unexpected archive bucket configuration'; END IF;
END$$;

-- The existing role checks are repeated for every RPC and storage operation.
CREATE OR REPLACE FUNCTION public.sd_tamkeen_pdf_path_allowed_v706(p_path text,p_discard boolean DEFAULT false)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT auth.uid() IS NOT NULL AND EXISTS (
  SELECT 1 FROM public.sd_tamkeen_evidence_links_v684 l
  JOIN public.sd_schools sc ON sc.id=l.sd_school_id AND sc.is_active
  JOIN public.sd_elements e ON e.id=l.element_id AND e.school_id=l.sd_school_id AND e.is_active
  JOIN public.sd_tamkeen_live_sources_v685 s ON s.id=l.source_id AND s.sd_school_id=l.sd_school_id AND s.source_type=l.source_type AND s.is_active
  WHERE l.sd_school_id::text=split_part(p_path,'/',1) AND l.id::text=split_part(p_path,'/',2)
    AND l.source_type='ethics_report' AND l.status='approved' AND l.approved_snapshot IS NOT NULL
    AND md5(l.approved_snapshot::text)=split_part(p_path,'/',3)
    AND p_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f]{32}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.pdf$'
    AND public.sd_tamkeen_role_v684(l.sd_school_id)='admin'
    AND COALESCE(public.sd_can_manage_school(l.sd_school_id),false) AND COALESCE(public.ee_is_admin(),false)
 ) AND (NOT p_discard OR NOT EXISTS(SELECT 1 FROM public.sd_tamkeen_pdf_archives_v706 a WHERE a.file_path=p_path));
$$;
REVOKE ALL ON FUNCTION public.sd_tamkeen_pdf_path_allowed_v706(text,boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.sd_tamkeen_pdf_path_allowed_v706(text,boolean) TO authenticated;

CREATE OR REPLACE FUNCTION public.sd_tamkeen_pdf_state_v706(p_sd_school_id uuid,p_link_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE l record; v_ref text; v_path text;
BEGIN
 IF auth.uid() IS NULL OR public.sd_tamkeen_role_v684(p_sd_school_id) IS DISTINCT FROM 'admin'
 OR NOT COALESCE(public.sd_can_manage_school(p_sd_school_id),false) OR NOT COALESCE(public.ee_is_admin(),false)
 THEN RAISE EXCEPTION 'Access denied'; END IF;
 SELECT x.approved_snapshot,x.reviewed_at INTO l FROM public.sd_tamkeen_evidence_links_v684 x
 JOIN public.sd_schools sc ON sc.id=x.sd_school_id AND sc.is_active
 JOIN public.sd_elements e ON e.id=x.element_id AND e.school_id=x.sd_school_id AND e.is_active
 JOIN public.sd_tamkeen_live_sources_v685 s ON s.id=x.source_id AND s.sd_school_id=x.sd_school_id AND s.source_type=x.source_type AND s.is_active
 WHERE x.id=p_link_id AND x.sd_school_id=p_sd_school_id AND x.source_type='ethics_report' AND x.status='approved' AND x.approved_snapshot IS NOT NULL;
 IF NOT FOUND THEN RAISE EXCEPTION 'Approved snapshot unavailable'; END IF;
 v_ref:=md5(l.approved_snapshot::text);
 SELECT file_path INTO v_path FROM public.sd_tamkeen_pdf_archives_v706 WHERE link_id=p_link_id AND snapshot_ref=v_ref AND sd_school_id=p_sd_school_id;
 RETURN jsonb_build_object('snapshot_ref',v_ref,'approved_snapshot',l.approved_snapshot,'reviewed_at',l.reviewed_at,'file_path',v_path);
END$$;
REVOKE ALL ON FUNCTION public.sd_tamkeen_pdf_state_v706(uuid,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.sd_tamkeen_pdf_state_v706(uuid,uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.sd_tamkeen_pdf_register_v706(p_sd_school_id uuid,p_link_id uuid,p_snapshot_ref text,p_file_path text,p_file_size bigint)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_state jsonb; v_existing text;
BEGIN
 IF auth.uid() IS NULL OR public.sd_tamkeen_role_v684(p_sd_school_id) IS DISTINCT FROM 'admin'
 OR NOT COALESCE(public.sd_can_manage_school(p_sd_school_id),false) OR NOT COALESCE(public.ee_is_admin(),false)
 THEN RAISE EXCEPTION 'Access denied'; END IF;
 PERFORM 1 FROM public.sd_tamkeen_evidence_links_v684 WHERE id=p_link_id AND sd_school_id=p_sd_school_id FOR UPDATE;
 v_state:=public.sd_tamkeen_pdf_state_v706(p_sd_school_id,p_link_id);
 IF v_state->>'snapshot_ref' IS DISTINCT FROM p_snapshot_ref THEN RAISE EXCEPTION 'Approved snapshot changed'; END IF;
 IF v_state->>'file_path' IS NOT NULL THEN RETURN jsonb_build_object('success',true,'file_path',v_state->>'file_path','existing',true); END IF;
 IF split_part(p_file_path,'/',1) IS DISTINCT FROM p_sd_school_id::text OR split_part(p_file_path,'/',2) IS DISTINCT FROM p_link_id::text
 OR NOT COALESCE(public.sd_tamkeen_pdf_path_allowed_v706(p_file_path,false),false) THEN RAISE EXCEPTION 'Invalid archive path'; END IF;
 IF p_file_size IS NULL OR p_file_size NOT BETWEEN 1 AND 10485760 OR NOT EXISTS(
   SELECT 1 FROM storage.objects o WHERE o.bucket_id='sd-live-evidence-pdf' AND o.name=p_file_path
   AND o.metadata->>'mimetype'='application/pdf' AND o.metadata->>'size'=p_file_size::text
 ) THEN RAISE EXCEPTION 'PDF upload not verified'; END IF;
 INSERT INTO public.sd_tamkeen_pdf_archives_v706(link_id,snapshot_ref,sd_school_id,file_path,file_size,created_by)
 VALUES(p_link_id,p_snapshot_ref,p_sd_school_id,p_file_path,p_file_size,auth.uid());
 RETURN jsonb_build_object('success',true,'file_path',p_file_path,'existing',false);
END$$;
REVOKE ALL ON FUNCTION public.sd_tamkeen_pdf_register_v706(uuid,uuid,text,text,bigint) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.sd_tamkeen_pdf_register_v706(uuid,uuid,text,text,bigint) TO authenticated;

-- Dedicated bucket: no update policy; only unregistered uploads can be removed.
-- Restrictive policies protect this bucket even if an unrelated permissive policy exists.
DROP POLICY IF EXISTS sd_v706_archive_insert ON storage.objects;
CREATE POLICY sd_v706_archive_insert ON storage.objects FOR INSERT TO authenticated WITH CHECK (
 bucket_id='sd-live-evidence-pdf' AND public.sd_tamkeen_pdf_path_allowed_v706(name,false));
DROP POLICY IF EXISTS sd_v706_archive_select ON storage.objects;
CREATE POLICY sd_v706_archive_select ON storage.objects FOR SELECT TO authenticated USING (
 bucket_id='sd-live-evidence-pdf' AND public.sd_tamkeen_pdf_path_allowed_v706(name,false));
DROP POLICY IF EXISTS sd_v706_archive_discard ON storage.objects;
CREATE POLICY sd_v706_archive_discard ON storage.objects FOR DELETE TO authenticated USING (
 bucket_id='sd-live-evidence-pdf' AND public.sd_tamkeen_pdf_path_allowed_v706(name,true));
DROP POLICY IF EXISTS sd_v706_archive_no_update ON storage.objects;
CREATE POLICY sd_v706_archive_no_update ON storage.objects AS RESTRICTIVE FOR UPDATE TO authenticated
 USING(bucket_id<>'sd-live-evidence-pdf') WITH CHECK(bucket_id<>'sd-live-evidence-pdf');
DROP POLICY IF EXISTS sd_v706_archive_insert_guard ON storage.objects;
CREATE POLICY sd_v706_archive_insert_guard ON storage.objects AS RESTRICTIVE FOR INSERT TO authenticated
 WITH CHECK(bucket_id<>'sd-live-evidence-pdf' OR public.sd_tamkeen_pdf_path_allowed_v706(name,false));
DROP POLICY IF EXISTS sd_v706_archive_select_guard ON storage.objects;
CREATE POLICY sd_v706_archive_select_guard ON storage.objects AS RESTRICTIVE FOR SELECT TO authenticated
 USING(bucket_id<>'sd-live-evidence-pdf' OR public.sd_tamkeen_pdf_path_allowed_v706(name,false));
DROP POLICY IF EXISTS sd_v706_archive_delete_guard ON storage.objects;
CREATE POLICY sd_v706_archive_delete_guard ON storage.objects AS RESTRICTIVE FOR DELETE TO authenticated
 USING(bucket_id<>'sd-live-evidence-pdf' OR public.sd_tamkeen_pdf_path_allowed_v706(name,true));
DROP POLICY IF EXISTS sd_v706_archive_anon_guard ON storage.objects;
CREATE POLICY sd_v706_archive_anon_guard ON storage.objects AS RESTRICTIVE FOR ALL TO anon
 USING(bucket_id<>'sd-live-evidence-pdf') WITH CHECK(bucket_id<>'sd-live-evidence-pdf');
-- Existing link RPC: only add a capability flag and review date, keeping the exact access boundary.
CREATE OR REPLACE FUNCTION public.sd_tamkeen_live_links_v685(p_sd_school_id uuid, p_element_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO ''
AS $function$
BEGIN
 IF auth.uid() IS NULL OR public.sd_tamkeen_role_v684(p_sd_school_id) IS DISTINCT FROM 'admin' OR NOT coalesce(public.sd_can_manage_school(p_sd_school_id),false) OR NOT coalesce(public.ee_is_admin(),false) THEN RETURN '[]'::jsonb; END IF;
 RETURN (SELECT coalesce(jsonb_agg(jsonb_build_object('id',l.id,'source_id',l.source_id,'source_type',l.source_type,'status',l.status,'review_notes',l.review_notes,'approved_snapshot',l.approved_snapshot,'reviewed_at',l.reviewed_at,'pdf_archive_available',l.source_type='ethics_report' AND l.status='approved' AND l.approved_snapshot IS NOT NULL)),'[]'::jsonb) FROM public.sd_tamkeen_evidence_links_v684 l JOIN public.sd_elements e ON e.id=l.element_id AND e.school_id=l.sd_school_id AND e.is_active JOIN public.sd_tamkeen_live_sources_v685 s ON s.id=l.source_id AND s.sd_school_id=l.sd_school_id AND s.source_type=l.source_type AND s.is_active WHERE l.sd_school_id=p_sd_school_id AND l.element_id=p_element_id);
END; $function$;
COMMIT;
