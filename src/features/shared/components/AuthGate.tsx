import { Show, createEffect } from "solid-js";
import type { JSX } from "@solidjs/web";
import { useNavigate } from "@solidjs/router";
import { useUser } from "../context/user";
import { isTelegramMiniApp } from "../lib/telegram";

type Props = {
  children: JSX.Element;
};

export default function AuthGate(props: Props) {
  const { user, isLoading, loginWithTelegramInitData } = useUser();
  const navigate = useNavigate();
  const inTelegram = isTelegramMiniApp();

  // خارج تلجرام: غير مسجل → يروح للـ Landing كالمعتاد.
  // داخل تلجرام: لا نحوله إلى Landing أبداً.
  createEffect(
    () => !inTelegram && !isLoading() && !user(),
    (shouldRedirect) => {
      if (shouldRedirect) {
        navigate("/landing", { replace: true });
      }
    },
  );

  return (
    <Show
      when={user() || !isLoading()}
      fallback={
        <div
          class="bg-base-light dark:bg-base-dark flex min-h-dvh flex-col items-center justify-center gap-3 px-6 text-center"
          dir="rtl"
        >
          <span class="border-main size-9 animate-spin rounded-full border-3 border-t-transparent" />
          <p class="text-ink-light dark:text-ink-dark text-sm font-bold">
            {inTelegram ? "جاري الدخول عبر تلجرام..." : "جاري التحميل..."}
          </p>
        </div>
      }
    >
      <Show
        when={user()}
        fallback={
          <Show when={inTelegram}>
            <div
              class="bg-base-light dark:bg-base-dark flex min-h-dvh flex-col items-center justify-center gap-4 px-6 text-center"
              dir="rtl"
            >
              <p class="text-ink-light dark:text-ink-dark text-base font-black">
                تعذّر إكمال تسجيل الدخول
              </p>
              <p class="text-ink-muted-light dark:text-ink-muted-dark max-w-xs text-xs leading-relaxed">
                تأكد من اتصالك بالإنترنت أو أعد المحاولة للدخول إلى حسابك.
              </p>
              <button
                type="button"
                onClick={() => void loginWithTelegramInitData()}
                class="bg-main rounded-2xl px-6 py-2.5 text-sm font-bold text-white shadow-sm"
              >
                إعادة المحاولة
              </button>
            </div>
          </Show>
        }
      >
        {props.children}
      </Show>
    </Show>
  );
}
