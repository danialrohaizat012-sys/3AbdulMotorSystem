create or replace function private.am_leave_cycle(j date,d date) returns table(first_day date,last_day date,quota int) language sql immutable set search_path='' as $$
 with diff as (select extract(year from d)::int-extract(year from j)::int n),
 years as (select n-((j+make_interval(years=>n))::date>d)::int y from diff)
 select (j+make_interval(years=>y))::date,(j+make_interval(years=>y+1))::date-1,
 case when y<0 then 0 when y<2 then 8 when y<5 then 12 else 16 end from years
$$;

