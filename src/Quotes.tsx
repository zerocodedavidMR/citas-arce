import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { addDays, capitalize, clinicNow, DENTISTS, formatMoment, shortDay } from "./clinic";
import { EditForm } from "./EditForm";
import { centsToInput, formatEuros, parseEuros, quoteTotal } from "./money";
import { type Price, type Quote, supabase } from "./supabase";

export const quoteNumber = (q: Quote) => `${q.year}-${String(q.number).padStart(4, "0")}`;

type Line = { key: number; description: string; tooth: string; quantity: string; price: string };

function QuoteForm({ patientId, quote, onDone, onCancel }: {
  patientId: string;
  quote?: Quote;
  onDone: () => void;
  onCancel: () => void;
}) {
  const nextKey = useRef(0);
  const line = (description = "", price = "", tooth = "", quantity = "1"): Line =>
    ({ key: nextKey.current++, description, tooth, quantity, price });
  const [lines, setLines] = useState<Line[]>(
    () => quote?.items.map((i) => line(i.description, centsToInput(i.unit_price_cents), i.tooth ?? "", String(i.quantity))) ?? [],
  );
  const [prices, setPrices] = useState<Price[]>([]);
  useEffect(() => {
    void supabase.from("price_list").select("id, name, price_cents, active").eq("active", true).order("name")
      .returns<Price[]>().then(({ data }) => setPrices(data ?? []));
  }, []);

  const change = (key: number, field: keyof Line, value: string) =>
    setLines((all) => all.map((l) => (l.key === key ? { ...l, [field]: value } : l)));
  const items = lines.map((l) => ({
    description: l.description, tooth: l.tooth, quantity: Number(l.quantity), unit_price_cents: parseEuros(l.price),
  }));
  const total = items.reduce((sum, i) => sum + i.quantity * (i.unit_price_cents ?? 0), 0);

  return (
    <EditForm
      onDone={onDone} onCancel={onCancel}
      save={async (form) => {
        if (!items.length || items.some((i) => i.unit_price_cents === null)) return { error: { message: "INVALID_DATA" } };
        return supabase.rpc("save_quote", {
          p_patient_id: patientId, p_id: quote?.id ?? null, p_dentist: form.get("dentist"),
          p_valid_until: form.get("valid_until") || null, p_notes: form.get("notes"), p_items: items,
        });
      }}
    >
      <div className="field">
        <label htmlFor="quote-dentist">Dentista</label>
        <select id="quote-dentist" name="dentist" required defaultValue={quote?.dentist ?? ""}>
          <option value="" disabled>Elige un dentista</option>
          {DENTISTS.map((d) => <option key={d}>{d}</option>)}
        </select>
      </div>
      {lines.map((l) => (
        <fieldset key={l.key} className="line">
          <div className="field">
            <label htmlFor={`d-${l.key}`}>Tratamiento</label>
            <input id={`d-${l.key}`} required minLength={2} maxLength={200} value={l.description} onChange={(e) => change(l.key, "description", e.target.value)} />
          </div>
          <div className="line-grid">
            <div className="field">
              <label htmlFor={`t-${l.key}`}>Pieza</label>
              <input id={`t-${l.key}`} maxLength={40} value={l.tooth} onChange={(e) => change(l.key, "tooth", e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor={`q-${l.key}`}>Cant.</label>
              <input id={`q-${l.key}`} type="number" min={1} max={99} required value={l.quantity} onChange={(e) => change(l.key, "quantity", e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor={`p-${l.key}`}>Precio (€)</label>
              <input id={`p-${l.key}`} inputMode="decimal" required value={l.price} onChange={(e) => change(l.key, "price", e.target.value)} />
            </div>
          </div>
          <button type="button" className="link" onClick={() => setLines((all) => all.filter((x) => x.key !== l.key))}>Quitar</button>
        </fieldset>
      ))}
      <div className="field">
        <label htmlFor="add-line">Añadir tratamiento</label>
        <select
          id="add-line" value=""
          onChange={(e) => {
            const price = prices.find((p) => p.id === e.target.value);
            setLines((all) => [...all, price ? line(price.name, centsToInput(price.price_cents)) : line()]);
          }}
        >
          <option value="" disabled>{lines.length ? "Elige otro" : "Elige de la tarifa"}</option>
          {prices.map((p) => <option key={p.id} value={p.id}>{p.name}, {formatEuros(p.price_cents)}</option>)}
          <option value="otro">Otro, fuera de la tarifa</option>
        </select>
      </div>
      <p className="total">Total: {formatEuros(total)}</p>
      <div className="field">
        <label htmlFor="valid_until">Válido hasta (opcional)</label>
        <input id="valid_until" name="valid_until" type="date" defaultValue={quote ? (quote.valid_until ?? "") : addDays(clinicNow().day, 30)} />
      </div>
      <div className="field">
        <label htmlFor="quote-notes">Observaciones para el paciente (opcional)</label>
        <textarea id="quote-notes" name="notes" rows={2} maxLength={1000} defaultValue={quote?.notes ?? ""} />
      </div>
    </EditForm>
  );
}

export function Quotes({ patientId, quotes, editing, setEditing, onSaved }: {
  patientId: string;
  quotes: Quote[];
  editing: string;
  setEditing: (id: string) => void;
  onSaved: () => void;
}) {
  const close = () => setEditing("");
  const actions = (q: Quote) => {
    if (editing === `presupuesto-${q.id}`)
      return <QuoteForm patientId={patientId} quote={q} onDone={onSaved} onCancel={close} />;
    if (editing === `aceptar-${q.id}`)
      return (
        <EditForm
          submitLabel="Aceptar presupuesto" onDone={onSaved} onCancel={close}
          save={(form) => supabase.rpc("decide_quote", { p_id: q.id, p_status: "aceptado", p_add_treatments: form.get("add") === "on" })}
        >
          <label className="check">
            <input type="checkbox" name="add" defaultChecked />
            Añadir sus tratamientos a «Por hacer»
          </label>
        </EditForm>
      );
    if (editing === `rechazar-${q.id}`)
      return (
        <EditForm
          submitLabel="Rechazar presupuesto" onDone={onSaved} onCancel={close}
          save={() => supabase.rpc("decide_quote", { p_id: q.id, p_status: "rechazado", p_add_treatments: false })}
        >
          <p className="field">El paciente no quiere este presupuesto. Ya no se podrá cambiar.</p>
        </EditForm>
      );
    return (
      <>
        <Link className="link" to={`/pacientes/${patientId}/presupuestos/${q.id}`}>Ver e imprimir</Link>
        {q.status === "pendiente" && (
          <>
            <button type="button" className="link" onClick={() => setEditing(`presupuesto-${q.id}`)}>Editar</button>
            <button type="button" className="link" onClick={() => setEditing(`aceptar-${q.id}`)}>Aceptado</button>
            <button type="button" className="link" onClick={() => setEditing(`rechazar-${q.id}`)}>Rechazado</button>
          </>
        )}
      </>
    );
  };

  return (
    <section>
      <div className="section-head">
        <h2>Presupuestos</h2>
        <button type="button" className="link" onClick={() => setEditing("presupuesto-nuevo")}>Hacer presupuesto</button>
      </div>
      {editing === "presupuesto-nuevo" && <QuoteForm patientId={patientId} onDone={onSaved} onCancel={close} />}
      {quotes.length === 0 && <p className="hint">No tiene presupuestos.</p>}
      <ul className="rows">
        {quotes.map((q) => (
          <li key={q.id}>
            <div className="section-head">
              <strong>{quoteNumber(q)}</strong>
              <strong>{formatEuros(quoteTotal(q.items))}</strong>
            </div>
            <p>{q.items.map((i) => i.description + (i.quantity > 1 ? ` x${i.quantity}` : "")).join(", ")}</p>
            <p className="hint">
              {capitalize(q.status)}
              {q.decided_at
                ? ` el ${formatMoment(q.decided_at)}`
                : q.valid_until && (q.valid_until < clinicNow().day ? `, caducó el ${shortDay(q.valid_until)}` : `, válido hasta el ${shortDay(q.valid_until)}`)}
            </p>
            {actions(q)}
          </li>
        ))}
      </ul>
    </section>
  );
}
