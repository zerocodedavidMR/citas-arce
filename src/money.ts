import type { QuoteItem } from "./supabase";

export const formatEuros = (cents: number) =>
  (cents / 100).toLocaleString("es-ES", { style: "currency", currency: "EUR" });

/** Importe para un campo de texto: 1250 céntimos → «12,50». */
export const centsToInput = (cents: number) => (cents / 100).toFixed(2).replace(".", ",").replace(",00", "");

/** Lee importes como «1.200», «1.200,50» o «60.5». Devuelve null si no es un importe. */
export const parseEuros = (text: string) => {
  let s = text.replace(/[\s€]/g, "");
  if (s.includes(",") || /^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, "").replace(",", ".");
  return /^\d+(\.\d{1,2})?$/.test(s) ? Math.round(Number(s) * 100) : null;
};

export const quoteTotal = (items: QuoteItem[]) =>
  items.reduce((sum, i) => sum + i.quantity * i.unit_price_cents, 0);
