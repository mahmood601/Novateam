import { Loading, Show } from "solid-js";
import type { JSX } from "@solidjs/web";
import Header from "./Header/Header";
import { useIsRouting, useLocation } from "@solidjs/router";
import { Links } from "./Header/Links";
import { Snowfall } from "./Snow/Snowfall";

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
  const location = () => useLocation().pathname;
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

  return (
    <div class="dark:bg-main-dark bg-main-light relative max-h-screen">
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
      {quizMode() ||
      location().includes("/search") ||
      location().includes("/status") ||
      location().includes("/weak") ||
      location().includes("/landing") ||
      location().includes("/editor") ||
      location().includes("/print") ||
      location().includes("/favorite") ? null : (
        <>
          <Header />
          {location() === "/" || isMainPages() ? <Links /> : null}
        </>
      )}
      <Loading
        fallback={
          <div class="flex min-h-[60vh] items-center justify-center">
            <span class="border-main h-8 w-8 animate-spin rounded-full border-2 border-t-transparent" />
          </div>
        }
      >
        {props.children}
      </Loading>
    </div>
  );
}
