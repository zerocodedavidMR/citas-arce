import { useEffect, useState } from "react";
import { Link } from "react-router";
import { formatDay } from "./clinic";
import { type PatientSummary, supabase } from "./supabase";

const LIMIT = 100;

export function Patients() {
  const [query, setQuery] = useState("");
  const [patients, setPatients] = useState<PatientSummary[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let current = true;
    const timer = setTimeout(async () => {
      const { data, error } = await supabase.rpc("search_patients", { p_query: query });
      if (!current) return;
      setFailed(!!error);
      if (!error) setPatients(data as PatientSummary[]);
    }, query ? 250 : 0);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [query, attempt]);

  return (
    <>
      <h1>Pacientes</h1>
      <div className="field">
        <label htmlFor="buscar">Buscar por nombre o teléfono</label>
        <input id="buscar" type="search" value={query} onChange={(e) => setQuery(e.target.value)} />
      </div>
      {failed ? (
        <p className="error">
          No hemos podido cargar los pacientes.{" "}
          <button type="button" className="link" onClick={() => setAttempt((n) => n + 1)}>Volver a intentarlo</button>
        </p>
      ) : !patients ? (
        <p className="hint" role="status">Cargando los pacientes…</p>
      ) : patients.length === 0 ? (
        <p className="hint">
          {query ? "Ningún paciente coincide con la búsqueda." : "La ficha de cada paciente se crea con su primera cita."}
        </p>
      ) : (
        <>
          <ul className="rows">
            {patients.map((p) => (
              <li key={p.id}>
                <Link className="who" to={`/pacientes/${p.id}`}>
                  <strong>{p.full_name}</strong>
                  <p>{p.phone}</p>
                  <p className="hint">
                    {p.next_date
                      ? `Próxima cita: ${formatDay(p.next_date, { weekday: "short", day: "numeric", month: "short" })}, ${p.next_time!.slice(0, 5)}`
                      : "Sin próxima cita"}
                  </p>
                </Link>
              </li>
            ))}
          </ul>
          {patients.length === LIMIT && <p className="hint">Se muestran los {LIMIT} primeros. Busca para ver más.</p>}
        </>
      )}
    </>
  );
}
