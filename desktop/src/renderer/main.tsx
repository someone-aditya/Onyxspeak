import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./styles.css";
import { App } from "./App";
import { DesktopErrorBoundary } from "./components/DesktopErrorBoundary";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <DesktopErrorBoundary>
      <App />
    </DesktopErrorBoundary>
  </StrictMode>,
);
