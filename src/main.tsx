import React from "react";
import ReactDOM from "react-dom/client";
import "tdesign-react/es/style/index.css";
import "./styles/global.css";
import DocumentsPage from "./pages/kb/admin/documents/index";

const root = document.getElementById("root");
if (!root) throw new Error("missing #root");
ReactDOM.createRoot(root).render(
  <React.StrictMode>
    <DocumentsPage />
  </React.StrictMode>,
);
