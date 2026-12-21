-- Citas Arce: tablas, reglas y permisos.
-- El público no puede leer ni escribir ninguna tabla: solo usa las dos funciones del final.

create table public.appointments (
  id uuid primary key default gen_random_uuid(),
  treatment text not null check (treatment in ('Revisión', 'Limpieza', 'Empaste')),
  dentist text not null check (dentist in ('Dra. Arce', 'Dr. Pablo', 'Dra. Nuria')),
  appointment_date date not null
    constraint appointments_weekday check (extract(isodow from appointment_date) between 1 and 5),
  start_time time not null
    constraint appointments_opening_hours check (
      ((start_time >= '09:00' and start_time < '14:00') or (start_time >= '16:00' and start_time < '20:00'))
      and extract(minute from start_time) in (0, 30)
      and extract(second from start_time) = 0
    ),
  patient_name text not null
    constraint appointments_name check (patient_name = btrim(patient_name) and char_length(patient_name) between 2 and 100),
  phone text not null
    constraint appointments_phone check (phone ~ '^\+?[0-9]{9,15}$'),
  email text not null
    constraint appointments_email check (char_length(email) <= 254 and email ~ '^[^\s@]+@[^\s@]+\.[^\s@]+$'),
  created_at timestamptz not null default now(),
  constraint appointments_one_per_slot unique (dentist, appointment_date, start_time)
);

create index appointments_by_day on public.appointments (appointment_date, start_time);

create table public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null check (role in ('staff')),
  created_at timestamptz not null default now(),
  unique (user_id, role)
);

alter table public.appointments enable row level security;
alter table public.user_roles enable row level security;

revoke all on public.appointments, public.user_roles from public, anon, authenticated;
grant select on public.appointments, public.user_roles to authenticated;

create policy "Cada usuario ve su propio rol" on public.user_roles
  for select to authenticated
  using (user_id = (select auth.uid()));

create policy "Solo el personal ve las citas" on public.appointments
  for select to authenticated
  using (exists (
    select 1 from public.user_roles r
    where r.user_id = (select auth.uid()) and r.role = 'staff'
  ));

-- Horas ocupadas de un dentista en un día. No devuelve ningún dato de pacientes.
create function public.get_busy_slots(p_dentist text, p_date date)
returns setof time
language sql stable security definer set search_path = ''
as $$
  select a.start_time from public.appointments a
  where a.dentist = p_dentist and a.appointment_date = p_date
  order by a.start_time;
$$;

-- Única vía para pedir cita. Los errores llevan un código que la app traduce.
create function public.book_appointment(
  p_treatment text, p_dentist text, p_date date, p_time time,
  p_name text, p_phone text, p_email text
) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_now timestamp := now() at time zone 'Europe/Madrid';
begin
  if p_date + p_time <= v_now or p_date > v_now::date + 60 then
    raise exception 'DATE_NOT_AVAILABLE';
  end if;

  insert into public.appointments
    (treatment, dentist, appointment_date, start_time, patient_name, phone, email)
  values
    (p_treatment, p_dentist, p_date, p_time, btrim(p_name),
     regexp_replace(p_phone, '[\s().-]', '', 'g'), lower(btrim(p_email)));
exception
  when unique_violation then raise exception 'SLOT_TAKEN';
  when not_null_violation or check_violation then raise exception 'INVALID_DATA';
end;
$$;

revoke all on function public.get_busy_slots(text, date) from public;
revoke all on function public.book_appointment(text, text, date, time, text, text, text) from public;
grant execute on function public.get_busy_slots(text, date) to anon, authenticated;
grant execute on function public.book_appointment(text, text, date, time, text, text, text) to anon, authenticated;
