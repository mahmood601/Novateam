import { Show } from "solid-js";
import { ChevronLeft, ChevronRight } from "@lucide/solid";

export interface PagerLink {
  href: string;
  title: string;
}

interface Props {
  prev?: PagerLink;
  next?: PagerLink;
}

// RTL: أول عنصر يكون على اليمين (السابقة)، والثاني على اليسار (التالية)
export default function LecturePager(props: Props) {
  return (
    <Show when={props.prev || props.next}>
      <nav dir="rtl" aria-label="التنقل بين المحاضرات" class="lecture-pager">
        <Show
          when={props.prev}
          fallback={<span aria-hidden="true" class="lecture-pager__spacer" />}
        >
          {(prev) => (
            <a href={prev().href} rel="prev" class="lecture-pager__card">
              <span class="lecture-pager__label">
                <ChevronRight size={16} aria-hidden="true" /> السابقة
              </span>
              <span class="lecture-pager__title">{prev().title}</span>
            </a>
          )}
        </Show>

        <Show
          when={props.next}
          fallback={<span aria-hidden="true" class="lecture-pager__spacer" />}
        >
          {(next) => (
            <a
              href={next().href}
              rel="next"
              class="lecture-pager__card lecture-pager__card--next"
            >
              <span class="lecture-pager__label">
                التالية <ChevronLeft size={16} aria-hidden="true" />
              </span>
              <span class="lecture-pager__title">{next().title}</span>
            </a>
          )}
        </Show>
      </nav>
    </Show>
  );
}
