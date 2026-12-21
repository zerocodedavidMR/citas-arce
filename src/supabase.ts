import { createClient } from "@supabase/supabase-js";

export const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
);

export type Appointment = {
  id: string;
  treatment: string;
  dentist: string;
  appointment_date: string;
  start_time: string;
  patient_name: string;
  phone: string;
  email: string;
};
