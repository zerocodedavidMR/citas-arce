import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { Brand } from "./Brand";
import { addDays, capitalize, clinicNow, formatDay, longDay, mondayOf } from "./clinic";
import { type Appointment, supabase } from "./supabase";

type Data = { week: string; today: Appointment[]; days: Appointment[] };

const list = (from: string, to: string) =>
  supabase
    .from("appointments")
    .select("id, treatment, dentist, appointment_date, start_time, patient_name, phone, email")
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
            <strong>{a.patient_name}</strong>
            <p>{a.treatment} con {a.dentist}</p>
            <p className="contact">
              <a href={`tel:${a.phone}`}>{a.phone}</a>
              <a href={`mailto:${a.email}`}>{a.email}</a>
            </p>
          </div>
        </li>
      ))}
    </ul>
  );
}

export function Panel() {
  const navigate = useNavigate();
  const [access, setAccess] = useState<"checking" | "staff" | "denied" | "error">("checking");
  const [today, setToday] = useState(clinicNow().day);
  const [week, setWeek] = useState(mondayOf(today));
  const [data, setData] = useState<Data | null>(null);
  const [failed, setFailed] = useState(false);
  const request = useRef(0);

  const check = useCallback(async () => {
    setAccess("checking");
    const { data: auth } = await supabase.auth.getSession();
    if (!auth.session) return navigate("/acceso", { replace: true });
    const { data: roles, error } = await supabase.from("user_roles").select("role").eq("role", "staff");
    setAccess(error ? "error" : roles.length ? "staff" : "denied");
  }, [navigate]);

  useEffect(() => {
    void check();
    const { data: listener } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") navigate("/acceso", { replace: true });
    });
    return () => listener.subscription.unsubscribe();
  }, [check, navigate]);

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
    if (access !== "staff") return;
    void load();
    const refresh = () => void load();
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, [access, load]);

  const signOut = () => void supabase.auth.signOut({ scope: "local" });

  const weekItems = data?.week === week ? data.days : null;
  const byDay = [...new Set(weekItems?.map((a) => a.appointment_date))].map(
    (d) => [d, weekItems!.filter((a) => a.appointment_date === d)] as const,
  );

  return (
    <>
      <header className="top panel-top">
        <Brand />
        <button type="button" onClick={signOut}>Cerrar sesión</button>
        <h1>Citas de la clínica</h1>
      </header>
      <main className="panel">
        {access === "checking" && <p className="hint" role="status">Comprobando el acceso…</p>}
        {access === "denied" && (
          <p className="error block">
            Esta cuenta no tiene permiso para ver las citas. Cierra sesión y entra con la de la clínica.
          </p>
        )}
        {access === "error" && (
          <p className="error block">
            No hemos podido comprobar el acceso.{" "}
            <button type="button" className="link" onClick={check}>Volver a intentarlo</button>
          </p>
        )}
        {access === "staff" && (
          <>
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
        )}
      </main>
    </>
  );
}
