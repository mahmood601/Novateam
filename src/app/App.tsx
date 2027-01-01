import "@/styles/index.css";
import { Router } from "./AppRoutes";
import Layout from "../features/shared/components/Layout";
import "@fontsource-variable/readex-pro/wght.css";
import { UserProvider } from "../features/shared/context/user";
import { Toaster } from "solid-sonner";
// import "solid-devtools";

import PWAProvider from "../features/shared/components/PWAProvider";
import { initShapeTheme } from "../features/shared/hooks/useShapeTheme";
import AppErrorBoundary from "../features/shared/components/ErrorBoundary";
import { createSignal, flush, onSettled } from "solid-js";
import { checkAndMigrateIfNeeded } from "../features/quizzes/services/local/indexeddb/sync";
import { applyStoredFont } from "../features/shared/services/local/customFont";
import { initTelegramMiniApp } from "../features/shared/lib/telegram";
import UpdatePanel from "../features/shared/components/updates/UpdatePanel";
// import MaintenanceGate from "../features/shared/components/MaintenanceGate";

import { inject } from "@vercel/analytics";
import { injectSpeedInsights } from "@vercel/speed-insights";

function scheduleIdle(task: () => void, fallbackMs = 1500): () => void {
  if ("requestIdleCallback" in window) {
    const id = window.requestIdleCallback(task, { timeout: 3000 });
    return () => window.cancelIdleCallback(id);
  }
  const timer = window.setTimeout(task, fallbackMs);
  return () => window.clearTimeout(timer);
}

export default function App() {
  const readInitialTheme = (): "light" | "dark" => {
    try {
      const saved = localStorage.getItem("theme");
      if (saved === "dark" || saved === "light") return saved;
    } catch {
      // Ignore storage errors in strict privacy modes / WebViews.
    }
    return document.documentElement.classList.contains("dark") ? "dark" : "light";
  };

  const [theme, setTheme] = createSignal<"light" | "dark">(readInitialTheme());
  flush();

  onSettled(() => {
    initTelegramMiniApp(); // يهيّئ Telegram Mini App عند التشغيل داخل تلجرام فقط
    initShapeTheme(); // يطبّق شكل أشكال المحاضرات المحفوظ
    applyStoredFont(); // يطبّق خط التطبيق المخصص إن وُجد (يتخطى IndexedDB إن لم يكن مفعّلاً)

    // تأجيل المهام غير الحرجة حتى خمول المتصفح للحفاظ على سرعة الرسم الأولي
    const cancelIdle = scheduleIdle(() => {
      inject();
      injectSpeedInsights();
      void checkAndMigrateIfNeeded();
      // Request persistent storage so mobile OSes are less likely to evict IndexedDB/localStorage.
      void navigator.storage?.persist?.().catch(() => {});
    }, 2000);

    const syncToasterTheme = () => {
      setTheme(document.documentElement.classList.contains("dark") ? "dark" : "light");
    };
    const themeObserver = new MutationObserver(syncToasterTheme);
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class"],
    });

    return () => {
      cancelIdle();
      themeObserver.disconnect();
    };
  });

  return (
    <AppErrorBoundary>
      <UserProvider>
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
