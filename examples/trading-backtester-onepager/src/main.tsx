import { createRoot } from "react-dom/client";

import { TradingBacktesterApp } from "./App";
import "./styles.css";

const rootElement = document.getElementById("root");
if (!rootElement) {
  throw new Error("Missing root element");
}

createRoot(rootElement).render(<TradingBacktesterApp />);
