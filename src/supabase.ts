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
  patient_id: string;
  patient_comment: string | null;
  instructions: string | null;
};

export type Treatment = {
  id: string;
  description: string;
  tooth: string | null;
  dentist: string;
  status: "pendiente" | "realizado";
  treatment_date: string | null;
};

export type PatientRecord = {
  patient: { id: string; full_name: string; phone: string; email: string };
  appointments: Pick<
    Appointment,
    "id" | "treatment" | "dentist" | "appointment_date" | "start_time" | "patient_comment" | "instructions"
  >[];
  treatments: Treatment[];
  notes: { id: string; body: string; author_name: string; created_at: string }[];
  accesses: { id: number; user_name: string; accessed_at: string }[];
};

export type PatientSummary = {
  id: string;
  full_name: string;
  phone: string;
  next_date: string | null;
  next_time: string | null;
};
