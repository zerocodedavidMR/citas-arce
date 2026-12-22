import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router";
import { Brand } from "./Brand";
import { shortDay } from "./clinic";
import { formatEuros, quoteTotal } from "./money";
import { quoteNumber } from "./Quotes";
import { type PatientRecord, supabase } from "./supabase";

/** Presupuesto listo para imprimir o guardar como PDF. */
export function QuotePage() {
  const { id = "", quoteId = "" } = useParams();
  const [record, setRecord] = useState<PatientRecord | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc("open_patient_record", { p_patient_id: id });
    setFailed(!!error);
    if (!error) setRecord(data as PatientRecord);
  }, [id]);
  useEffect(() => void load(), [load]);

  const quote = record?.quotes.find((q) => q.id === quoteId);
  return (
    <>
      <div className="screen-actions">
        <Link to={`/pacientes/${id}`}>Volver a la ficha</Link>
        {quote && <button type="button" className="link" onClick={() => window.print()}>Imprimir o guardar en PDF</button>}
      </div>
      {failed ? (
        <p className="error">
          No hemos podido cargar el presupuesto.{" "}
          <button type="button" className="link" onClick={load}>Volver a intentarlo</button>
        </p>
      ) : !record ? (
        <p className="hint" role="status">Abriendo el presupuesto…</p>
      ) : !quote ? (
        <p className="error">No existe ningún presupuesto en esta dirección.</p>
      ) : (
        <article className="quote-sheet">
          <Brand />
          <h1>Presupuesto {quoteNumber(quote)}</h1>
          <p>Paciente: <strong>{record.patient.full_name}</strong></p>
          <p>Dentista: {quote.dentist}</p>
          <p>Fecha: {new Date(quote.created_at).toLocaleDateString("es-ES", { dateStyle: "long", timeZone: "Europe/Madrid" })}</p>
          {quote.valid_until && <p>Válido hasta el {shortDay(quote.valid_until)}</p>}
          <table>
            <thead>
              <tr><th>Tratamiento</th><th className="num">Cant.</th><th className="num">Precio</th><th className="num">Importe</th></tr>
            </thead>
            <tbody>
              {quote.items.map((i, n) => (
                <tr key={n}>
                  <td>{i.description}{i.tooth && ` (${i.tooth})`}</td>
                  <td className="num">{i.quantity}</td>
                  <td className="num">{formatEuros(i.unit_price_cents)}</td>
                  <td className="num">{formatEuros(i.quantity * i.unit_price_cents)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr><th colSpan={3}>Total</th><td className="num">{formatEuros(quoteTotal(quote.items))}</td></tr>
            </tfoot>
          </table>
          {quote.notes && <p className="note-body">{quote.notes}</p>}
          <p className="sign">Firma del paciente</p>
        </article>
      )}
    </>
  );
}
