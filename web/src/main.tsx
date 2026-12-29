import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { QueryClientProvider } from "@tanstack/react-query";
import { queryClient } from "./lib/query";
import { AuthProvider } from "./context/AuthContext";
import { SettingsProvider } from "./context/SettingsModal";
import { ToastProvider } from "./context/ToastContext";
import { AdminProvider } from "./context/AdminModal";
import { LabelsProvider } from "./context/LabelsContext";
import { AiStatusProvider } from "./context/AiStatusContext";
import { TourProvider } from "./context/TourContext";
import { NotificationPrompt } from "./components/NotificationPrompt";
import { SidebarProvider } from "./context/SidebarContext";
import { App } from "./App";
import { initPwaInstallCapture } from "./lib/pwa";
import "@fontsource-variable/bricolage-grotesque/opsz.css";
import "@fontsource-variable/dm-sans/opsz.css";
import "./index.css";

initPwaInstallCapture();

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => {});
  });
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <ToastProvider>
          <AuthProvider>
            <SidebarProvider>
              <LabelsProvider>
              <AiStatusProvider>
                <SettingsProvider>
                  <AdminProvider>
                    <TourProvider>
                      <App />
                      <NotificationPrompt />
                    </TourProvider>
                  </AdminProvider>
                </SettingsProvider>
              </AiStatusProvider>
              </LabelsProvider>
            </SidebarProvider>
          </AuthProvider>
        </ToastProvider>
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>
);
