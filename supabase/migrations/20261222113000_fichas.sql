-- Fase 1: ficha del paciente.
-- La ficha solo se lee con open_patient_record(), que deja constancia de quién la abre.
-- Por eso el personal no tiene permiso directo sobre tratamientos, notas ni accesos.

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

alter table public.user_roles add column display_name text
  constraint user_roles_display_name check (char_length(display_name) between 2 and 60);

create table public.patients (
  id uuid primary key default gen_random_uuid(),
  full_name text not null
    constraint patients_name check (full_name = btrim(full_name) and char_length(full_name) between 2 and 100),
  phone text not null constraint patients_phone check (phone ~ '^\+?[0-9]{9,15}$'),
  email text not null
    constraint patients_email check (char_length(email) <= 254 and email ~ '^[^\s@]+@[^\s@]+\.[^\s@]+$'),
  -- Una familia puede compartir teléfono: la ficha se reconoce por teléfono y nombre.
  phone_key text generated always as (regexp_replace(phone, '^(\+|00)34', '')) stored,
  name_key text generated always as
    (translate(lower(regexp_replace(full_name, '\s+', ' ', 'g')), 'áéíóúü', 'aeiouu')) stored,
  created_at timestamptz not null default now(),
  constraint patients_unique unique (phone_key, name_key)
);

insert into public.patients (full_name, phone, email)
select patient_name, phone, email from public.appointments order by created_at desc
on conflict do nothing;

alter table public.appointments
  add column patient_id uuid references public.patients (id),
  add column patient_comment text
    constraint appointments_comment check (char_length(patient_comment) between 1 and 500),
  add column instructions text
    constraint appointments_instructions check (char_length(instructions) between 1 and 1000);

update public.appointments a set patient_id = p.id
from public.patients p
where p.phone_key = regexp_replace(a.phone, '^(\+|00)34', '')
  and p.name_key = translate(lower(regexp_replace(a.patient_name, '\s+', ' ', 'g')), 'áéíóúü', 'aeiouu');

alter table public.appointments alter column patient_id set not null;
create index appointments_by_patient on public.appointments (patient_id);

create table public.patient_treatments (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.patients (id),
  description text not null check (char_length(description) between 2 and 200),
  tooth text check (char_length(tooth) between 1 and 40),
  dentist text not null check (dentist in ('Dra. Arce', 'Dr. Pablo', 'Dra. Nuria')),
  status text not null check (status in ('pendiente', 'realizado')),
  -- Pendiente: fecha recomendada, si la hay. Realizado: fecha en que se hizo.
  treatment_date date,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null,
  constraint patient_treatments_done_date check (status = 'pendiente' or treatment_date is not null)
);
create index patient_treatments_by_patient on public.patient_treatments (patient_id);

create table public.patient_notes (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.patients (id),
  body text not null check (char_length(body) between 1 and 4000),
  author_name text not null,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users (id) on delete set null
);
create index patient_notes_by_patient on public.patient_notes (patient_id);

create table public.record_accesses (
  id bigint generated always as identity primary key,
  patient_id uuid not null references public.patients (id),
  user_id uuid references auth.users (id) on delete set null,
  user_name text not null,
  accessed_at timestamptz not null default now()
);
create index record_accesses_by_patient on public.record_accesses (patient_id, accessed_at desc);

alter table public.patients enable row level security;
alter table public.patient_treatments enable row level security;
alter table public.patient_notes enable row level security;
alter table public.record_accesses enable row level security;

revoke all on public.patients, public.patient_treatments, public.patient_notes, public.record_accesses
  from public, anon, authenticated;

-- Devuelve el nombre de quien tiene la sesión iniciada, o falla si no es personal.
create function private.require_staff() returns text
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_name text;
begin
  select coalesce(r.display_name, u.email) into v_name
  from public.user_roles r join auth.users u on u.id = r.user_id
  where r.user_id = auth.uid() and r.role = 'staff';
  if v_name is null then
    raise exception 'NOT_ALLOWED' using errcode = '42501';
  end if;
  return v_name;
end;
$$;

-- Lista de pacientes: solo contacto y próxima cita, nada clínico.
create function public.search_patients(p_query text default '')
returns table (id uuid, full_name text, phone text, next_date date, next_time time)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_name text := translate(lower(btrim(regexp_replace(coalesce(p_query, ''), '\s+', ' ', 'g'))), 'áéíóúü', 'aeiouu');
  v_digits text := regexp_replace(coalesce(p_query, ''), '\D', '', 'g');
  v_now timestamp := now() at time zone 'Europe/Madrid';
begin
  perform private.require_staff();
  return query
    select p.id, p.full_name, p.phone, n.appointment_date, n.start_time
    from public.patients p
    left join lateral (
      select a.appointment_date, a.start_time from public.appointments a
      where a.patient_id = p.id and a.appointment_date + a.start_time > v_now
      order by a.appointment_date, a.start_time limit 1
    ) n on true
    where v_name = ''
       or strpos(p.name_key, v_name) > 0
       or (length(v_digits) >= 3 and strpos(p.phone, v_digits) > 0)
    order by p.name_key, p.id
    limit 100;
end;
$$;

-- Abre la ficha completa y anota el acceso (una vez cada 5 minutos por persona).
create function public.open_patient_record(p_patient_id uuid) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_user text := private.require_staff();
  v_record jsonb;
begin
  select jsonb_build_object(
    'patient', jsonb_build_object('id', p.id, 'full_name', p.full_name, 'phone', p.phone, 'email', p.email),
    'appointments', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', a.id, 'treatment', a.treatment, 'dentist', a.dentist, 'appointment_date', a.appointment_date,
        'start_time', a.start_time, 'patient_comment', a.patient_comment, 'instructions', a.instructions
      ) order by a.appointment_date desc, a.start_time desc)
      from public.appointments a where a.patient_id = p.id), '[]'),
    'treatments', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', t.id, 'description', t.description, 'tooth', t.tooth, 'dentist', t.dentist,
        'status', t.status, 'treatment_date', t.treatment_date
      ) order by t.treatment_date desc nulls last, t.created_at desc)
      from public.patient_treatments t where t.patient_id = p.id), '[]'),
    'notes', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', n.id, 'body', n.body, 'author_name', n.author_name, 'created_at', n.created_at
      ) order by n.created_at desc)
      from public.patient_notes n where n.patient_id = p.id), '[]')
  ) into v_record
  from public.patients p where p.id = p_patient_id;

  if v_record is null then
    raise exception 'NOT_FOUND';
  end if;

  if not exists (
    select 1 from public.record_accesses r
    where r.patient_id = p_patient_id and r.user_id = auth.uid() and r.accessed_at > now() - interval '5 minutes'
  ) then
    insert into public.record_accesses (patient_id, user_id, user_name) values (p_patient_id, auth.uid(), v_user);
  end if;

  return v_record || jsonb_build_object('accesses', (
    select jsonb_agg(jsonb_build_object('id', x.id, 'user_name', x.user_name, 'accessed_at', x.accessed_at)
      order by x.accessed_at desc)
    from (select * from public.record_accesses r where r.patient_id = p_patient_id
          order by r.accessed_at desc limit 20) x));
end;
$$;

create function public.update_patient(p_patient_id uuid, p_name text, p_phone text, p_email text) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform private.require_staff();
  update public.patients set
    full_name = btrim(p_name), phone = regexp_replace(p_phone, '[\s().-]', '', 'g'), email = lower(btrim(p_email))
  where id = p_patient_id;
  if not found then raise exception 'NOT_FOUND'; end if;

  -- Las citas de hoy en adelante muestran los datos corregidos; las pasadas quedan como estaban.
  update public.appointments a set patient_name = p.full_name, phone = p.phone, email = p.email
  from public.patients p
  where p.id = p_patient_id and a.patient_id = p.id
    and a.appointment_date >= (now() at time zone 'Europe/Madrid')::date;
exception
  when unique_violation then raise exception 'PATIENT_EXISTS';
  when not_null_violation or check_violation then raise exception 'INVALID_DATA';
end;
$$;

-- Sin p_id crea el tratamiento; con p_id lo modifica.
create function public.save_treatment(
  p_patient_id uuid, p_description text, p_tooth text, p_dentist text, p_status text, p_date date, p_id uuid default null
) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform private.require_staff();
  if p_status = 'realizado' and p_date > (now() at time zone 'Europe/Madrid')::date then
    raise exception 'INVALID_DATA';
  end if;
  if p_id is null then
    insert into public.patient_treatments
      (patient_id, description, tooth, dentist, status, treatment_date, created_by, updated_by)
    values
      (p_patient_id, btrim(p_description), nullif(btrim(p_tooth), ''), p_dentist, p_status, p_date, auth.uid(), auth.uid());
  else
    update public.patient_treatments set
      description = btrim(p_description), tooth = nullif(btrim(p_tooth), ''), dentist = p_dentist,
      status = p_status, treatment_date = p_date, updated_at = now(), updated_by = auth.uid()
    where id = p_id and patient_id = p_patient_id;
    if not found then raise exception 'NOT_FOUND'; end if;
  end if;
exception
  when not_null_violation or check_violation or foreign_key_violation then raise exception 'INVALID_DATA';
end;
$$;

-- Las notas no se modifican ni se borran: si hay un error, se añade otra.
create function public.add_patient_note(p_patient_id uuid, p_body text) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_user text := private.require_staff();
begin
  insert into public.patient_notes (patient_id, body, author_name, created_by)
  values (p_patient_id, btrim(p_body), v_user, auth.uid());
exception
  when not_null_violation or check_violation or foreign_key_violation then raise exception 'INVALID_DATA';
end;
$$;

create function public.set_appointment_instructions(p_appointment_id uuid, p_text text) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform private.require_staff();
  update public.appointments set instructions = nullif(btrim(p_text), '') where id = p_appointment_id;
  if not found then raise exception 'NOT_FOUND'; end if;
exception
  when check_violation then raise exception 'INVALID_DATA';
end;
$$;

-- Pedir cita: ahora admite un comentario y enlaza la cita con la ficha.
-- Quien pide cita sin sesión nunca modifica los datos de una ficha que ya existe.
create function public.book_appointment(
  p_treatment text, p_dentist text, p_date date, p_time time,
  p_name text, p_phone text, p_email text, p_comment text
) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_now timestamp := now() at time zone 'Europe/Madrid';
  v_name text := btrim(p_name);
  v_phone text := regexp_replace(p_phone, '[\s().-]', '', 'g');
  v_email text := lower(btrim(p_email));
  v_patient uuid;
begin
  if p_date + p_time <= v_now or p_date > v_now::date + 60 then
    raise exception 'DATE_NOT_AVAILABLE';
  end if;

  insert into public.patients (full_name, phone, email) values (v_name, v_phone, v_email)
  on conflict on constraint patients_unique do nothing;

  select p.id into v_patient from public.patients p
  where p.phone_key = regexp_replace(v_phone, '^(\+|00)34', '')
    and p.name_key = translate(lower(regexp_replace(v_name, '\s+', ' ', 'g')), 'áéíóúü', 'aeiouu');

  begin
    insert into public.appointments
      (treatment, dentist, appointment_date, start_time, patient_name, phone, email, patient_id, patient_comment)
    values
      (p_treatment, p_dentist, p_date, p_time, v_name, v_phone, v_email, v_patient, nullif(btrim(p_comment), ''));
  exception
    when unique_violation then raise exception 'SLOT_TAKEN';
  end;
exception
  when not_null_violation or check_violation then raise exception 'INVALID_DATA';
end;
$$;

-- La versión sin comentario sigue valiendo para quien tenga la página anterior abierta.
create or replace function public.book_appointment(
  p_treatment text, p_dentist text, p_date date, p_time time,
  p_name text, p_phone text, p_email text
) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform public.book_appointment(p_treatment, p_dentist, p_date, p_time, p_name, p_phone, p_email, null);
end;
$$;

revoke all on function private.require_staff() from public, anon, authenticated;
revoke all on function
  public.search_patients(text), public.open_patient_record(uuid), public.update_patient(uuid, text, text, text),
  public.save_treatment(uuid, text, text, text, text, date, uuid), public.add_patient_note(uuid, text),
  public.set_appointment_instructions(uuid, text),
  public.book_appointment(text, text, date, time, text, text, text, text)
  from public, anon, authenticated;
grant execute on function
  public.search_patients(text), public.open_patient_record(uuid), public.update_patient(uuid, text, text, text),
  public.save_treatment(uuid, text, text, text, text, date, uuid), public.add_patient_note(uuid, text),
  public.set_appointment_instructions(uuid, text)
  to authenticated;
grant execute on function public.book_appointment(text, text, date, time, text, text, text, text) to anon, authenticated;
