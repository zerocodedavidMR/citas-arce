export const TREATMENTS = ["Revisión", "Limpieza", "Empaste"] as const;
export const DENTISTS = ["Dra. Arce", "Dr. Pablo", "Dra. Nuria"] as const;
export const MAX_DAYS_AHEAD = 60;

const range = (from: number, to: number) =>
  Array.from({ length: (to - from) * 2 }, (_, i) => {
    const hour = from + Math.floor(i / 2);
    return `${String(hour).padStart(2, "0")}:${i % 2 ? "30" : "00"}`;
  });

export const MORNING = range(9, 14);
export const AFTERNOON = range(16, 20);

// Los días se manejan como texto AAAA-MM-DD y se calculan en UTC,
// para que el huso horario del móvil no los mueva.
const toDate = (day: string) => new Date(`${day}T00:00:00Z`);

export const addDays = (day: string, n: number) => {
  const d = toDate(day);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

/** Lunes de la semana de ese día. */
export const mondayOf = (day: string) => addDays(day, -((toDate(day).getUTCDay() + 6) % 7));

/** Día y hora actuales en la clínica. */
export const clinicNow = () => {
  const text = new Date().toLocaleString("sv-SE", { timeZone: "Europe/Madrid" });
  return { day: text.slice(0, 10), time: text.slice(11, 16) };
};

export const formatDay = (day: string, options: Intl.DateTimeFormatOptions) =>
  toDate(day).toLocaleDateString("es-ES", { ...options, timeZone: "UTC" });

export const longDay = (day: string) =>
  formatDay(day, { weekday: "long", day: "numeric", month: "long" });

export const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export const isBookable = (day: string, time: string) => {
  const now = clinicNow();
  return day > now.day || (day === now.day && time > now.time);
};

export const shortDay = (day: string) =>
  formatDay(day, { day: "numeric", month: "short", year: "numeric" });

export const formatMoment = (iso: string) =>
  new Date(iso).toLocaleString("es-ES", {
    day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit",
    timeZone: "Europe/Madrid",
  });
