import { type FormEvent, useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { Brand } from "./Brand";
import { supabase } from "./supabase";

export function Login() {
  const navigate = useNavigate();
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);

  useEffect(() => {
    void supabase.auth.getSession().then(({ data }) => {
      if (data.session) navigate("/panel", { replace: true });
    });
  }, [navigate]);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email")).trim();
    const password = String(form.get("password"));
    if (!email || !password) return setError("Escribe el correo y la contraseña.");
    setSending(true);
    setError("");
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    setSending(false);
    if (!error) return navigate("/panel", { replace: true });
    setError(
      error.code === "invalid_credentials"
        ? "El correo o la contraseña no son correctos."
        : "No hemos podido iniciar sesión. Vuelve a intentarlo en unos minutos.",
    );
  };

  return (
    <>
      <header className="top">
        <Brand />
        <h1>Acceso de la clínica</h1>
      </header>
      <main>
        <form onSubmit={submit} noValidate>
          <div className="field">
            <label htmlFor="email">Correo</label>
            <input id="email" name="email" type="email" autoComplete="username" />
          </div>
          <div className="field">
            <label htmlFor="password">Contraseña</label>
            <input id="password" name="password" type="password" autoComplete="current-password" />
          </div>
          <div role="alert">{error && <p className="error block">{error}</p>}</div>
          <button className="primary" disabled={sending}>{sending ? "Entrando…" : "Entrar"}</button>
        </form>
      </main>
    </>
  );
}
