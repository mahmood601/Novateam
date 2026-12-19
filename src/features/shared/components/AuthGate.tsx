import { Show, createEffect } from "solid-js";
import type { JSX } from "@solidjs/web";
import { useNavigate } from "@solidjs/router";
import { useUser } from "../context/user";

type Props = {
  children: JSX.Element;
};

export default function AuthGate(props: Props) {
  const { user, isLoading } = useUser();
  const navigate = useNavigate();

  // غير مسجل → يروح للـ Landing
createEffect(
  () => !isLoading() && !user(),
  (shouldRedirect) => {
    if (shouldRedirect) {
      navigate("/landing", { replace: true });
    }
  }
);


  return (
    <Show
      when={user() || !isLoading()}
      fallback={
        <div class="flex h-screen items-center justify-center">
          <p class="text-ink-light dark:text-ink-dark">جاري التحميل...</p>
        </div>
      }
    >
      <Show when={user()}>{props.children}</Show>
    </Show>
  );
}