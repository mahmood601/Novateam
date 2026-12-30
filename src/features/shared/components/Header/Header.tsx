import AppName from "./AppName";
import ThemeBtn from "./ThemeBtn";
import { Search } from "@lucide/solid";

export default function Header() {
  return (
    <header class="tg-safe-header fixed top-0 right-0 left-0 z-40 flex h-15 bg-main-light dark:bg-main-dark py-2 items-center flex-row-reverse justify-between px-4 sm:px-5">
      <div class="flex min-w-0 items-center">
        <AppName />
      </div>
      <div class="flex shrink-0 gap-1.5 sm:gap-2 items-center justify-between">
        <a
          href="/search"
          aria-label="بحث"
          class="hover:bg-main/10 flex h-10 w-10 items-center justify-center rounded-full transition-all duration-200"
        >
          <Search size={20} />
        </a>
        <ThemeBtn />
      </div>
    </header>
  );
}
