begin;
create table if not exists public.joy_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 80),
  phone text not null check (phone ~ '^[0-9]{10}$'),
  address text not null check (length(trim(address)) between 5 and 350),
  distance_km numeric not null check (distance_km >= 0 and distance_km <= 999 and distance_km=round(distance_km,1))
);
create table if not exists public.joy_orders (
  id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade,
  request_key uuid not null, created_at timestamptz not null default now(),
  plan text not null, schedule jsonb not null, slot text not null, extras jsonb not null,
  contact jsonb not null, base_rupees integer not null, extras_rupees integer not null,
  delivery_rupees integer not null, total_rupees integer not null, unique(user_id,request_key)
);
create table if not exists public.joy_delivery_quotes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  address text not null, meters integer not null check (meters between 0 and 999000),
  created_at timestamptz not null default now()
);
alter table public.joy_delivery_quotes enable row level security;
revoke all on public.joy_delivery_quotes from public,anon,authenticated;
grant select,insert on public.joy_delivery_quotes to service_role;
alter table public.joy_profiles enable row level security;
alter table public.joy_orders enable row level security;
revoke all on public.joy_profiles, public.joy_orders from public,anon,authenticated;
grant select,insert,update on public.joy_profiles to authenticated;
grant select on public.joy_orders to authenticated;
drop policy if exists joy_profile_owner on public.joy_profiles;
create policy joy_profile_owner on public.joy_profiles to authenticated
using (user_id=(select auth.uid())) with check (user_id=(select auth.uid()));
drop policy if exists joy_order_owner on public.joy_orders;
create policy joy_order_owner on public.joy_orders for select to authenticated using (user_id=(select auth.uid()));

-- Order amounts are calculated here; the customer never supplies the price.
create or replace function public.joy_preorder_v2(p_request uuid,p_plan text,p_schedule jsonb,p_slot text,p_extras jsonb,p_contact jsonb)
returns public.joy_orders language plpgsql security definer set search_path='' as $$
declare
  uid uuid := auth.uid(); result public.joy_orders; days int; rate int; d date; expected date;
  local_now timestamp := now() at time zone 'Asia/Kolkata'; item jsonb; extra record;
  prices jsonb := '{"chapati":8,"rice":12,"dal":18,"sambar":15,"aloo":20,"poriyal":20,"curd":15,"salad":10,"pickle":5,"sweet":12}';
  extra_cost int := 0; fee int; km numeric; customer text; mobile text; destination text; profile_snapshot jsonb;
begin
  if uid is null then raise exception 'Please sign in.'; end if;
  if p_request is null then raise exception 'Missing order reference.'; end if;
  perform pg_advisory_xact_lock(hashtextextended(uid::text||p_request::text,0));
  select * into result from public.joy_orders where user_id=uid and request_key=p_request;
  if found then return result; end if;
  case p_plan when 'daily' then days:=1; rate:=159; when 'weekly' then days:=7; rate:=151;
    when 'monthly' then days:=30; rate:=143; else raise exception 'Choose a valid plan.'; end case;
  if jsonb_typeof(p_schedule) is distinct from 'array' or jsonb_array_length(p_schedule)<>days then raise exception 'Check the lunch schedule.'; end if;
  if p_slot is null or p_slot not in ('12:00','12:30','13:00','13:30') then raise exception 'Choose a delivery slot.'; end if;
  for item in select value from jsonb_array_elements(p_schedule) loop
    if coalesce(item->>'meal','') not in ('north','south') or coalesce(item->>'date','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then raise exception 'Invalid meal or date.'; end if;
    d:=(item->>'date')::date;
    if (d+p_slot::time)<=local_now then raise exception 'Choose an upcoming delivery slot.'; end if;
    if expected is not null and expected<>d then raise exception 'Use consecutive calendar days.'; end if;
    expected:=d+1;
  end loop;
  if jsonb_typeof(p_extras) is distinct from 'object' then raise exception 'Invalid extras.'; end if;
  for extra in select * from jsonb_each_text(p_extras) loop
    if not (prices ? extra.key) or coalesce(extra.value,'') !~ '^[1-9]$' then raise exception 'Invalid extra portion.'; end if;
    extra_cost:=extra_cost+(prices->>extra.key)::int*extra.value::int;
  end loop;
  customer:=trim(p_contact->>'name'); mobile:=trim(p_contact->>'phone'); destination:=trim(p_contact->>'address');
  select round(q.meters/1000.0,1) into km from public.joy_delivery_quotes q
    where q.id=(p_contact->>'quote_id')::uuid and q.user_id=uid
      and q.address=destination and q.created_at > now()-interval '30 minutes';
  if km is null then raise exception 'Check the delivery fee again for this address.'; end if;
  profile_snapshot:=jsonb_build_object('name',customer,'phone',mobile,'address',destination,'distance_km',km);
  insert into public.joy_profiles(user_id,name,phone,address,distance_km) values(uid,customer,mobile,destination,km)
  on conflict(user_id) do update set name=excluded.name,phone=excluded.phone,address=excluded.address,distance_km=excluded.distance_km;
  fee:=round(greatest(0,km-3)*40)::int;
  insert into public.joy_orders(user_id,request_key,plan,schedule,slot,extras,contact,base_rupees,extras_rupees,delivery_rupees,total_rupees)
    values(uid,p_request,p_plan,p_schedule,p_slot,p_extras,profile_snapshot,days*rate,days*extra_cost,days*fee,days*(rate+extra_cost+fee))
    returning * into result;
  return result;
end $$;
revoke all on function public.joy_preorder_v2(uuid,text,jsonb,text,jsonb,jsonb) from public,anon;
grant execute on function public.joy_preorder_v2(uuid,text,jsonb,text,jsonb,jsonb) to authenticated;

-- A previously opened app can still retrieve its confirmed order after an upgrade.
create or replace function public.joy_preorder(p_request uuid,p_plan text,p_schedule jsonb,p_slot text,p_extras jsonb,p_contact jsonb)
returns public.joy_orders language plpgsql security invoker set search_path='' as $$
declare prior public.joy_orders;
begin
  select * into prior from public.joy_orders where user_id=auth.uid() and request_key=p_request;
  if found then return prior; end if;
  raise exception 'Lunch plans have changed. Refresh the app to see current prices.';
end $$;
revoke all on function public.joy_preorder(uuid,text,jsonb,text,jsonb,jsonb) from public,anon;
grant execute on function public.joy_preorder(uuid,text,jsonb,text,jsonb,jsonb) to authenticated;

create table if not exists public.joy_feedback (
  id uuid primary key,
  created_at timestamptz not null default now(),
  user_id uuid references auth.users(id) on delete set null,
  kind text not null check (kind in ('Suggestion','Comment','Feedback')),
  message text not null check (length(trim(message)) between 1 and 2000)
);
alter table public.joy_feedback enable row level security;
revoke all on public.joy_feedback from public,anon,authenticated;

-- Guests and customers may leave feedback. Only the owner dashboard can read it.
create or replace function public.joy_submit_feedback(p_request uuid, p_kind text, p_message text)
returns void language sql security definer set search_path='' as $$
  insert into public.joy_feedback(id,user_id,kind,message)
  values(p_request,auth.uid(),p_kind,trim(p_message))
  on conflict (id) do nothing;
$$;
revoke all on function public.joy_submit_feedback(uuid,text,text) from public;
grant execute on function public.joy_submit_feedback(uuid,text,text) to anon,authenticated;
commit;
