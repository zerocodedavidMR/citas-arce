import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { addDays, capitalize, clinicNow, formatDay, longDay, mondayOf } from "./clinic";
import { type Appointment, supabase } from "./supabase";

type Data = { week: string; today: Appointment[]; days: Appointment[] };

const list = (from: string, to: string) =>
  supabase
    .from("appointments")
    .select("id, treatment, dentist, appointment_date, start_time, patient_name, phone, email, patient_id, patient_comment, instructions")
    .gte("appointment_date", from)
    .lte("appointment_date", to)
    .order("appointment_date")
    .order("start_time")
    .order("dentist")
    .returns<Appointment[]>();

function Appointments({ items }: { items: Appointment[] }) {
  return (
    <ul className="appointments">
      {items.map((a) => (
        <li key={a.id}>
          <time>{a.start_time.slice(0, 5)}</time>
          <div>
            <strong><Link to={`/pacientes/${a.patient_id}`}>{a.patient_name}</Link></strong>
            <p>{a.treatment} con {a.dentist}</p>
            <p className="contact">
              <a href={`tel:${a.phone}`}>{a.phone}</a>
              <a href={`mailto:${a.email}`}>{a.email}</a>
            </p>
            {a.patient_comment && <p className="remark">Comentario del paciente: {a.patient_comment}</p>}
            {a.instructions && <p className="remark">Indicaciones: {a.instructions}</p>}
          </div>
        </li>
      ))}
    </ul>
  );
}

export function Panel() {
  const [today, setToday] = useState(clinicNow().day);
  const [week, setWeek] = useState(mondayOf(today));
  const [data, setData] = useState<Data | null>(null);
  const [failed, setFailed] = useState(false);
  const request = useRef(0);

  const load = useCallback(async () => {
    const id = ++request.current;
    const now = clinicNow().day;
    setToday(now);
    setFailed(false);
    const [a, b] = await Promise.all([list(now, now), list(week, addDays(week, 6))]);
    if (id !== request.current) return;
    if (a.error || b.error) return setFailed(true);
    setData({ week, today: a.data, days: b.data });
  }, [week]);

  useEffect(() => {
    void load();
    const refresh = () => void load();
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, [load]);

  const weekItems = data?.week === week ? data.days : null;
  const byDay = [...new Set(weekItems?.map((a) => a.appointment_date))].map(
    (d) => [d, weekItems!.filter((a) => a.appointment_date === d)] as const,
  );

  return (
    <>
      <h1>Citas</h1>
      {failed && (
        <p className="error block">
          No hemos podido cargar las citas.{" "}
          <button type="button" className="link" onClick={load}>Volver a intentarlo</button>
        </p>
      )}
      <section>
        <h2>Hoy, {longDay(today)}</h2>
        {data ? (
          data.today.length ? <Appointments items={data.today} /> : <p className="hint">Hoy no hay citas.</p>
        ) : (
          !failed && <p className="hint" role="status">Cargando las citas…</p>
        )}
      </section>
      <section>
        <h2>{week === mondayOf(today) ? "Esta semana" : "Semana"}</h2>
        <div className="weeks">
          <button type="button" onClick={() => setWeek(addDays(week, -7))}>Anterior</button>
          <p aria-live="polite">
            {formatDay(week, { day: "numeric", month: "short" })} al{" "}
            {formatDay(addDays(week, 4), { day: "numeric", month: "short" })}
          </p>
          <button type="button" onClick={() => setWeek(addDays(week, 7))}>Siguiente</button>
        </div>
        {weekItems ? (
          weekItems.length ? (
            byDay.map(([d, items]) => (
              <div key={d} className="day-group">
                <h3>{capitalize(longDay(d))}</h3>
                <Appointments items={items} />
              </div>
            ))
          ) : (
            <p className="hint">No hay citas esta semana.</p>
          )
        ) : (
          !failed && <p className="hint" role="status">Cargando las citas…</p>
        )}
      </section>
    </>
  );
}
