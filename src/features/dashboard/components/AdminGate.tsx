import { useNavigate } from "@solidjs/router";
import { useUser } from "../../shared/context/user";
import { isAdminRole } from "../../shared/lib/roles";
import { createEffect, Show, Loading } from "solid-js";

// Allows admin and super-admin. Renders nothing for anyone else.
export default function AdminGate(props: { children?: Element }) {
  const { user } = useUser();
  const navigate = useNavigate();

  createEffect(
    () => user(),
    (currentUser) => {
      if (currentUser && !isAdminRole(currentUser.role)) {
        navigate("/", { replace: true });
      }
    },
  );

  return (
    <Loading>
      <Show
        when={isAdminRole(user()?.role)}
        fallback={<div class="text-center text-red-600">🚫 غير مصرح</div>}
      >
        {props.children}
      </Show>
    </Loading>
  );
}
