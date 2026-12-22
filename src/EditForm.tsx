import { type FormEvent, type ReactNode, useState } from "react";

const MESSAGES: Record<string, string> = {
  INVALID_DATA: "Hay algún dato que falta o no es válido. Revísalo y vuelve a guardar.",
  PATIENT_EXISTS: "Ya hay otra ficha con ese nombre y ese teléfono.",
  PRICE_EXISTS: "Ese tratamiento ya está en la tarifa.",
  QUOTE_CLOSED: "Este presupuesto ya está aceptado o rechazado. Recarga la ficha para verlo.",
  INVOICE_EXISTS: "Ya hay una factura con ese número.",
  FILE_NOT_VALID: "Elige un archivo PDF de 10 MB como máximo.",
  NOT_ALLOWED: "Tu cuenta no tiene permiso para hacer este cambio.",
};

/** Formulario que se abre dentro de la ficha. `save` devuelve el error, si lo hay. */
export function EditForm({ children, submitLabel = "Guardar", save, onDone, onCancel }: {
  children: ReactNode;
  submitLabel?: string;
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
        <button className="primary" disabled={saving}>{saving ? "Guardando…" : submitLabel}</button>
        <button type="button" className="link" onClick={onCancel}>Cancelar</button>
      </div>
    </form>
  );
}
