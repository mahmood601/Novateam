/* @refresh reload */
import { render } from "@solidjs/web";
import App from "./app/App";
import { initDiagnostics } from "./features/shared/services/diagnostics";
import { initColors } from "./features/shared/lib/colorOverrides";
import { reloadOnceForChunkError } from "./features/shared/lib/lazyWithRetry";

initDiagnostics(); // logs failures to the console for debugging purposes
initColors(); // applies the saved color preset/overrides before the first paint

// معالجة أخطاء Vite عند فشل التحميل المسبق لحزمة/CSS بسبب ضعف الإنترنت أو تحديث جديد
window.addEventListener("vite:preloadError", (event) => {
  event.preventDefault();
  reloadOnceForChunkError();
});

const root = document.getElementById("root");

render(() => <App />, root!);
