import React from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { Toaster } from "sonner";

import App from "./App";
import { AuthProvider } from "./hooks/useAuth";
import { ConnectionProvider } from "./lib/ConnectionContext";
import { ThemeProvider, useTheme } from "./lib/ThemeContext";
import { VerticalProvider } from "./lib/VerticalContext";
import "./index.css";

const Toasts = () => <Toaster position="top-center" theme={useTheme().theme} toastOptions={{ style: { fontFamily: "inherit" } }} />;

createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <BrowserRouter>
      <ThemeProvider>
        <ConnectionProvider>
          <AuthProvider>
            <VerticalProvider>
              <App />
              <Toasts />
            </VerticalProvider>
          </AuthProvider>
        </ConnectionProvider>
      </ThemeProvider>
    </BrowserRouter>
  </React.StrictMode>
);
