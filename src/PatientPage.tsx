import { type FormEvent, type ReactNode, useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router";
import { capitalize, clinicNow, DENTISTS, formatMoment, isBookable, longDay, shortDay } from "./clinic";
import { type PatientRecord, supabase, type Treatment } from "./supabase";

const MESSAGES: Record<string, string> = {
  INVALID_DATA: "Hay algún dato que falta o no es válido. Revísalo y vuelve a guardar.",
  PATIENT_EXISTS: "Ya hay otra ficha con ese nombre y ese teléfono.",
  NOT_ALLOWED: "Tu cuenta no tiene permiso para hacer este cambio.",
};

/** Formulario que se abre dentro de la ficha. `save` devuelve el error, si lo hay. */
function EditForm({ children, save, onDone, onCancel }: {
  children: ReactNode;
  save: (form: FormData) => PromiseLike<{ error: { message: string } | null }>;
  onDone: () => void;
  onCancel: () => void;
}) {
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setError("");
    const { error } = await save(new FormData(event.currentTarget));
    setSaving(false);
    if (!error) return onDone();
    setError(MESSAGES[error.message] ?? "No hemos podido guardar. Comprueba tu conexión y vuelve a intentarlo.");
  };
  return (
    <form className="edit" onSubmit={submit}>
      {children}
      <div role="alert">{error && <p className="error block">{error}</p>}</div>
      <div className="actions">
        <button className="primary" disabled={saving}>{saving ? "Guardando…" : "Guardar"}</button>
        <button type="button" className="link" onClick={onCancel}>Cancelar</button>
      </div>
    </form>
  );
}

function TreatmentForm({ patientId, treatment, status, onDone, onCancel }: {
  patientId: string;
  treatment?: Treatment;
  status: Treatment["status"];
  onDone: () => void;
  onCancel: () => void;
}) {
  const done = status === "realizado";
  const today = clinicNow().day;
  // Al marcar como realizado algo pendiente se propone la fecha de hoy.
  const date = treatment?.status === status ? (treatment.treatment_date ?? "") : done ? today : "";
  return (
    <EditForm
      onDone={onDone} onCancel={onCancel}
      save={(form) =>
        supabase.rpc("save_treatment", {
          p_patient_id: patientId, p_id: treatment?.id ?? null, p_status: status,
          p_description: form.get("description"), p_tooth: form.get("tooth"),
          p_dentist: form.get("dentist"), p_date: form.get("date") || null,
        })
      }
    >
      <div className="field">
        <label htmlFor="description">{done ? "Qué se ha hecho" : "Qué hay que hacer"}</label>
        <input id="description" name="description" required minLength={2} maxLength={200} defaultValue={treatment?.description} />
      </div>
      <div className="field">
        <label htmlFor="tooth">Pieza o zona (opcional)</label>
        <input id="tooth" name="tooth" maxLength={40} defaultValue={treatment?.tooth ?? ""} />
      </div>
      <div className="field">
        <label htmlFor="dentist">Dentista</label>
        <select id="dentist" name="dentist" required defaultValue={treatment?.dentist ?? ""}>
          <option value="" disabled>Elige un dentista</option>
          {DENTISTS.map((d) => <option key={d}>{d}</option>)}
        </select>
      </div>
      <div className="field">
        <label htmlFor="date">{done ? "Fecha" : "Fecha recomendada (opcional)"}</label>
        <input id="date" name="date" type="date" required={done} max={done ? today : undefined} defaultValue={date} />
      </div>
    </EditForm>
  );
}

export function PatientPage() {
  const { id = "" } = useParams();
  const [record, setRecord] = useState<PatientRecord | null>(null);
  const [failure, setFailure] = useState<"" | "missing" | "error">("");
  // Qué formulario está abierto; solo uno a la vez.
  const [editing, setEditing] = useState("");

  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc("open_patient_record", { p_patient_id: id });
    if (error) return setFailure(error.message === "NOT_FOUND" || error.code === "22P02" ? "missing" : "error");
    setFailure("");
    setRecord(data as PatientRecord);
  }, [id]);

  useEffect(() => {
    setRecord(null);
    setEditing("");
    void load();
  }, [load]);

  const close = () => setEditing("");
  const saved = () => {
    close();
    void load();
  };

  const back = <p><Link to="/pacientes">Todos los pacientes</Link></p>;
  if (failure === "missing") return <>{back}<p className="error block">No existe ninguna ficha en esta dirección.</p></>;
  const retry = failure === "error" && (
    <p className="error block">
      No hemos podido cargar la ficha.{" "}
      <button type="button" className="link" onClick={load}>Volver a intentarlo</button>
    </p>
  );
  if (!record) return <>{back}{retry || <p className="hint" role="status">Abriendo la ficha…</p>}</>;

  const { patient, appointments, treatments, notes, accesses } = record;
  const upcoming = appointments.filter((a) => isBookable(a.appointment_date, a.start_time.slice(0, 5))).reverse();
  const past = appointments.filter((a) => !upcoming.includes(a));
  const pending = treatments.filter((t) => t.status === "pendiente");
  const done = treatments.filter((t) => t.status === "realizado");

  const appointmentList = (items: PatientRecord["appointments"]) => (
    <ul className="rows">
      {items.map((a) => (
        <li key={a.id}>
          <strong>{capitalize(longDay(a.appointment_date))}, {a.start_time.slice(0, 5)}</strong>
          <p>{a.treatment} con {a.dentist}</p>
          {a.patient_comment && <p className="remark">Comentario del paciente: {a.patient_comment}</p>}
          {editing === `cita-${a.id}` ? (
            <EditForm
              onDone={saved} onCancel={close}
              save={(form) => supabase.rpc("set_appointment_instructions", { p_appointment_id: a.id, p_text: form.get("text") })}
            >
              <div className="field">
                <label htmlFor="text">Indicaciones para el paciente</label>
                <textarea id="text" name="text" rows={3} maxLength={1000} defaultValue={a.instructions ?? ""} />
              </div>
            </EditForm>
          ) : (
            <>
              {a.instructions && <p className="remark">Indicaciones: {a.instructions}</p>}
              <button type="button" className="link" onClick={() => setEditing(`cita-${a.id}`)}>
                {a.instructions ? "Cambiar indicaciones" : "Añadir indicaciones"}
              </button>
            </>
          )}
        </li>
      ))}
    </ul>
  );

  const treatmentSection = (title: string, status: Treatment["status"], items: Treatment[], empty: string) => (
    <section>
      <div className="section-head">
        <h2>{title}</h2>
        <button type="button" className="link" onClick={() => setEditing(`nuevo-${status}`)}>
          {status === "pendiente" ? "Añadir pendiente" : "Añadir realizado"}
        </button>
      </div>
      {editing === `nuevo-${status}` && (
        <TreatmentForm patientId={patient.id} status={status} onDone={saved} onCancel={close} />
      )}
      {items.length === 0 && <p className="hint">{empty}</p>}
      <ul className="rows">
        {items.map((t) => (
          <li key={t.id}>
            {editing === `hecho-${t.id}` || editing === `editar-${t.id}` ? (
              <TreatmentForm
                patientId={patient.id} treatment={t} onDone={saved} onCancel={close}
                status={editing.startsWith("hecho") ? "realizado" : t.status}
              />
            ) : (
              <>
                <strong>{t.description}{t.tooth && ` (${t.tooth})`}</strong>
                <p>
                  {t.dentist}
                  {t.treatment_date && `, ${t.status === "pendiente" ? "recomendado para el " : ""}${shortDay(t.treatment_date)}`}
                </p>
                {t.status === "pendiente" && (
                  <button type="button" className="link" onClick={() => setEditing(`hecho-${t.id}`)}>Marcar como realizado</button>
                )}
                <button type="button" className="link" onClick={() => setEditing(`editar-${t.id}`)}>Editar</button>
              </>
            )}
          </li>
        ))}
      </ul>
    </section>
  );

  return (
    <>
      {back}
      {retry}
      <section>
        <h1>{patient.full_name}</h1>
        {editing === "datos" ? (
          <EditForm
            onDone={saved} onCancel={close}
            save={(form) =>
              supabase.rpc("update_patient", {
                p_patient_id: patient.id, p_name: form.get("name"), p_phone: form.get("phone"), p_email: form.get("email"),
              })
            }
          >
            <div className="field">
              <label htmlFor="name">Nombre</label>
              <input id="name" name="name" required minLength={2} maxLength={100} defaultValue={patient.full_name} />
            </div>
            <div className="field">
              <label htmlFor="phone">Teléfono</label>
              <input id="phone" name="phone" type="tel" required maxLength={25} defaultValue={patient.phone} />
            </div>
            <div className="field">
              <label htmlFor="email">Correo</label>
              <input id="email" name="email" type="email" required maxLength={254} defaultValue={patient.email} />
            </div>
          </EditForm>
        ) : (
          <p className="contact">
            <a href={`tel:${patient.phone}`}>{patient.phone}</a>
            <a href={`mailto:${patient.email}`}>{patient.email}</a>
            <button type="button" className="link" onClick={() => setEditing("datos")}>Editar datos</button>
          </p>
        )}
      </section>

      <section>
        <h2>Próximas citas</h2>
        {upcoming.length ? appointmentList(upcoming) : <p className="hint">No tiene ninguna cita pendiente.</p>}
      </section>

      {treatmentSection("Por hacer", "pendiente", pending, "No tiene tratamientos pendientes.")}
      {treatmentSection("Realizado", "realizado", done, "Todavía no se ha anotado ningún tratamiento.")}

      <section>
        <div className="section-head">
          <h2>Notas internas</h2>
          <button type="button" className="link" onClick={() => setEditing("nota")}>Añadir nota</button>
        </div>
        {editing === "nota" && (
          <EditForm
            onDone={saved} onCancel={close}
            save={(form) => supabase.rpc("add_patient_note", { p_patient_id: patient.id, p_body: form.get("body") })}
          >
            <div className="field">
              <label htmlFor="body">Nota (no se podrá cambiar después)</label>
              <textarea id="body" name="body" rows={4} required maxLength={4000} />
            </div>
          </EditForm>
        )}
        {notes.length === 0 && <p className="hint">Solo las ve la clínica. Todavía no hay ninguna.</p>}
        <ul className="rows">
          {notes.map((n) => (
            <li key={n.id}>
              <p className="note-body">{n.body}</p>
              <p className="hint">{n.author_name}, {formatMoment(n.created_at)}</p>
            </li>
          ))}
        </ul>
      </section>

      {past.length > 0 && (
        <section>
          <h2>Citas anteriores</h2>
          {appointmentList(past)}
        </section>
      )}

      <details>
        <summary>Quién ha abierto esta ficha</summary>
        <ul className="rows">
          {accesses.map((x) => (
            <li key={x.id}>{x.user_name}, {formatMoment(x.accessed_at)}</li>
          ))}
        </ul>
      </details>
    </>
  );
}
