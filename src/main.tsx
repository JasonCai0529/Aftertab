import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { initFirebase } from "./firebase";
import { SessionProvider } from "./state/session";
import { ToastProvider } from "./state/toasts";
import { App } from "./App";
import "./styles.css";

const root = createRoot(document.getElementById("root")!);

try {
  await initFirebase();
  root.render(
    <StrictMode>
      <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <ToastProvider>
          <SessionProvider>
            <App />
          </SessionProvider>
        </ToastProvider>
      </BrowserRouter>
    </StrictMode>
  );
} catch (err) {
  console.error(err);
  root.render(
    <p className="loading" role="alert">
      The app couldn't start. Check your connection and reload the page.
    </p>
  );
}
