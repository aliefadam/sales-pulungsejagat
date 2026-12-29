import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import App from "./App.tsx";
import { hydrate } from './lib/storage';

hydrate().catch(() => {}).finally(() => createRoot(document.getElementById("root")!).render(
  <StrictMode><App /></StrictMode>
));
