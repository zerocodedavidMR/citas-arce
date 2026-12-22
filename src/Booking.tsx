import { type FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { Brand } from "./Brand";
import {
  addDays, AFTERNOON, capitalize, clinicNow, DENTISTS, formatDay, isBookable, longDay,
  MAX_DAYS_AHEAD, mondayOf, MORNING, TREATMENTS,
} from "./clinic";
import { supabase } from "./supabase";

type Field = "treatment" | "dentist" | "day" | "time" | "name" | "phone" | "email";
type Values = Record<Field | "comment", string>;

const EMPTY: Values = { treatment: "", dentist: "", day: "", time: "", name: "", phone: "", email: "", comment: "" };
const ORDER: Field[] = ["treatment", "dentist", "day", "time", "name", "phone", "email"];

const validate = (v: Values) => {
  const e: Partial<Values> = {};
  if (!v.treatment) e.treatment = "Elige un tratamiento.";
  if (!v.dentist) e.dentist = "Elige un dentista.";
  if (!v.day) e.day = "Elige un día.";
  if (!v.time) e.time = "Elige una hora.";
  const name = v.name.trim();
  if (!name) e.name = "Escribe tu nombre.";
  else if (name.length < 2) e.name = "El nombre es demasiado corto.";
  if (!v.phone.trim()) e.phone = "Escribe tu teléfono.";
  else if (!/^\+?[0-9]{9,15}$/.test(v.phone.replace(/[\s().-]/g, "")))
    e.phone = "Revisa el teléfono: debe tener al menos 9 cifras.";
  if (!v.email.trim()) e.email = "Escribe tu correo.";
  else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email.trim()))
    e.email = "Revisa el correo: debe ser como nombre@example.com.";
  return e;
};

export function Booking() {
  const navigate = useNavigate();
  const [values, setValues] = useState(EMPTY);
  const [errors, setErrors] = useState<Partial<Values>>({});
  const [formError, setFormError] = useState("");
  const [sending, setSending] = useState(false);
  const { day, dentist } = values;

  const today = clinicNow().day;
  const lastDay = addDays(today, MAX_DAYS_AHEAD);
  // En fin de semana se empieza por el lunes siguiente.
  const firstWeek = mondayOf(addDays(today, 2)) > today ? mondayOf(addDays(today, 2)) : mondayOf(today);
  const [week, setWeek] = useState(firstWeek);

  const [busy, setBusy] = useState<{ key: string; times: string[] } | null>(null);
  const [busyError, setBusyError] = useState(false);
  const key = dentist && day ? `${dentist}|${day}` : "";
  const currentKey = useRef(key);
  currentKey.current = key;

  const loadBusy = useCallback(async () => {
    if (!key) return;
    setBusyError(false);
    const { data, error } = await supabase.rpc("get_busy_slots", { p_dentist: dentist, p_date: day });
    if (currentKey.current !== key) return;
    if (error) return setBusyError(true);
    const times = (data as string[]).map((t) => t.slice(0, 5));
    setBusy({ key, times });
    setValues((v) => (times.includes(v.time) ? { ...v, time: "" } : v));
  }, [key, dentist, day]);

  useEffect(() => {
    void loadBusy();
    const refresh = () => void loadBusy();
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, [loadBusy]);

  const set = (field: Field | "comment", value: string) => {
    setValues((v) => ({
      ...v,
      [field]: value,
      ...(field === "dentist" || field === "day" ? { time: "" } : {}),
    }));
    setErrors((e) => ({ ...e, [field]: undefined }));
    setFormError("");
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (sending) return;
    const found = validate(values);
    setErrors(found);
    setFormError("");
    const first = ORDER.find((f) => found[f]);
    if (first) {
      const target = document.getElementById(`campo-${first}`);
      target?.focus({ preventScroll: true });
      target?.scrollIntoView({ block: "center" });
      return;
    }
    setSending(true);
    const { error } = await supabase.rpc("book_appointment", {
      p_treatment: values.treatment, p_dentist: dentist, p_date: day, p_time: values.time,
      p_name: values.name, p_phone: values.phone, p_email: values.email, p_comment: values.comment,
    });
    setSending(false);
    if (!error) {
      const { treatment, time } = values;
      return navigate("/confirmada", { state: { treatment, dentist, day, time } });
    }
    if (error.message === "SLOT_TAKEN" || error.message === "DATE_NOT_AVAILABLE") {
      setValues((v) => ({ ...v, time: "" }));
      setFormError(
        error.message === "SLOT_TAKEN"
          ? `${dentist} ya tiene una cita a esa hora. Elige otra hora.`
          : "Esa hora ya no se puede reservar. Elige otra.",
      );
      void loadBusy();
    } else if (error.message === "INVALID_DATA") {
      setFormError("Hay algún dato que no es válido. Revísalos y vuelve a intentarlo.");
    } else {
      setFormError("No hemos podido guardar la cita. Comprueba tu conexión y vuelve a intentarlo.");
    }
  };

  const free = (times: string[]) =>
    times.filter((t) => !busy?.times.includes(t) && isBookable(day, t));
  const loaded = key !== "" && busy?.key === key;
  const morning = loaded ? free(MORNING) : [];
  const afternoon = loaded ? free(AFTERNOON) : [];
  const days = [0, 1, 2, 3, 4, 7, 8, 9, 10, 11].map((n) => addDays(week, n));

  const error = (field: Field) =>
    errors[field] && <p className="error" id={`error-${field}`}>{errors[field]}</p>;

  const choices = (field: "treatment" | "dentist", legend: string, options: readonly string[]) => (
    <fieldset id={`campo-${field}`} tabIndex={-1}>
      <legend>{legend}</legend>
      <div className="choices">
        {options.map((o) => (
          <label key={o} className="choice">
            <input type="radio" name={field} checked={values[field] === o} onChange={() => set(field, o)} />
            <span>{o}</span>
          </label>
        ))}
      </div>
      {error(field)}
    </fieldset>
  );

  const slots = (title: string, times: string[]) =>
    times.length > 0 && (
      <div className="period">
        <h3>{title}</h3>
        <div className="slots">
          {times.map((t) => (
            <label key={t} className="choice">
              <input type="radio" name="time" checked={values.time === t} onChange={() => set("time", t)} />
              <span>{t}</span>
            </label>
          ))}
        </div>
      </div>
    );

  const input = (field: "name" | "phone" | "email", label: string, props: object) => (
    <div className="field">
      <label htmlFor={`campo-${field}`}>{label}</label>
      <input
        id={`campo-${field}`} value={values[field]} onChange={(e) => set(field, e.target.value)}
        aria-invalid={!!errors[field]} aria-describedby={errors[field] ? `error-${field}` : undefined}
        {...props}
      />
      {error(field)}
    </div>
  );

  return (
    <>
      <header className="top">
        <Brand />
        <h1>Pide cita</h1>
        <p>De lunes a viernes, de 9:00 a 14:00 y de 16:00 a 20:00. Cada cita dura 30 minutos.</p>
      </header>
      <main>
        <form onSubmit={submit} noValidate>
          {choices("treatment", "Tratamiento", TREATMENTS)}
          {choices("dentist", "Dentista", DENTISTS)}

          <fieldset id="campo-day" tabIndex={-1}>
            <legend>Día</legend>
            <div className="weeks">
              <button type="button" onClick={() => setWeek(addDays(week, -14))} disabled={week <= firstWeek}>
                Anteriores
              </button>
              <p aria-live="polite">
                {formatDay(days[0], { day: "numeric", month: "short" })} al{" "}
                {formatDay(days[9], { day: "numeric", month: "short" })}
              </p>
              <button type="button" onClick={() => setWeek(addDays(week, 14))} disabled={addDays(week, 14) > lastDay}>
                Siguientes
              </button>
            </div>
            <div className="days">
              {days.map((d) => (
                <label key={d} className="choice day">
                  <input
                    type="radio" name="day" aria-label={longDay(d)} checked={day === d}
                    disabled={!isBookable(d, AFTERNOON[AFTERNOON.length - 1]) || d > lastDay}
                    onChange={() => set("day", d)}
                  />
                  <span aria-hidden="true">
                    <small>{formatDay(d, { weekday: "short" })}</small>
                    {formatDay(d, { day: "numeric" })}
                  </span>
                </label>
              ))}
            </div>
            {error("day")}
          </fieldset>

          <fieldset id="campo-time" tabIndex={-1}>
            <legend>Hora</legend>
            {!key ? (
              <p className="hint">Elige dentista y día para ver las horas libres.</p>
            ) : busyError ? (
              <p className="error">
                No hemos podido cargar las horas libres.{" "}
                <button type="button" className="link" onClick={loadBusy}>Volver a intentarlo</button>
              </p>
            ) : !loaded ? (
              <p className="hint" role="status">Buscando horas libres…</p>
            ) : morning.length + afternoon.length === 0 ? (
              <p className="hint">{dentist} no tiene horas libres ese día. Prueba con otro día.</p>
            ) : (
              <>
                {slots("Mañana", morning)}
                {slots("Tarde", afternoon)}
              </>
            )}
            {error("time")}
          </fieldset>

          <fieldset>
            <legend>Tus datos</legend>
            {input("name", "Nombre", { autoComplete: "name", maxLength: 100 })}
            {input("phone", "Teléfono", { type: "tel", autoComplete: "tel", maxLength: 25 })}
            {input("email", "Correo", { type: "email", autoComplete: "email", maxLength: 254 })}
            <div className="field">
              <label htmlFor="campo-comment">Comentario para la clínica (opcional)</label>
              <textarea
                id="campo-comment" rows={3} maxLength={500} value={values.comment}
                onChange={(e) => set("comment", e.target.value)} aria-describedby="ayuda-comment"
              />
              <p className="hint" id="ayuda-comment">
                Por ejemplo, si vienes con un menor o necesitas acceso sin escaleras.
              </p>
            </div>
          </fieldset>

          {day && values.time && (
            <p className="summary">
              {capitalize(longDay(day))}, a las {values.time}
              {dentist && `, con ${dentist}`}
            </p>
          )}
          <div role="alert">{formError && <p className="error block">{formError}</p>}</div>
          <button className="primary" disabled={sending}>
            {sending ? "Guardando la cita…" : "Pedir cita"}
          </button>
        </form>
      </main>
    </>
  );
}
