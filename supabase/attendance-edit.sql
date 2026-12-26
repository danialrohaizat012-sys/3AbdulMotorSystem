create or replace function public.am_attendance_view(p_action text,p jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid();boss boolean; first_day date:=date_trunc('month',coalesce((p->>'day')::date,(now() at time zone 'Asia/Kuala_Lumpur')::date))::date;
begin
 select role='owner' into boss from public.staff where id=u and enabled and not must_change_password;
 if boss is null then raise exception 'Akses ditolak.';end if;
 if p_action='site' and boss then perform private.am_location(p,true);
 elsif p_action<>'read' then raise exception 'Akses ditolak.';end if;
 return jsonb_build_object('cutoff',extract(epoch from (((now() at time zone 'Asia/Kuala_Lumpur')::date+time '09:31') at time zone 'Asia/Kuala_Lumpur')-now()),'ready',exists(select from private.am_site),
 'site',case when boss then (select to_jsonb(s) from private.am_site s) end,
 'logs',coalesce((select jsonb_agg(jsonb_build_object('person',t.person,'name',s.display_name,'day',t.workday,'start',t.arrived,'end',t.departed,'mine',t.person=u,'late',private.am_minutes_late(t.arrived),'reason',t.late_reason) order by t.arrived desc)
 from private.am_attendance t join public.staff s on s.id=t.person where (boss or t.person=u) and t.workday>=first_day and t.workday<first_day+interval '1 month'),'[]'));
end;$$;
revoke all on function public.am_attendance_view(text,jsonb) from public,anon;
grant execute on function public.am_attendance_view(text,jsonb) to authenticated;
create table private.am_clock_changes(
 changed_at timestamptz not null default now(),actor uuid not null,action text not null,
 previous_record jsonb not null,new_record jsonb
);
revoke all on private.am_clock_changes from public,anon,authenticated;
create function public.am_clock_change(op text, original jsonb, changes jsonb)
returns void language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid();who uuid:=(original->>'person')::uuid;
 oldrow private.am_attendance;updated private.am_attendance;d date; a timestamptz;b timestamptz;reason text;
begin
 if not exists(select from public.staff where id=u and enabled and role='owner' and not must_change_password)
 then raise exception 'Pemilik sahaja.';end if;
 perform pg_advisory_xact_lock(hashtext(who::text));
 select * into oldrow from private.am_attendance where person=who and workday=(original->>'day')::date for update;
 if not found or oldrow.arrived is distinct from (original->>'start')::timestamptz or oldrow.departed is distinct from (original->>'end')::timestamptz or oldrow.late_reason is distinct from original->>'reason'
 then raise exception 'Rekod sudah berubah. Muat semula dahulu.';end if;
 if op='remove' then
  delete from private.am_attendance where person=who and workday=oldrow.workday;
 elsif op='edit' then
  d:=(changes->>'day')::date;
  if d is null or not isfinite(d) or coalesce(changes->>'start','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' or coalesce(changes->>'end','') !~ '^(([01][0-9]|2[0-3]):[0-5][0-9])?$' then raise exception 'Semak tarikh dan masa.';end if;
  a:=(d+(changes->>'start')::time) at time zone 'Asia/Kuala_Lumpur';
  b:=(d+nullif(changes->>'end','')::time) at time zone 'Asia/Kuala_Lumpur';
  if date_trunc('minute',oldrow.arrived)=a then a:=oldrow.arrived;end if;
  if date_trunc('minute',oldrow.departed)=b then b:=oldrow.departed;end if;
  if a>now() or b>now() or b<a then raise exception 'Semak waktu masuk dan keluar. Masa akan datang tidak dibenarkan.';end if;
  if private.am_minutes_late(a)>0 then
   reason:=trim(changes->>'reason');
   if reason is null or reason !~ '[^[:space:]]' or length(reason)>300 then raise exception 'Isi sebab lewat.';end if;
  end if;
  update private.am_attendance set arrived=a,departed=b,workday=d,late_reason=reason where person=who and workday=oldrow.workday returning * into updated;
 else raise exception 'Tindakan tidak sah.';end if;
 delete from private.am_attempt where person=who;
 insert into private.am_clock_changes values(now(),u,op,to_jsonb(oldrow),case when op='edit' then to_jsonb(updated) end);
exception when unique_violation then raise exception 'Staf sudah mempunyai rekod pada tarikh ini.';
end;$$;
revoke all on function public.am_clock_change(text,jsonb,jsonb) from public,anon;
grant execute on function public.am_clock_change(text,jsonb,jsonb) to authenticated;
