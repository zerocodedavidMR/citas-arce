# Citas Arce

App de citas de la Clínica Dental Arce. React + Vite, con Supabase como base de datos e inicio de sesión.

| Página | Quién la usa |
| --- | --- |
| `/` | El paciente pide cita, sin registrarse |
| `/acceso` | La clínica inicia sesión |
| `/panel` | La clínica ve las citas de hoy y de la semana |

## Puesta en marcha

1. Ejecuta `supabase/migrations/*.sql` en el proyecto de Supabase.
2. En Supabase, desactiva el registro de usuarios nuevos y crea el usuario de la clínica.
3. Dale el permiso: `insert into public.user_roles (user_id, role) select id, 'staff' from auth.users where email = 'CORREO';`
4. Copia `.env.example` a `.env`, rellénalo y ejecuta `npm install` y `npm run dev`.

En el alojamiento hay que reescribir `/*` a `/index.html`. Compila con `npm run build`; el resultado queda en `dist`.

Las reglas (horario, huecos ocupados, campos obligatorios y permisos) se cumplen en la base de datos, no solo en la pantalla.
