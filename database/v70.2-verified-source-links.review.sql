-- REVIEW ONLY. Apply only after the source application's authenticated route has been deployed,
-- tested for the correct school, and approved by the central administrator.
-- The existing protected source registry has RLS and no anon/authenticated table grants.
-- No links are inserted here and no grants or access policies are changed.
ALTER TABLE public.sd_tamkeen_live_sources_v685
  ADD COLUMN IF NOT EXISTS official_report_url text,
  ADD COLUMN IF NOT EXISTS official_report_url_verified_at timestamptz;

DO $v70$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_constraint
    WHERE conrelid='public.sd_tamkeen_live_sources_v685'::regclass AND conname='sd_tamkeen_live_sources_v70_verified_url_check') THEN
    ALTER TABLE public.sd_tamkeen_live_sources_v685 ADD CONSTRAINT sd_tamkeen_live_sources_v70_verified_url_check CHECK (
      (official_report_url IS NULL AND official_report_url_verified_at IS NULL)
      OR (source_type IS NOT NULL AND source_type='ethics_report' AND official_report_url IS NOT NULL AND official_report_url_verified_at IS NOT NULL
        AND official_report_url ~ '^https://[a-z0-9]([a-z0-9-]*[a-z0-9])?\.tamkeen-schools\.com/\?school=[a-z0-9]([a-z0-9-]*[a-z0-9])?&open=ethics$')
    );
  END IF;
END;
$v70$;

-- Existing source RPC: preserve the full access checks and every existing field.
-- Only the explicitly verified, school-specific source row may supply a direct link.
CREATE OR REPLACE FUNCTION public.sd_tamkeen_sources_v685(p_sd_school_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=''
AS $v70$
DECLARE
  v_role text;
  v_existing jsonb;
  v_live jsonb;
BEGIN
  v_role := public.sd_tamkeen_role_v684(p_sd_school_id);
  IF auth.uid() IS NULL OR v_role IS NULL OR v_role NOT IN ('teacher','admin') THEN
    RAISE EXCEPTION 'Access denied';
  END IF;
  IF v_role='admin' AND (NOT COALESCE(public.sd_can_manage_school(p_sd_school_id),false)
    OR NOT COALESCE(public.ee_is_admin(),false)) THEN
    RAISE EXCEPTION 'Access denied';
  END IF;
  v_existing:=public.sd_tamkeen_sources_v684(p_sd_school_id);
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'source_id',s.id,'source_type',s.source_type,'source_key',s.source_key,
    'title',s.title,'description',s.description,'keywords',s.keywords,
    'live_source',true,'status','available',
    'report_url',s.official_report_url,
    'report_link_verified_at',s.official_report_url_verified_at,
    'report',public.sd_tamkeen_ethics_report_v685(p_sd_school_id,s.source_key)
  )),'[]'::jsonb) INTO v_live
  FROM public.sd_tamkeen_live_sources_v685 s
  WHERE s.sd_school_id=p_sd_school_id AND s.is_active=true AND s.source_type='ethics_report';
  RETURN v_existing || v_live;
END;
$v70$;
