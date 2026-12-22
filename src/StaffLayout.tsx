import { useCallback, useEffect, useState } from "react";
import { NavLink, Outlet, useNavigate } from "react-router";
import { Brand } from "./Brand";
import { supabase } from "./supabase";

/** Cabecera y control de acceso de las páginas de la clínica. */
export function StaffLayout() {
  const navigate = useNavigate();
  const [access, setAccess] = useState<"checking" | "staff" | "denied" | "error">("checking");

  const check = useCallback(async () => {
    setAccess("checking");
    const { data: auth } = await supabase.auth.getSession();
    if (!auth.session) return navigate("/acceso", { replace: true });
    const { data: roles, error } = await supabase.from("user_roles").select("role").eq("role", "staff");
    setAccess(error ? "error" : roles.length ? "staff" : "denied");
  }, [navigate]);

  useEffect(() => {
    void check();
    const { data: listener } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") navigate("/acceso", { replace: true });
    });
    return () => listener.subscription.unsubscribe();
  }, [check, navigate]);

  return (
    <>
      <header className="top staff-top">
        <Brand />
        <nav className="staff-nav" aria-label="Clínica">
          <NavLink to="/panel">Citas</NavLink>
          <NavLink to="/pacientes">Pacientes</NavLink>
          <NavLink to="/tarifa">Tarifa</NavLink>
          <button type="button" onClick={() => void supabase.auth.signOut({ scope: "local" })}>
            Salir
          </button>
        </nav>
      </header>
      <main className="panel">
        {access === "checking" && <p className="hint" role="status">Comprobando el acceso…</p>}
        {access === "denied" && (
          <p className="error block">
            Esta cuenta no tiene permiso para ver estos datos. Cierra sesión y entra con la de la clínica.
          </p>
        )}
        {access === "error" && (
          <p className="error block">
            No hemos podido comprobar el acceso.{" "}
            <button type="button" className="link" onClick={check}>Volver a intentarlo</button>
          </p>
        )}
        {access === "staff" && <Outlet />}
      </main>
    </>
  );
}
