import { useState } from "react";
import { clinicNow, shortDay } from "./clinic";
import { EditForm } from "./EditForm";
import { formatEuros, parseEuros } from "./money";
import { type Invoice, supabase } from "./supabase";

const MAX_BYTES = 10 * 1024 * 1024;
const files = () => supabase.storage.from("facturas");

export function Invoices({ patientId, invoices, editing, setEditing, onSaved }: {
  patientId: string;
  invoices: Invoice[];
  editing: string;
  setEditing: (id: string) => void;
  onSaved: () => void;
}) {
  const [failed, setFailed] = useState("");
  const close = () => setEditing("");

  const attach = async (form: FormData) => {
    const file = form.get("file") as File;
    const amount = parseEuros(String(form.get("amount")));
    if (amount === null) return { error: { message: "INVALID_DATA" } };
    if (!file.size || file.size > MAX_BYTES || file.type !== "application/pdf")
      return { error: { message: "FILE_NOT_VALID" } };
    const path = `${patientId}/${crypto.randomUUID()}.pdf`;
    const upload = await files().upload(path, file, { contentType: "application/pdf" });
    if (upload.error) return { error: upload.error };
    const { error } = await supabase.rpc("add_invoice", {
      p_patient_id: patientId, p_number: form.get("number"), p_issued_on: form.get("issued_on"),
      p_amount_cents: amount, p_file_path: path,
    });
    if (error) await files().remove([path]);
    return { error };
  };

  const download = async (invoice: Invoice) => {
    setFailed("");
    const { data, error } = await files().createSignedUrl(invoice.file_path, 60, {
      download: `factura-${invoice.number.replace(/[^\w-]+/g, "-")}.pdf`,
    });
    if (error) return setFailed(invoice.id);
    window.location.assign(data.signedUrl);
  };

  const remove = async (invoice: Invoice) => {
    const { data, error } = await supabase.rpc("remove_invoice", { p_id: invoice.id });
    if (!error) await files().remove([data as string]);
    return { error };
  };

  return (
    <section>
      <div className="section-head">
        <h2>Facturas</h2>
        <button type="button" className="link" onClick={() => setEditing("factura-nueva")}>Adjuntar factura</button>
      </div>
      {editing === "factura-nueva" && (
        <EditForm save={attach} onDone={onSaved} onCancel={close}>
          <div className="field">
            <label htmlFor="file">Factura en PDF</label>
            <input id="file" name="file" type="file" accept="application/pdf" required />
          </div>
          <div className="field">
            <label htmlFor="number">Número de factura</label>
            <input id="number" name="number" required maxLength={40} />
          </div>
          <div className="field">
            <label htmlFor="issued_on">Fecha</label>
            <input id="issued_on" name="issued_on" type="date" required defaultValue={clinicNow().day} />
          </div>
          <div className="field">
            <label htmlFor="amount">Importe en euros</label>
            <input id="amount" name="amount" inputMode="decimal" required />
          </div>
        </EditForm>
      )}
      {invoices.length === 0 && <p className="hint">No tiene facturas adjuntas.</p>}
      <ul className="rows">
        {invoices.map((f) => (
          <li key={f.id}>
            <div className="section-head"><strong>{f.number}</strong><strong>{formatEuros(f.amount_cents)}</strong></div>
            <p className="hint">{shortDay(f.issued_on)}</p>
            {editing === `quitar-${f.id}` ? (
              <EditForm submitLabel="Quitar factura" save={() => remove(f)} onDone={onSaved} onCancel={close}>
                <p className="field">Se borrará de esta ficha junto con su PDF. No se puede deshacer.</p>
              </EditForm>
            ) : (
              <>
                <button type="button" className="link" onClick={() => void download(f)}>Descargar PDF</button>
                <button type="button" className="link" onClick={() => setEditing(`quitar-${f.id}`)}>Quitar</button>
              </>
            )}
            {failed === f.id && <p className="error">No hemos podido descargar la factura. Vuelve a intentarlo.</p>}
          </li>
        ))}
      </ul>
    </section>
  );
}
