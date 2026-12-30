import { For, Show } from "solid-js";
import { ChevronLeft } from "@lucide/solid";

export interface BreadcrumbItem {
  label: string;
  href?: string;
}

interface Props {
  items: BreadcrumbItem[];
}

export default function LectureBreadcrumb(props: Props) {
  return (
    <nav
      dir="rtl"
      aria-label="مسار التصفح"
      class="lecture-breadcrumb"
    >
      <For each={props.items}>
        {(item, index) => (
          <>
            <Show when={index() > 0}>
              <ChevronLeft
                size={14}
                class="lecture-breadcrumb__arrow shrink-0 opacity-50"
                aria-hidden="true"
              />
            </Show>
            <Show
              when={item.href}
              fallback={
                <span class="lecture-breadcrumb__current min-w-0 truncate">
                  {item.label}
                </span>
              }
            >
              <a
                href={item.href!}
                class="lecture-breadcrumb__link shrink-0 whitespace-nowrap"
              >
                {item.label}
              </a>
            </Show>
          </>
        )}
      </For>
    </nav>
  );
}
