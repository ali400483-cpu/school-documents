-- DRAFT ONLY: validate in disposable staging, never apply directly to production.
BEGIN;
CREATE OR REPLACE FUNCTION sd_evidence_v72_private.report_features(
 p_sd_school_id uuid,p_from date,p_to date
) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO ''
AS $function$
DECLARE v_catalog jsonb; v_features jsonb;
BEGIN
 -- Re-use the existing protected scoped authorization and period checks.
 v_catalog:=sd_evidence_v72_private.report_catalog(p_sd_school_id,p_from,p_to);
 SELECT f.features INTO v_features FROM (
   WITH params AS (
    SELECT p_sd_school_id AS scope_school_id,p_from AS start_date,p_to AS end_date
   ), scope AS (
    SELECT p.*,b.tamkeen_school_id FROM params p JOIN public.sd_schools s ON s.id=p.scope_school_id AND s.is_active
    JOIN public.sd_tamkeen_bridge_schools_v684 b ON b.sd_school_id=s.id AND b.is_active
   ), members AS (
    SELECT DISTINCT s.scope_school_id,m.user_id
    FROM scope s JOIN public.t360_school_memberships m ON m.school_id=s.tamkeen_school_id AND m.is_active
    JOIN public.t360_members t ON t.user_id=m.user_id AND t.is_active
    WHERE NOT EXISTS(SELECT 1 FROM public.t360_school_memberships other WHERE other.user_id=m.user_id
      AND other.school_id<>m.school_id AND other.is_active)
   ), prep_scope AS (
    SELECT DISTINCT p.preparation_id,p.teacher_id,p.subject_id,p.lesson_date,p.preparation_status
    FROM scope s JOIN public.t360_live_preparations_v180 p ON p.school_id=s.tamkeen_school_id AND p.match_count=1
    AND p.lesson_date BETWEEN s.start_date AND s.end_date
   ), prep_fields AS (
    SELECT 'preparation_report'::text AS source_type,'prep:'||v.key AS feature_key,v.label,'documented_field'::text AS basis,
      count(DISTINCT p.preparation_id)::bigint AS records_count
    FROM prep_scope p JOIN public.t360_preparations d ON d.id=p.preparation_id AND d.teacher_id=p.teacher_id
     AND d.subject_id=p.subject_id AND d.lesson_date=p.lesson_date AND d.status=p.preparation_status
    CROSS JOIN LATERAL (VALUES
     ('objectives','أهداف التعلم',d.objectives),('strategies','استراتيجيات التدريس',d.strategies),
     ('teaching_aids','وسائل التعليم',d.teaching_aids),('procedures','إجراءات التدريس',d.procedures),
     ('activities','الأنشطة التعليمية',d.activities),('assessment','أساليب التقويم',d.assessment),
     ('differentiation','مراعاة الفروق الفردية',d.differentiation),('tasks','المهام الأدائية',d.performance_tasks),
     ('family','توجيهات الأسرة',d.family_guidance),('homework','الواجبات',d.homework)
    ) v(key,label,body)
    WHERE p.preparation_status IN ('approved','published') AND length(trim(coalesce(v.body,'')))>0
    GROUP BY v.key,v.label
   ), weekly_fields AS (
    SELECT 'weekly_plan_report'::text AS source_type,'weekly:'||v.key AS feature_key,v.label,'published_field'::text AS basis,
      count(DISTINCT w.id)::bigint AS records_count
    FROM prep_scope p JOIN public.t360_weekly_plan_items w ON w.preparation_id=p.preparation_id
     AND w.teacher_id=p.teacher_id AND w.subject_id=p.subject_id AND w.lesson_date=p.lesson_date
    JOIN public.t360_weekly_plans wp ON wp.id=w.weekly_plan_id
    CROSS JOIN LATERAL (VALUES ('homework','الواجبات المنشورة',w.homework),
     ('tasks','المهام الأدائية المنشورة',w.performance_tasks),('family','توجيهات الأسرة المنشورة',w.family_guidance)) v(key,label,body)
    WHERE w.is_published IS TRUE AND w.published_at IS NOT NULL AND wp.status='published' AND wp.published_at IS NOT NULL
    AND length(trim(coalesce(v.body,'')))>0 GROUP BY v.key,v.label
   ), observed AS (
    SELECT 'classroom_visit_report'::text AS source_type,'observed:'||i.id::text AS feature_key,
     left(trim(i.title),200) AS label,'observed_indicator'::text AS basis,count(DISTINCT e.id)::bigint AS records_count
    FROM scope s JOIN members m ON m.scope_school_id=s.scope_school_id
    JOIN public.ee_evaluations e ON e.teacher_id=m.user_id AND e.evaluation_date BETWEEN s.start_date AND s.end_date
    JOIN public.ee_ratings r ON r.evaluation_id=e.id AND r.not_observed IS FALSE AND r.score IS NOT NULL
    JOIN public.ee_indicators i ON i.id=r.indicator_id AND i.is_active
    WHERE e.status='approved' AND e.approved_at IS NOT NULL AND length(trim(coalesce(i.title,'')))>0
    GROUP BY i.id,i.title
   ), development AS (
    SELECT 'professional_development_report'::text AS source_type,'support:'||i.id::text AS feature_key,
     left(trim(i.title),200) AS label,'completed_support_action'::text AS basis,count(DISTINCT e.id)::bigint AS records_count
    FROM scope s JOIN members m ON m.scope_school_id=s.scope_school_id
    JOIN public.ee_support_plans e ON e.teacher_id=m.user_id AND e.start_date BETWEEN s.start_date AND s.end_date
    JOIN public.ee_support_targets t ON t.plan_id=e.id
    JOIN public.ee_indicators i ON i.id=t.indicator_id AND i.is_active
    JOIN public.ee_support_actions a ON a.target_id=t.id AND a.status='completed' AND a.completed_at IS NOT NULL
    WHERE e.status='completed' AND e.approved_at IS NOT NULL AND e.completed_at IS NOT NULL AND length(trim(coalesce(i.title,'')))>0
    GROUP BY i.id,i.title
   ), features AS (
    SELECT * FROM prep_fields UNION ALL SELECT * FROM weekly_fields UNION ALL SELECT * FROM observed UNION ALL SELECT * FROM development
   )
   SELECT coalesce(jsonb_agg(jsonb_build_object('source_type',source_type,'feature_key',feature_key,'label',label,
    'basis',basis,'records_count',records_count) ORDER BY source_type,feature_key),'[]'::jsonb) AS features
   FROM features
 ) f;
 RETURN jsonb_build_object('version','V72-features-draft-1','catalog',v_catalog,'features',v_features);
END;
$function$;
REVOKE ALL ON FUNCTION sd_evidence_v72_private.report_features(uuid,date,date) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION sd_evidence_v72_private.report_features(uuid,date,date) TO authenticated;
CREATE OR REPLACE FUNCTION public.sd_tamkeen_report_features_v72(p_sd_school_id uuid,p_from date,p_to date)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path TO ''
AS $function$ SELECT sd_evidence_v72_private.report_features(p_sd_school_id,p_from,p_to); $function$;
REVOKE ALL ON FUNCTION public.sd_tamkeen_report_features_v72(uuid,date,date) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.sd_tamkeen_report_features_v72(uuid,date,date) TO authenticated;
COMMIT;
