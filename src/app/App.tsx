import "@/styles/index.css";
import "@/styles/rainbow.css";
import { Router } from "./AppRoutes";
import Layout from "../features/shared/components/Layout";
import "@fontsource-variable/readex-pro/wght.css";
import "@fontsource/cairo";
import { UserProvider } from "../features/shared/context/user";
import { Toaster } from "solid-sonner";
// import "solid-devtools";

import PWAProvider from "../features/shared/components/PWAProvider";
import { initShapeTheme } from "../features/shared/hooks/useShapeTheme";
import AppErrorBoundary from "../features/shared/components/ErrorBoundary";
import { createSignal, flush, onSettled } from "solid-js";
import { checkAndMigrateIfNeeded } from "../features/quizzes/services/local/indexeddb/sync";
import { applyStoredFont } from "../features/shared/services/local/customFont";
import UpdatePanel from "../features/shared/components/updates/UpdatePanel";
import { Snowfall } from "../features/shared/components/Snow/Snowfall";
// import MaintenanceGate from "../features/shared/components/MaintenanceGate";

import { inject } from "@vercel/analytics";
import { injectSpeedInsights } from "@vercel/speed-insights";
import ThemeBtn from "@/features/shared/components/Header/ThemeBtn";

export default function App() {
  inject();
  injectSpeedInsights();
  const [theme, setTheme] = createSignal<"light" | "dark">(
    localStorage.getItem("theme") || ("light" as any),
  );
  flush();

  const handleVisibilityChange = () => {
    if (
      document.visibilityState === "visible" &&
      "serviceWorker" in navigator
    ) {
      navigator.serviceWorker.getRegistrations().then((registrations) => {
        for (const registration of registrations) {
          if (registration.waiting) {
            console.log("New version available, refreshing...");
          }
        }
      });
    }
  };

  onSettled(() => {
    initShapeTheme(); // يطبّق شكل أشكال المحاضرات المحفوظ
    applyStoredFont(); // يطبّق خط التطبيق المخصص إن وُجد (لا يوقف باقي الإقلاع)
    void checkAndMigrateIfNeeded();

    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  });

  return (
    <AppErrorBoundary>
      <UserProvider>
        {/* ثلوج متساقطة على كامل الشاشة في فترة الكريسماس */}
        <Snowfall count={55} />

        {/* <MaintenanceGate> */}
        <Toaster
          theme={theme()}
          richColors
          position="top-center"
          duration={3500}
          gap={12}
          offset={24}
          mobileOffset={{
            top: "calc(env(safe-area-inset-top) + 16px)",
            left: 16,
            right: 16,
          }}
          hotkey={["altKey", "KeyT"]}
          dir="rtl"
          swipeDirections={["top", "left", "right"]}
          containerAriaLabel="الإشعارات"
        />

        <UpdatePanel />
        <Router>{(props) => <Layout {...props} />}</Router>
        {/* </MaintenanceGate> */}
        <PWAProvider />
      </UserProvider>
    </AppErrorBoundary>
  );
}
