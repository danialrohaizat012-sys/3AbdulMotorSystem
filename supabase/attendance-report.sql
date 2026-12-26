create function public.am_owner_attendance(p_month date) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare first_day date:=date_trunc('month',p_month)::date;
begin
 if not exists(select from public.staff where id=auth.uid() and role='owner' and enabled and not must_change_password)
 then raise exception 'Pemilik sahaja';end if;
 return (select coalesce(jsonb_agg(jsonb_build_object('id',s.id,'name',s.display_name,'active',s.enabled,'days',coalesce(a.days,'[]')) order by s.display_name,s.id),'[]')
 from public.staff s left join lateral (
 select jsonb_agg(jsonb_build_object('date',workday,'start',to_char(arrived at time zone 'Asia/Kuala_Lumpur','HH24:MI'),
 'end',to_char(departed at time zone 'Asia/Kuala_Lumpur','HH24:MI'),
 'minutes',floor(extract(epoch from departed-arrived)/60)) order by workday desc) days
 from private.am_attendance where person=s.id and workday>=first_day and workday<first_day+interval '1 month'
 ) a on true where (s.enabled and s.role<>'owner') or a.days is not null);
end;$$;
revoke all on function public.am_owner_attendance(date) from public,anon;
grant execute on function public.am_owner_attendance(date) to authenticated;
