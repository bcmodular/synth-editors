import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Editor } from "./editor/Editor";
import "@fontsource-variable/archivo/wdth.css";
import "./styles.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Editor />
  </StrictMode>,
);
