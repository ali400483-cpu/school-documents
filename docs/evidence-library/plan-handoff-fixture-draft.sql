\set ON_ERROR_STOP on
-- Disposable fixture only. Separate reverse projection; never changes a plan
-- program, its attachments, completion status, task approval, or score.
BEGIN;
DO $$ BEGIN IF current_database()<>'fixture_library_v72' THEN RAISE EXCEPTION 'fixture only'; END IF; END $$;
CREATE SCHEMA sd_library_plan_fixture_private;
REVOKE ALL ON SCHEMA sd_library_plan_fixture_private FROM PUBLIC,anon,authenticated;
CREATE TABLE sd_library_plan_fixture_private.handoffs (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 school_id uuid NOT NULL, plan_school_id uuid NOT NULL, program_link_id uuid NOT NULL, program_id uuid NOT NULL, element_id uuid NOT NULL,
 reference_fingerprint text NOT NULL, source_kind text NOT NULL CHECK(source_kind IN ('documents','tamkeen')),
 source_id uuid NOT NULL, source_revision text NOT NULL, title text NOT NULL, evidence_kind text NOT NULL,
 approved_by uuid NOT NULL, approved_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(school_id,program_link_id,source_kind,source_id,source_revision,reference_fingerprint)
);
REVOKE ALL ON sd_library_plan_fixture_private.handoffs FROM PUBLIC,anon,authenticated;

-- Resolve the approved program relation, not a same-school/same-title guess.
CREATE FUNCTION sd_library_plan_fixture_private.resolve_link(p_school uuid,p_link uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE r record; s jsonb;
BEGIN
 IF auth.uid() IS NULL OR NOT coalesce(public.sd_can_manage_school(p_school),false) THEN
  RAISE EXCEPTION 'Access denied' USING ERRCODE='42501'; END IF;
 SELECT l.element_id,l.program_id,b.plan_school_id INTO r
 FROM public.sd_plan_program_links_v67 l JOIN public.sd_plan_bridge_schools_v65 b ON b.sd_school_id=l.sd_school_id
 JOIN public.operational_plan p ON p.id=l.program_id AND p.school_id=b.plan_school_id
 WHERE l.id=p_link AND l.sd_school_id=p_school AND l.status='approved';
 IF NOT FOUND THEN RAISE EXCEPTION 'Approved program link required' USING ERRCODE='22023'; END IF;
 s:=sd_library_review_draft_private.resolve_reference(p_school,r.element_id);
 IF s->>'plan_scope_status' IS DISTINCT FROM 'authorized_candidate_only' THEN
  RAISE EXCEPTION 'Plan scope denied' USING ERRCODE='42501'; END IF;
 IF s->>'has_official_details' IS DISTINCT FROM 'true' THEN
  RAISE EXCEPTION 'Official details required' USING ERRCODE='22023'; END IF;
 RETURN jsonb_build_object('school_id',p_school,'element_id',r.element_id,'program_id',r.program_id,
  'program_link_id',p_link,'plan_school_id',r.plan_school_id,'reference_fingerprint',s->>'current_fingerprint');
END $$;
-- No document bytes, URL, score, review notes, or raw snapshot leaves this helper.
-- For documents the revision binds metadata/hash when available, not immutable bytes.
-- Legacy Tamkeen requires an actual approved ethics snapshot and active source.
CREATE FUNCTION sd_library_plan_fixture_private.source_state(p_school uuid,p_element uuid,p_kind text,p_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE r record; v jsonb;
BEGIN
 IF p_kind='documents' THEN
  SELECT e.title,e.url,e.file_path,e.file_type,e.file_name,e.file_size,e.description,e.external_content_sha256,e.updated_at
  INTO r FROM public.sd_evidence e WHERE e.id=p_id AND e.school_id=p_school AND e.element_id=p_element
    AND nullif(btrim(e.title),'') IS NOT NULL AND (nullif(btrim(e.url),'') IS NOT NULL OR nullif(btrim(e.file_path),'') IS NOT NULL);
  IF NOT FOUND THEN RETURN NULL; END IF;
  v:=jsonb_build_object('title',r.title,'evidence_kind','document_reviewed','source_revision',
   encode(sha256(convert_to(to_jsonb(r)::text,'UTF8')),'hex'));
 ELSIF p_kind='tamkeen' THEN
  SELECT l.evidence_title AS title,l.evidence_kind,l.source_id,l.source_type,l.approved_snapshot,l.reviewed_by,l.reviewed_at,l.updated_at
  INTO r FROM public.sd_tamkeen_evidence_links_v684 l
  JOIN public.sd_tamkeen_live_sources_v685 s ON s.id=l.source_id AND s.sd_school_id=l.sd_school_id AND s.source_type=l.source_type AND s.is_active
  WHERE l.id=p_id AND l.sd_school_id=p_school AND l.element_id=p_element AND l.status='approved'
    AND l.source_type='ethics_report' AND l.reviewed_by IS NOT NULL AND l.reviewed_at IS NOT NULL
    AND l.approved_snapshot IS NOT NULL AND jsonb_typeof(l.approved_snapshot)='object'
    AND l.approved_snapshot<>'{}'::jsonb AND nullif(btrim(l.evidence_title),'') IS NOT NULL
    AND l.evidence_kind IN ('primary','supporting');
  IF NOT FOUND THEN RETURN NULL; END IF;
  v:=jsonb_build_object('title',r.title,'evidence_kind',r.evidence_kind,'source_revision',
   encode(sha256(convert_to(to_jsonb(r)::text,'UTF8')),'hex'));
 ELSE RETURN NULL;
 END IF;
 RETURN v;
END $$;

CREATE FUNCTION public.sd_library_plan_candidate_v72_fixture(p_school uuid,p_link uuid,p_kind text,p_source uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE s jsonb; e jsonb;
BEGIN
 s:=sd_library_plan_fixture_private.resolve_link(p_school,p_link);
 e:=sd_library_plan_fixture_private.source_state(p_school,(s->>'element_id')::uuid,p_kind,p_source);
 IF e IS NULL THEN RAISE EXCEPTION 'Evidence not available for this program' USING ERRCODE='22023'; END IF;
 RETURN s||e||jsonb_build_object('source_kind',p_kind,'source_id',p_source,'requires_explicit_review',true,'counts_as_evidence',false);
END $$;

-- This is the explicit school administrator's approval to show a selected
-- evidence item in the selected program. No bulk program guesses, public
-- publication, evaluation or source edits. Expected revisions bind the review.
CREATE FUNCTION public.sd_library_plan_attach_v72_fixture(p_school uuid,p_link uuid,p_kind text,p_source uuid,p_revision text,p_reference text,p_confirm boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE c jsonb; n integer;
BEGIN
 IF p_confirm IS DISTINCT FROM true THEN RAISE EXCEPTION 'Explicit review required' USING ERRCODE='22023'; END IF;
 c:=public.sd_library_plan_candidate_v72_fixture(p_school,p_link,p_kind,p_source);
 IF c->>'source_revision' IS DISTINCT FROM p_revision OR c->>'reference_fingerprint' IS DISTINCT FROM p_reference THEN
  RAISE EXCEPTION 'Evidence or reference changed; review again' USING ERRCODE='22023'; END IF;
 INSERT INTO sd_library_plan_fixture_private.handoffs(school_id,plan_school_id,program_link_id,program_id,element_id,reference_fingerprint,
  source_kind,source_id,source_revision,title,evidence_kind,approved_by)
 VALUES(p_school,(c->>'plan_school_id')::uuid,p_link,(c->>'program_id')::uuid,(c->>'element_id')::uuid,p_reference,
  p_kind,p_source,p_revision,c->>'title',c->>'evidence_kind',auth.uid())
 ON CONFLICT(school_id,program_link_id,source_kind,source_id,source_revision,reference_fingerprint) DO NOTHING;
 GET DIAGNOSTICS n=ROW_COUNT;
 RETURN jsonb_build_object('inserted',n,'program_changed',false,'publication_changed',false,'reviewed_for_plan',true);
END $$;

-- Read-only projection. Only current same-school, explicitly selected
-- approvals are visible; edited/deleted/revoked sources are not silently reused.
-- Historical receipts remain stored. There is no effect on program evaluation.
CREATE FUNCTION public.sd_library_plan_evidence_v72_fixture(p_school uuid,p_link uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE c jsonb; result jsonb;
BEGIN
 c:=sd_library_plan_fixture_private.resolve_link(p_school,p_link);
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',h.id,'title',h.title,'source_kind',h.source_kind,'source_id',h.source_id,
  'evidence_kind',h.evidence_kind,'approved_at',h.approved_at) ORDER BY h.approved_at,h.id),'[]'::jsonb)
 INTO result FROM sd_library_plan_fixture_private.handoffs h
 WHERE h.school_id=p_school AND h.program_link_id=p_link AND h.plan_school_id=(c->>'plan_school_id')::uuid
  AND h.program_id=(c->>'program_id')::uuid AND h.element_id=(c->>'element_id')::uuid
  AND h.reference_fingerprint=c->>'reference_fingerprint'
  AND (sd_library_plan_fixture_private.source_state(h.school_id,h.element_id,h.source_kind,h.source_id)->>'source_revision')=h.source_revision;
 RETURN jsonb_build_object('version','V72-plan-handoff-fixture-1','school_id',p_school,'program_link_id',p_link,
  'program_id',c->>'program_id','element_id',c->>'element_id','evidence',result);
END $$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA sd_library_plan_fixture_private FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.sd_library_plan_candidate_v72_fixture(uuid,uuid,text,uuid) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.sd_library_plan_attach_v72_fixture(uuid,uuid,text,uuid,text,text,boolean) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.sd_library_plan_evidence_v72_fixture(uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.sd_library_plan_candidate_v72_fixture(uuid,uuid,text,uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.sd_library_plan_attach_v72_fixture(uuid,uuid,text,uuid,text,text,boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.sd_library_plan_evidence_v72_fixture(uuid,uuid) TO authenticated;
COMMIT;
