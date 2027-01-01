-- DRAFT ONLY. Apply only in an isolated staging database after review.
-- No existing functions, evidence, authorization or production data are modified.
BEGIN;
CREATE SCHEMA IF NOT EXISTS sd_evidence_v72_private;
REVOKE ALL ON SCHEMA sd_evidence_v72_private FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA sd_evidence_v72_private TO authenticated;

CREATE OR REPLACE FUNCTION sd_evidence_v72_private.report_catalog(
  p_sd_school_id uuid,p_from date,p_to date
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO ''
AS $function$
DECLARE v_catalog jsonb;
BEGIN
  IF auth.uid() IS NULL
    OR coalesce(auth.jwt()->>'is_anonymous','false')='true'
    OR public.sd_tamkeen_role_v684(p_sd_school_id) IS DISTINCT FROM 'admin'
    OR NOT coalesce(public.sd_can_manage_school(p_sd_school_id),false)
    OR NOT coalesce(public.ee_is_admin(),false)
  THEN RAISE EXCEPTION 'Access denied' USING ERRCODE='42501'; END IF;
  IF p_from IS NULL OR p_to IS NULL OR p_to<p_from OR (p_to-p_from)>366
  THEN RAISE EXCEPTION 'Invalid period' USING ERRCODE='22023'; END IF;
  SELECT catalog.result INTO v_catalog FROM (
    WITH params AS (
      SELECT p_sd_school_id AS scope_school_id, p_from AS start_date, p_to AS end_date
    ), scope AS (
      SELECT p.*, b.tamkeen_school_id
      FROM params p
      JOIN public.sd_schools s ON s.id=p.scope_school_id AND s.is_active
      JOIN public.sd_tamkeen_bridge_schools_v684 b ON b.sd_school_id=s.id AND b.is_active
    ), members AS (
      SELECT DISTINCT s.scope_school_id, m.user_id
      FROM scope s
      JOIN public.t360_school_memberships m ON m.school_id=s.tamkeen_school_id AND m.is_active
      JOIN public.t360_members t ON t.user_id=m.user_id AND t.is_active
      WHERE NOT EXISTS (
        SELECT 1 FROM public.t360_school_memberships other
        WHERE other.user_id=m.user_id AND other.school_id<>m.school_id AND other.is_active
      )
    ), prep AS (
      SELECT DISTINCT p.preparation_id,p.teacher_id,p.subject_id,p.lesson_date,p.preparation_status,
        s.scope_school_id
      FROM scope s
      JOIN public.t360_live_preparations_v180 p ON p.school_id=s.tamkeen_school_id
        AND p.match_count=1 AND p.lesson_date BETWEEN s.start_date AND s.end_date
    ), weekly AS (
      SELECT DISTINCT w.id, w.lesson_date, p.scope_school_id,
        (w.is_published IS TRUE AND w.published_at IS NOT NULL
          AND wp.status='published' AND wp.published_at IS NOT NULL) AS confirmed,
        (w.is_published IS TRUE AND w.published_at IS NOT NULL) AS item_published
      FROM prep p
      JOIN public.t360_weekly_plan_items w ON w.preparation_id=p.preparation_id
        AND w.teacher_id=p.teacher_id AND w.subject_id=p.subject_id AND w.lesson_date=p.lesson_date
      JOIN public.t360_weekly_plans wp ON wp.id=w.weekly_plan_id
    ), visits AS (
      SELECT DISTINCT e.id,e.evaluation_date,e.evaluation_type,e.status,e.approved_at
      FROM scope s
      JOIN members m ON m.scope_school_id=s.scope_school_id
      JOIN public.ee_evaluations e ON e.teacher_id=m.user_id
        AND e.evaluation_date BETWEEN s.start_date AND s.end_date
    ), development AS (
      SELECT DISTINCT e.id,e.status,e.approved_at,e.start_date
      FROM scope s
      JOIN members m ON m.scope_school_id=s.scope_school_id
      JOIN public.ee_support_plans e ON e.teacher_id=m.user_id
        AND e.start_date BETWEEN s.start_date AND s.end_date
    ), reports AS (
      SELECT 'preparation_report' AS source_type,
        count(*) FILTER (WHERE preparation_status IN ('approved','published')) AS confirmed_count,
        count(*) FILTER (WHERE preparation_status NOT IN ('approved','published')) AS review_count
      FROM prep
      UNION ALL
      SELECT 'weekly_plan_report',
        count(*) FILTER (WHERE confirmed IS TRUE),
        count(*) FILTER (WHERE item_published IS TRUE AND confirmed IS NOT TRUE)
      FROM weekly
      UNION ALL
      SELECT 'classroom_visit_report',
        count(*) FILTER (WHERE status='approved' AND approved_at IS NOT NULL),
        count(*) FILTER (WHERE status<>'approved' OR approved_at IS NULL)
      FROM visits
      UNION ALL
      SELECT 'professional_development_report',
        count(*) FILTER (WHERE status='completed' AND approved_at IS NOT NULL),
        count(*) FILTER (WHERE status IN ('active','draft') OR (status='completed' AND approved_at IS NULL))
      FROM development
    )
    SELECT jsonb_build_object(
      'version','V72-catalog-draft-1',
      'school_id',s.scope_school_id,
      'from',s.start_date,'to',s.end_date,
      'generated_at',now(),
      'sources',COALESCE((SELECT jsonb_agg(
        jsonb_build_object('source_type',r.source_type,
          'confirmed_count',r.confirmed_count,'review_count',r.review_count)
        ORDER BY r.source_type) FROM reports r),'[]'::jsonb)
    ) AS result
    FROM scope s
  ) catalog;
  IF v_catalog IS NULL THEN
    RAISE EXCEPTION 'School mapping unavailable' USING ERRCODE='42501';
  END IF;
  RETURN v_catalog;
END;
$function$;
REVOKE ALL ON FUNCTION sd_evidence_v72_private.report_catalog(uuid,date,date) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION sd_evidence_v72_private.report_catalog(uuid,date,date) TO authenticated;

-- The exposed RPC is SECURITY INVOKER; the private implementation performs the
-- existing school-specific authorization checks and returns aggregates only.
CREATE OR REPLACE FUNCTION public.sd_tamkeen_report_catalog_v72(
  p_sd_school_id uuid,p_from date,p_to date
) RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path TO ''
AS $function$
  SELECT sd_evidence_v72_private.report_catalog(p_sd_school_id,p_from,p_to);
$function$;
REVOKE ALL ON FUNCTION public.sd_tamkeen_report_catalog_v72(uuid,date,date) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.sd_tamkeen_report_catalog_v72(uuid,date,date) TO authenticated;
COMMIT;
