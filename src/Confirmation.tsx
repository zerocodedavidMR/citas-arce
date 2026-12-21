import { Link, Navigate, useLocation } from "react-router";
import { Brand, Leaf } from "./Brand";
import { capitalize, longDay } from "./clinic";

type Booked = { treatment: string; dentist: string; day: string; time: string };

export function Confirmation() {
  const booked = useLocation().state as Booked | null;
  if (!booked) return <Navigate to="/" replace />;
  return (
    <main className="confirmation">
      <Brand />
      <section className="card">
        <Leaf />
        <h1>Cita confirmada</h1>
        <p className="when">
          {capitalize(longDay(booked.day))}
          <strong>{booked.time}</strong>
        </p>
        <dl>
          <dt>Tratamiento</dt>
          <dd>{booked.treatment}</dd>
          <dt>Dentista</dt>
          <dd>{booked.dentist}</dd>
        </dl>
      </section>
      <Link to="/">Pedir otra cita</Link>
    </main>
  );
}
