-- DRAFT ONLY, for disposable LIVE staging. Never deploy to production in this task.
BEGIN;
CREATE SCHEMA IF NOT EXISTS tl_evidence_v72_private;
REVOKE ALL ON SCHEMA tl_evidence_v72_private FROM PUBLIC,anon,authenticated;
GRANT USAGE ON SCHEMA tl_evidence_v72_private TO service_role;
CREATE OR REPLACE FUNCTION tl_evidence_v72_private.supervision_report(
 p_platform_id uuid,p_external_school_id uuid,p_source_project text,p_from date,p_to date
) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO ''
AS $function$
DECLARE v_result jsonb;
BEGIN
 IF p_platform_id IS NULL OR p_external_school_id IS NULL OR p_source_project IS NULL
   OR p_from IS NULL OR p_to IS NULL OR p_to<p_from OR p_to-p_from>366
 THEN RAISE EXCEPTION 'Invalid scope' USING ERRCODE='22023'; END IF;
 SELECT v.result INTO v_result FROM (
WITH params AS (
 SELECT p_platform_id AS platform_id,p_external_school_id AS external_school_id,
        p_source_project AS source_project,p_from AS start_date,p_to AS end_date
), mapped AS (
 SELECT x.*,s.id AS live_school_id
 FROM params x
 JOIN tl.platforms p ON p.id=x.platform_id AND p.project_ref=x.source_project AND p.is_active
 JOIN tl.school_platforms m ON m.platform_id=p.id AND m.external_school_id=x.external_school_id::text AND m.is_active
 JOIN tl.schools s ON s.id=m.school_id AND s.is_active
 WHERE x.start_date IS NOT NULL AND x.end_date IS NOT NULL
   AND x.end_date>=x.start_date AND x.end_date-x.start_date<=366
), scope AS (
 SELECT * FROM mapped WHERE (SELECT count(*) FROM mapped)=1
), duties AS (
 SELECT DISTINCT d.id,d.status,
  (d.status='completed' AND d.completed_at IS NOT NULL
   AND r.submitted_at IS NOT NULL
   AND (d.completed_at AT TIME ZONE 'Asia/Riyadh')::date>=d.duty_date
   AND (r.submitted_at AT TIME ZONE 'Asia/Riyadh')::date>=d.duty_date
   AND d.completed_at<=now() AND r.submitted_at<=now()) AS confirmed
 FROM scope s
 JOIN tl.terms t ON t.school_id=s.live_school_id AND t.status IN ('published','archived')
 JOIN tl.daily_supervision_assignments d ON d.term_id=t.id
  AND d.duty_date BETWEEN t.start_date AND t.end_date
  AND d.duty_date BETWEEN s.start_date AND s.end_date
 LEFT JOIN tl.field_reports r ON r.duty_id=d.id
 WHERE d.status IN ('assigned','uncovered','completed')
), feature_counts AS (
 SELECT i.indicator_key,count(DISTINCT d.id) AS records_count
 FROM duties d JOIN tl.field_report_items i ON i.duty_id=d.id
 WHERE d.confirmed IS TRUE AND i.rating IN ('good','fair','poor')
 AND i.indicator_key IN ('clean_classrooms','clean_ground_corridors','clean_toilets','clean_stairs',
    'classroom_discipline','student_safety','electrical_safety','school_safety','school_facilities')
 GROUP BY i.indicator_key
)
SELECT jsonb_build_object('version','V72-supervision-draft-1','source_type','supervision_report',
 'external_school_id',s.external_school_id,'platform_id',s.platform_id,
 'from',s.start_date,'to',s.end_date,'generated_at',now(),
 'confirmed_count',(SELECT count(*) FROM duties WHERE confirmed IS TRUE),
 'review_count',(SELECT count(*) FROM duties WHERE confirmed IS NOT TRUE),
 'features',coalesce((SELECT jsonb_agg(jsonb_build_object('feature_key','supervision:'||indicator_key,
    'records_count',records_count) ORDER BY indicator_key) FROM feature_counts),'[]'::jsonb)) AS result
FROM scope s
 ) v;
 IF v_result IS NULL THEN RAISE EXCEPTION 'School mapping unavailable' USING ERRCODE='42501'; END IF;
 RETURN v_result;
END;
$function$;
REVOKE ALL ON FUNCTION tl_evidence_v72_private.supervision_report(uuid,uuid,text,date,date) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION tl_evidence_v72_private.supervision_report(uuid,uuid,text,date,date) TO service_role;
CREATE OR REPLACE FUNCTION public.tl_evidence_supervision_v72(
 p_platform_id uuid,p_external_school_id uuid,p_source_project text,p_from date,p_to date
) RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path TO ''
AS $function$
 SELECT tl_evidence_v72_private.supervision_report(p_platform_id,p_external_school_id,p_source_project,p_from,p_to);
$function$;
REVOKE ALL ON FUNCTION public.tl_evidence_supervision_v72(uuid,uuid,text,date,date) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.tl_evidence_supervision_v72(uuid,uuid,text,date,date) TO service_role;
COMMIT;
