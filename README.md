# Citas Arce

App de citas de la Clínica Dental Arce. React + Vite, con Supabase como base de datos e inicio de sesión.

| Página | Quién la usa |
| --- | --- |
| `/` | El paciente pide cita, sin registrarse |
| `/acceso` | La clínica inicia sesión |
| `/panel` | La clínica ve las citas de hoy y de la semana |
| `/pacientes` | La clínica busca pacientes, abre su ficha, hace presupuestos y adjunta facturas |
| `/tarifa` | Precios que se ofrecen al hacer un presupuesto |

## Puesta en marcha

1. Ejecuta `supabase/migrations/*.sql` en el proyecto de Supabase.
2. En Supabase, desactiva el registro de usuarios nuevos y crea el usuario de la clínica.
3. Crea un usuario por persona y dale el permiso: `insert into public.user_roles (user_id, role, display_name) select id, 'staff', 'NOMBRE' from auth.users where email = 'CORREO';`
4. Copia `.env.example` a `.env`, rellénalo y ejecuta `npm install` y `npm run dev`.

En el alojamiento hay que reescribir `/*` a `/index.html`. Compila con `npm run build`; el resultado queda en `dist`.

Las reglas (horario, huecos ocupados, campos obligatorios y permisos) se cumplen en la base de datos, no solo en la pantalla.

## Fichas

- La ficha se reconoce por teléfono y nombre, sin distinguir acentos ni mayúsculas. Una familia puede compartir teléfono.
- Solo se lee con `open_patient_record()`, que anota quién la abre. El personal no tiene acceso directo a tratamientos, notas ni accesos.
- Las notas internas no se modifican ni se borran.

## Presupuestos y facturas

- Un presupuesto solo se puede cambiar mientras está pendiente. Los importes se guardan en céntimos.
- La app no emite facturas: guarda en el almacén privado `facturas` el PDF del programa de facturación de la clínica.
