import "@fontsource-variable/bricolage-grotesque";
import "@fontsource/atkinson-hyperlegible/400.css";
import "@fontsource/atkinson-hyperlegible/700.css";
import "./styles.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Navigate, Route, Routes } from "react-router";
import { Booking } from "./Booking";
import { Confirmation } from "./Confirmation";
import { Login } from "./Login";
import { Panel } from "./Panel";
import { PatientPage } from "./PatientPage";
import { Patients } from "./Patients";
import { Prices } from "./Prices";
import { QuotePage } from "./QuotePage";
import { StaffLayout } from "./StaffLayout";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Booking />} />
        <Route path="/confirmada" element={<Confirmation />} />
        <Route path="/acceso" element={<Login />} />
        <Route element={<StaffLayout />}>
          <Route path="/panel" element={<Panel />} />
          <Route path="/pacientes" element={<Patients />} />
          <Route path="/pacientes/:id" element={<PatientPage />} />
          <Route path="/pacientes/:id/presupuestos/:quoteId" element={<QuotePage />} />
          <Route path="/tarifa" element={<Prices />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  </StrictMode>,
);
