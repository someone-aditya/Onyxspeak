import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "../src/styles.css";
import { HashRoutedSite } from "./HashRoutedSite";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <HashRoutedSite />
  </StrictMode>,
);
