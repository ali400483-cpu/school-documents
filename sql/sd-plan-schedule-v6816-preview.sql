-- Draft only. Do not apply before reviewing and testing with two authorized school accounts.
-- Separate schedule from evidence quality. No change to existing tables or RPCs.
begin;
create or replace function public.sd_plan_schedule_v6816(p_sd_school_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_plan_id uuid;
  v_programs jsonb;
begin
  if auth.uid() is null
    or not coalesce(public.sd_can_manage_school(p_sd_school_id),false)
    or not coalesce(public.sd_plan_bridge_allowed_v65(p_sd_school_id),false) then
    return jsonb_build_object('allowed',false);
  end if;
  select b.plan_school_id into v_plan_id
    from public.sd_plan_bridge_schools_v65 b
    where b.sd_school_id=p_sd_school_id;
  if not found then return jsonb_build_object('allowed',false); end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'program_id',p.id,
    'start_date',nullif(trim(p.details::jsonb->>'من تاريخ'),''),
    'end_date',nullif(trim(p.details::jsonb->>'إلى تاريخ'),'')
  ) order by p.id),'[]'::jsonb)
  into v_programs
  from public.operational_plan p
  where p.school_id=v_plan_id;
  return jsonb_build_object('allowed',true,'programs',v_programs);
end;
$function$;
revoke all on function public.sd_plan_schedule_v6816(uuid) from public,anon;
grant execute on function public.sd_plan_schedule_v6816(uuid) to authenticated;
commit;
