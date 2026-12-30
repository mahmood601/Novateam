import { createEffect, Loading, onSettled, Show } from "solid-js";
import type { JSX } from "@solidjs/web";
import Header from "./Header/Header";
import { useIsRouting, useLocation, useNavigate } from "@solidjs/router";
import { Links } from "./Header/Links";
import { Snowfall } from "./Snow/Snowfall";
import {
  PrivacyPageSkeleton,
  SettingsPageSkeleton,
  StatusPageSkeleton,
} from "./PageSkeletons";
import {
  getTelegramWebApp,
  isTelegramMiniApp,
  parseTelegramStartRoute,
  setTelegramClosingConfirmation,
} from "../lib/telegram";

const SNOW_MAIN_PATHS = new Set([
  "/",
  "/profile",
  "/stats",
  "/settings",
  "/landing",
]);

const RESERVED_SINGLE_SEGMENTS = new Set([
  "dashboard",
  "search",
  "status",
  "privacy",
  "print",
  "auth",
]);

const TG_ROOT_PATHS = new Set(["/", "/landing", "/auth/callback"]);

let handledStartAppDeepLink = false;

/**
 * السماح بتأثير الثلوج فقط في الصفحات الرئيسية وقوائم المواد/المحاضرات.
 * يُعطَّل تلقائياً داخل المحرر، الطباعة، قارئ المحاضرات، وجميع صفحات الاختبارات.
 */
function isSnowAllowedPath(pathname: string): boolean {
  const clean = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  if (SNOW_MAIN_PATHS.has(clean)) return true;

  const segments = clean.split("/").filter(Boolean);
  // قائمة اختيار وضع المادة /:subject (مع استثناء المسارات المحجوزة)
  if (segments.length === 1 && !RESERVED_SINGLE_SEGMENTS.has(segments[0])) {
    return true;
  }
  // قائمة المحاضرات /:subject/lectures فقط (وليس قارئ المحاضرة /:subject/lectures/:seasonId)
  if (segments.length === 2 && segments[1] === "lectures") {
    return true;
  }
  return false;
}

export default function Layout(props: { children: JSX.Element }) {
  const loc = useLocation();
  const navigate = useNavigate();
  const location = () => loc.pathname;
  const quizMode = () =>
    location().includes("/quiz") && !location().includes("/edit-quiz");
  const isMainPages = () =>
    location().includes("/stats") ||
    location().includes("/settings") ||
    location().includes("/dashboard") ||
    location().includes("/profile");
  const showSnow = () => isSnowAllowedPath(location());

  // True while a navigation is pending (e.g. a lazy page is still loading).
  // The router keeps the old page on screen until then, so without this the
  // tap on a link looks like it did nothing.
  const isRouting = useIsRouting();

  // روابط تلجرام العميقة (startapp): توجيه لمرة واحدة عند فتح التطبيق
  onSettled(() => {
    if (handledStartAppDeepLink || !isTelegramMiniApp()) return;
    handledStartAppDeepLink = true;
    const target = parseTelegramStartRoute();
    if (target && target !== location()) {
      navigate(target, { replace: true });
    }
  });

  // زر الرجوع الأصلي في تلجرام (BackButton) مرتبط بـ @solidjs/router
  onSettled(() => {
    if (!isTelegramMiniApp()) return;
    const backBtn = getTelegramWebApp()?.BackButton;
    if (!backBtn) return;

    const handleBack = () => {
      if (window.history.length > 1) {
        navigate(-1);
      } else {
        navigate("/", { replace: true });
      }
    };

    backBtn.onClick(handleBack);
    return () => {
      backBtn.offClick(handleBack);
      backBtn.hide();
    };
  });

  createEffect(
    () => {
      const clean =
        location().length > 1 ? location().replace(/\/+$/, "") : location();
      return !TG_ROOT_PATHS.has(clean);
    },
    (shouldShow) => {
      if (!isTelegramMiniApp()) return;
      const backBtn = getTelegramWebApp()?.BackButton;
      if (!backBtn) return;
      if (shouldShow) {
        backBtn.show();
      } else {
        backBtn.hide();
      }
    },
  );

  // حماية جلسة الاختبار برسالة تأكيد الإغلاق داخل تلجرام فقط أثناء /quiz
  createEffect(
    () => quizMode(),
    (inQuiz) => {
      setTelegramClosingConfirmation(inQuiz);
      return () => {
        if (inQuiz) setTelegramClosingConfirmation(false);
      };
    },
  );

  const hideChrome = () =>
    quizMode() ||
    location().includes("/search") ||
    location().includes("/weak") ||
    location().includes("/landing") ||
    location().includes("/editor") ||
    location().includes("/print") ||
    location().includes("/favorite");

  return (
    <div
      class={`${hideChrome() ? "tg-page-offset-bare" : "tg-page-offset"} dark:bg-main-dark bg-main-light relative min-h-dvh`}
    >
      <Show when={showSnow()}>
        <Snowfall count={25} />
      </Show>
      <Show when={isRouting()}>
        <div
          class="bg-main pointer-events-none fixed inset-x-0 top-0 z-[9999] h-1 animate-pulse"
          role="progressbar"
          aria-label="جاري التحميل"
        />
      </Show>
      {hideChrome() ? null : (
        <>
          <Header />
          {location() === "/" || (isMainPages() && !location().includes("/edit-quiz")) ? <Links /> : null}
        </>
      )}
      <Loading
        fallback={
          <Show
            when={!location().includes("/status")}
            fallback={<StatusPageSkeleton />}
          >
            <Show
              when={!location().includes("/settings")}
              fallback={<SettingsPageSkeleton />}
            >
              <Show
                when={!location().includes("/privacy")}
                fallback={<PrivacyPageSkeleton />}
              >
                <div class="flex min-h-[60vh] items-center justify-center">
                  <span class="border-main h-8 w-8 animate-spin rounded-full border-2 border-t-transparent" />
                </div>
              </Show>
            </Show>
          </Show>
        }
      >
        {props.children}
      </Loading>
    </div>
  );
}
