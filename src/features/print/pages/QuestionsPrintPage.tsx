// طباعة أسئلة مادة (تبويب داخل «مركز الطباعة» /dashboard/:subject/print)
// البيانات من Supabase (أو IndexedDB offline) مصنّفة حسب المحاضرة أو الدورة/السنة.
import {
  createEffect,
  createMemo,
  createSignal,
  createStore,
  deep,
  For,
  isPending,
  Loading,
  onSettled,
  Show,
  snapshot,
} from "solid-js";
import { Portal } from "@solidjs/web";
import { renderPages } from "../lib/engine";
import { HEADERS, PAL, QUESTIONS_PRESET, TOCS } from "../lib/templates";
import type { Meta, PageStatus, PQ, Settings } from "../lib/types";
import {
  listSections,
  loadPrintData,
  toPrintQuestions,
  UNCLASSIFIED,
  type GroupMode,
} from "../services/printQuestions";
import "../styles/qprint.css";

const opts = (reg: Record<string, any>) =>
  Object.entries(reg).map(([k, v]) => [k, v.n ?? v[2]] as const);

export default function QuestionsPrintPage(props: {
  subjectId: string;
  /** عنصر في الشريط الجانبي تُرسم فيه إعدادات الأسئلة (Portal). */
  panelMount?: HTMLElement;
}) {
  const subjectId = () => props.subjectId;
  const data = createMemo(() => loadPrintData(subjectId()));

  // ----- الحالة -----
  const [mode, setMode] = createSignal<GroupMode>("season"); // الافتراضي: محاضرات (h1) وتحت كل محاضرة دورات (h5)
  const [selected, setSelected] = createSignal<Set<number>>(new Set());
  const [st, setSt] = createStore<Settings>({
    tpl: { ...QUESTIONS_PRESET },
    color: QUESTIONS_PRESET.color,
    fs: 12.5,
    lh: 1.5,
    np: true,
    eco: false,
    hl: false,
    tag: true,
    key: "bottom",
  });
  const [meta, setMeta] = createStore<Meta>({
    title: "",
    sub: "",
    year: "",
    doc: "",
    team: "MEDICAL • TEAM",
    icon: "",
  });
  const [status, setStatus] = createSignal<{
    status: PageStatus[];
    total: number;
  } | null>(null);
  const [zoom, setZoom] = createSignal(0.8);

  // ----- المجموعات المتاحة للتصنيف الحالي (+ "غير مصنّفة" إن وُجدت) -----
  const sections = createMemo(() => {
    const d = data();
    if (!d) return [];
    const list = listSections(d.rows, mode());
    const key = mode() === "season" ? "season_id" : "year_id";
    const none = d.rows.filter((r) => r[key] == null).length;
    return none
      ? [
          ...list,
          { id: UNCLASSIFIED, name: "غير مصنّفة", value: "", count: none },
        ]
      : list;
  });

  // عند تغيير التصنيف أو وصول البيانات: نحدد الكل، ونضبط القالب والعنوان الفرعي
  createEffect(
    () => [data(), mode()] as const,
    ([d, currentMode]) => {
      if (!d) return;
      setSelected(new Set(sections().map((s) => s.id)));
      setSt((draft) => {
        draft.tpl = { ...QUESTIONS_PRESET };
        draft.color = QUESTIONS_PRESET.color;
      });
      setMeta((draft) => {
        draft.title = d.subjectName;
        draft.year = d.year;
        draft.sub =
          currentMode === "year" ? "الدورات الامتحانية" : "أسئلة المحاضرات";
        draft.icon = `/subjectsIcons/${encodeURIComponent(subjectId())}.webp`;
      });
    },
  );

  const toggle = (id: number) => {
    const s = new Set(selected());
    s.has(id) ? s.delete(id) : s.add(id);
    setSelected(s);
  };

  const qs = createMemo<PQ[]>(() => {
    const d = data();
    return d ? toPrintQuestions(d, mode(), selected()) : [];
  });

  // ----- الرسم (debounce + إلغاء النتائج القديمة) -----
  let root!: HTMLDivElement, pages!: HTMLDivElement, sb!: HTMLDivElement;
  createEffect(
    () => {
      const q = qs();
      deep(st);
      deep(meta);
      return {
        q,
        s: structuredClone(snapshot(st)) as Settings,
        m: { ...snapshot(meta) },
      };
    },
    ({ q, s, m }) => {
      let stale = false;
      const timer = window.setTimeout(async () => {
        const r = await renderPages({
          root,
          pages,
          sb,
          qs: q,
          st: s,
          meta: m,
          stale: () => stale,
        });
        if (!stale && r) setStatus(r);
      }, 150);

      return () => {
        stale = true;
        clearTimeout(timer);
      };
    },
  );

  // تكبير المعاينة تلقائياً ليناسب عرض الشاشة (الهاتف خصوصاً)
  const fit = () =>
    setZoom(
      Math.min(0.9, ((root?.clientWidth ?? window.innerWidth) - 24) / 794),
    );
  onSettled(() => {
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  });

  const panel = (
    <div class="panel no-print">
      <h4>التصنيف</h4>
      <label>
        تجميع حسب
        <select
          value={mode()}
          onChange={(e) => setMode(e.currentTarget.value as GroupMode)}
        >
          <option value="season">المحاضرة (والدورات تحتها)</option>
          <option value="year">الدورة / السنة</option>
        </select>
      </label>
      <div class="chk">
        <Loading fallback={<span>جارٍ التحميل…</span>}>
          <Show
            when={!isPending(() => data())}
            fallback={<span>جارٍ التحميل…</span>}
          >
            <For each={sections()}>
              {(s) => (
                <label>
                  <input
                    type="checkbox"
                    checked={selected().has(s.id)}
                    onChange={() => toggle(s.id)}
                  />
                  {s.name} ({s.count})
                </label>
              )}
            </For>
          </Show>
        </Loading>
      </div>
      <label>
        وسم التصنيف الآخر{" "}
        <input
          type="checkbox"
          checked={st.tag}
          onChange={(e) =>
            setSt((draft) => {
              draft.tag = e.currentTarget.checked;
            })
          }
        />
      </label>

      <h4>القالب</h4>
      <label>
        الترويسة{" "}
        <select
          value={st.tpl.header}
          onChange={(e) =>
            setSt((draft) => {
              draft.tpl.header = e.currentTarget.value;
            })
          }
        >
          <For each={opts(HEADERS)}>
            {([k, n]) => <option value={k}>{n}</option>}
          </For>
        </select>
      </label>
      <label>
        الفهرس{" "}
        <select
          value={st.tpl.toc}
          onChange={(e) =>
            setSt((draft) => {
              draft.tpl.toc = e.currentTarget.value;
            })
          }
        >
          <For each={opts(TOCS)}>
            {([k, n]) => <option value={k}>{n}</option>}
          </For>
        </select>
      </label>
      <label>
        اللون{" "}
        <select
          value={st.color}
          onChange={(e) =>
            setSt((draft) => {
              draft.color = e.currentTarget.value;
            })
          }
        >
          <For each={opts(PAL)}>
            {([k, n]) => <option value={k}>{n}</option>}
          </For>
        </select>
      </label>

      <h4>بيانات الغلاف</h4>
      <label>
        المادة{" "}
        <input
          value={meta.title}
          onInput={(e) =>
            setMeta((draft) => {
              draft.title = e.currentTarget.value;
            })
          }
        />
      </label>
      <label>
        العنوان الفرعي{" "}
        <input
          value={meta.sub}
          onInput={(e) =>
            setMeta((draft) => {
              draft.sub = e.currentTarget.value;
            })
          }
        />
      </label>
      <label>
        السنة{" "}
        <input
          value={meta.year}
          onInput={(e) =>
            setMeta((draft) => {
              draft.year = e.currentTarget.value;
            })
          }
        />
      </label>
      <label>
        الدكتور{" "}
        <input
          value={meta.doc}
          onInput={(e) =>
            setMeta((draft) => {
              draft.doc = e.currentTarget.value;
            })
          }
        />
      </label>
      <label>
        الفريق{" "}
        <input
          value={meta.team}
          onInput={(e) =>
            setMeta((draft) => {
              draft.team = e.currentTarget.value;
            })
          }
        />
      </label>

      <h4>التخطيط</h4>
      <label>
        الخط{" "}
        <input
          type="range"
          min="10.5"
          max="15.5"
          step=".5"
          value={st.fs}
          onInput={(e) =>
            setSt((draft) => {
              draft.fs = +e.currentTarget.value;
            })
          }
        />
      </label>
      <label>
        التباعد{" "}
        <input
          type="range"
          min="1.25"
          max="1.75"
          step=".05"
          value={st.lh}
          onInput={(e) =>
            setSt((draft) => {
              draft.lh = +e.currentTarget.value;
            })
          }
        />
      </label>
      <label>
        مفتاح الإجابة
        <select
          value={st.key}
          onChange={(e) =>
            setSt((draft) => {
              draft.key = e.currentTarget.value as Settings["key"];
            })
          }
        >
          <option value="bottom">أسفل الصفحة</option>
          <option value="flip">أسفلها مقلوباً</option>
          <option value="end">في آخر الملف</option>
          <option value="none">بدون</option>
        </select>
      </label>
      <label>
        كل مجموعة بصفحة جديدة{" "}
        <input
          type="checkbox"
          checked={st.np}
          onChange={(e) =>
            setSt((draft) => {
              draft.np = e.currentTarget.checked;
            })
          }
        />
      </label>
      <label>
        وضع اقتصادي (أبيض وأسود){" "}
        <input
          type="checkbox"
          checked={st.eco}
          onChange={(e) =>
            setSt((draft) => {
              draft.eco = e.currentTarget.checked;
            })
          }
        />
      </label>
      <label>
        إظهار الحل داخل البطاقة{" "}
        <input
          type="checkbox"
          checked={st.hl}
          onChange={(e) =>
            setSt((draft) => {
              draft.hl = e.currentTarget.checked;
            })
          }
        />
      </label>

      <Show when={!props.panelMount}>
        <button class="go" onClick={() => window.print()}>
          طباعة / حفظ PDF
        </button>
      </Show>
      <div class="st">
        <Show when={status()}>
          {(s) => (
            <>
              {qs().length} سؤال · {s().total} صفحة
              <For each={s().status}>
                {(p) => (
                  <div class={{ bad: p.over }}>
                    صفحة {p.page}: {p.over ? "فائض! " : ""}
                    {p.fill}%
                  </div>
                )}
              </For>
            </>
          )}
        </Show>
      </div>
    </div>
  );

  return (
    <>
      <Show
        when={props.panelMount}
        fallback={
          <div class="qp qp-side" dir="rtl">
            {panel}
          </div>
        }
      >
        {(mount) => (
          <Portal mount={mount()}>
            <div class="qp qp-side" dir="rtl">
              {panel}
            </div>
          </Portal>
        )}
      </Show>
      <div class="qp embedded" dir="rtl" ref={root}>
        <div class="main">
          <Loading
            fallback={
              <p style={{ "text-align": "center" }}>جارٍ تحميل الأسئلة…</p>
            }
          >
            <Show
              when={!isPending(() => data())}
              fallback={
                <p style={{ "text-align": "center" }}>جارٍ تحميل الأسئلة…</p>
              }
            >
              <Show
                when={qs().length}
                fallback={
                  <p style={{ "text-align": "center" }}>
                    لا توجد أسئلة منشورة ضمن الاختيار.
                  </p>
                }
              >
                {null}
              </Show>
            </Show>
          </Loading>
          <div class="pages fx" ref={pages} style={{ "--z": zoom() }} />
        </div>
        <div class="sb fx" ref={sb} />
      </div>
    </>
  );
}
