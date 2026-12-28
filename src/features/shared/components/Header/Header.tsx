import { UpdateBadge } from "../updates/UpdatePanel";
import AppName from "./AppName";
import ThemeBtn from "./ThemeBtn";
import { Search } from "@lucide/solid";

export default function Header() {
  return (
    <header class="tg-safe-header fixed top-0 right-0 left-0 z-40 flex h-15 bg-main-light dark:bg-main-dark py-2 items-center justify-between px-5">
      <div class="flex min-w-0 items-center">
        <AppName />
      </div>
      <div class="flex shrink-0 gap-3 sm:gap-4 items-center justify-between">
        <UpdateBadge />
        <a
          href="/search"
          class="hover:bg-main/10 flex flex-col items-center justify-center gap-2 transition-all duration-200"
        >
          <Search size={20} />
        </a>
        <ThemeBtn />
      </div>
    </header>
  );
}
