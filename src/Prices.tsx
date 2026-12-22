import { useCallback, useEffect, useState } from "react";
import { EditForm } from "./EditForm";
import { centsToInput, formatEuros, parseEuros } from "./money";
import { type Price, supabase } from "./supabase";

export function Prices() {
  const [prices, setPrices] = useState<Price[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [editing, setEditing] = useState("");

  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from("price_list").select("id, name, price_cents, active").order("name").returns<Price[]>();
    setFailed(!!error);
    if (!error) setPrices(data);
  }, []);
  useEffect(() => void load(), [load]);

  const close = () => setEditing("");
  const form = (price?: Price) => (
    <EditForm
      onDone={() => { close(); void load(); }} onCancel={close}
      save={async (data) => {
        const row = {
          name: String(data.get("name")).trim(),
          price_cents: parseEuros(String(data.get("price"))),
          active: price ? data.get("active") === "on" : true,
        };
        if (row.price_cents === null || row.name.length < 2) return { error: { message: "INVALID_DATA" } };
        const { error } = price
          ? await supabase.from("price_list").update(row).eq("id", price.id)
          : await supabase.from("price_list").insert(row);
        return { error: error?.code === "23505" ? { message: "PRICE_EXISTS" } : error };
      }}
    >
      <div className="field">
        <label htmlFor="name">Tratamiento</label>
        <input id="name" name="name" required minLength={2} maxLength={200} defaultValue={price?.name} />
      </div>
      <div className="field">
        <label htmlFor="price">Precio en euros</label>
        <input id="price" name="price" inputMode="decimal" required defaultValue={price && centsToInput(price.price_cents)} />
      </div>
      {price && (
        <label className="check">
          <input type="checkbox" name="active" defaultChecked={price.active} />
          Ofrecer al hacer presupuestos
        </label>
      )}
    </EditForm>
  );

  return (
    <>
      <div className="section-head">
        <h1>Tarifa</h1>
        <button type="button" className="link" onClick={() => setEditing("nuevo")}>Añadir tratamiento</button>
      </div>
      <p className="hint">Cambiar un precio no modifica los presupuestos ya hechos.</p>
      {editing === "nuevo" && form()}
      {failed && (
        <p className="error">
          No hemos podido cargar la tarifa.{" "}
          <button type="button" className="link" onClick={load}>Volver a intentarlo</button>
        </p>
      )}
      {!prices && !failed && <p className="hint" role="status">Cargando la tarifa…</p>}
      <ul className="rows">
        {prices?.map((p) => (
          <li key={p.id}>
            {editing === p.id ? form(p) : (
              <>
                <div className="section-head"><strong>{p.name}</strong><span>{formatEuros(p.price_cents)}</span></div>
                {!p.active && <p className="hint">No se ofrece al hacer presupuestos.</p>}
                <button type="button" className="link" aria-label={`Editar ${p.name}`} onClick={() => setEditing(p.id)}>Editar</button>
              </>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}
