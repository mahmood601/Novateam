import { onSettled } from "solid-js";
import { useNavigate } from "@solidjs/router";
import { supabase } from "../../services/supabase"; 

export default function AuthCallback() {
  const navigate = useNavigate();

onSettled(() => {
  let cancelled = false;

  const handleAuth = async () => {
    const { data, error } = await supabase.auth.getSession();
    if (cancelled) return;

    if (error) {
      console.error(error);
      navigate("/login");
      return;
    }

    if (data?.session) {
      navigate("/", { replace: true });
    } else {
      navigate("/login");
    }
  };

  void handleAuth();

  return () => {
    cancelled = true;
  };
});


  return <p>جاري تسجيل الدخول...</p>;
}