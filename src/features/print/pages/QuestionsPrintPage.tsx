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
import { HEADERS, NOVA_CYCLE, PAL, QUESTIONS_PRESET, TOCS } from "../lib/templates";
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
  const [secQuery, setSecQuery] = createSignal("");
  const [st, setSt] = createStore<Settings>({
    tpl: { ...QUESTIONS_PRESET },
    cardStyle: "modern",
    color: QUESTIONS_PRESET.color,
    colorMode: "all",
    autoCycleColors: true,
    groupColors: {},
    fs: 10.5,
    lh: 1.45,
    cols: "auto",
    np: true,
    eco: false,
    hl: false,
    exp: false,
    tag: true,
    yearOrder: "desc",
    qOrder: "grouped",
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
    const list = listSections(d.rows, mode(), st.yearOrder);
    const key = mode() === "season" ? "season_id" : "year_id";
    const none = d.rows.filter((r) => r[key] == null).length;
    return none
      ? [
          ...list,
          { id: UNCLASSIFIED, name: "غير مصنّفة", value: "", count: none },
        ]
      : list;
  });

  const filteredSections = createMemo(() => {
    const q = secQuery().trim().toLowerCase();
    return q ? sections().filter((s) => s.name.toLowerCase().includes(q)) : sections();
  });

  const selectedSections = createMemo(() =>
    sections().filter((s) => selected().has(s.id)),
  );

  // لون القسم الفعّال (يعكس التخصيص اليدوي أو التوزيع التلقائي أو اللون الموحّد)
  const effectiveColor = (name: string, index: number) => {
    if (st.colorMode === "all") return st.color;
    return (
      st.groupColors[name] ??
      (st.autoCycleColors ? NOVA_CYCLE[index % NOVA_CYCLE.length] : st.color)
    );
  };

  // عند وصول البيانات أو تغيير وضع التجميع: نحدد الكل ونضبط بيانات الغلاف الافتراضية
  // دون مسح القالب أو الألوان التي اختارها المستخدم.
  createEffect(
    () => [data(), mode()] as const,
    ([d, currentMode]) => {
      if (!d) return;
      const key = currentMode === "season" ? "season_id" : "year_id";
      const ids = listSections(d.rows, currentMode, st.yearOrder).map((s) => s.id);
      if (d.rows.some((r) => r[key] == null)) ids.push(UNCLASSIFIED);
      setSelected(new Set(ids));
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
  const selectAll = () => setSelected(new Set(sections().map((s) => s.id)));
  const clearAll = () => setSelected(new Set<number>());

  const assignAutoColors = () => {
    setSt((draft) => {
      draft.colorMode = "perSection";
      draft.autoCycleColors = true;
      draft.groupColors = {};
    });
  };
  const unifyColors = () => {
    setSt((draft) => {
      draft.colorMode = "all";
    });
  };
  const setSectionColor = (name: string, colorKey: string) => {
    setSt((draft) => {
      draft.colorMode = "perSection";
      draft.groupColors[name] = colorKey;
    });
  };

  const overflowPages = createMemo(
    () => status()?.status.filter((p) => p.over) ?? [],
  );

  // إصلاح تلقائي للفائض: يطبَّق فقط على الصفحات الزائدة وعلى حساب التباعد دون تغيير حجم الخط
  const autoFixOverflow = () => {
    const cur = status();
    if (!cur || !pages) return;
    const sheets = [...pages.querySelectorAll<HTMLElement>(".pg[data-i]")];
    const updated = cur.status.map((p, idx) => {
      const sheetEl = sheets[idx];
      const bodyEl = sheetEl?.querySelector<HTMLElement>(".body");
      if (!sheetEl || !bodyEl || bodyEl.scrollHeight <= bodyEl.clientHeight + 1) {
        return p;
      }
      let level = Number(sheetEl.dataset.tight ?? 0);
      while (level < 4 && bodyEl.scrollHeight > bodyEl.clientHeight + 1) {
        level += 1;
        sheetEl.dataset.tight = String(level);
      }
      const stillOver = bodyEl.scrollHeight > bodyEl.clientHeight + 1;
      return { ...p, over: stillOver };
    });
    setStatus({ ...cur, status: updated });
  };

  const jumpToPage = (pageNum: number) => {
    const sheets = pages?.querySelectorAll<HTMLElement>(".sheet");
    const target = sheets?.[pageNum - 1];
    if (!target) return;
    target.scrollIntoView({ behavior: "smooth", block: "center" });
    target.classList.remove("is-flash");
    void target.offsetWidth;
    target.classList.add("is-flash");
    window.setTimeout(() => target.classList.remove("is-flash"), 1400);
  };

  const qs = createMemo<PQ[]>(() => {
    const d = data();
    return d ? toPrintQuestions(d, mode(), selected(), st.yearOrder, st.qOrder) : [];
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
      {/* 1. التصنيف والترتيب */}
      <details class="sec" open>
        <summary>
          التصنيف والترتيب
          <span class="sec-badge">{selected().size}/{sections().length}</span>
        </summary>
        <div class="sec-body">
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
          <label>
            ترتيب الدورات
            <select
              value={st.yearOrder}
              onChange={(e) =>
                setSt((draft) => {
                  draft.yearOrder = e.currentTarget.value as Settings["yearOrder"];
                })
              }
            >
              <option value="desc">الأحدث أولاً</option>
              <option value="asc">الأقدم أولاً</option>
            </select>
          </label>
          <label>
            ترتيب الأسئلة
            <select
              value={st.qOrder}
              onChange={(e) =>
                setSt((draft) => {
                  draft.qOrder = e.currentTarget.value as Settings["qOrder"];
                })
              }
            >
              <option value="grouped">MCQ ثم صح/خطأ</option>
              <option value="original">الترتيب الأصلي</option>
            </select>
          </label>
          <input
            class="chk-search"
            type="search"
            placeholder="ابحث في الأقسام…"
            value={secQuery()}
            onInput={(e) => setSecQuery(e.currentTarget.value)}
          />
          <div class="chk-actions">
            <button type="button" onClick={selectAll}>تحديد الكل</button>
            <button type="button" onClick={clearAll}>إلغاء الكل</button>
          </div>
          <div class="chk">
            <Loading fallback={<span>جارٍ التحميل…</span>}>
              <Show
                when={!isPending(() => data())}
                fallback={<span>جارٍ التحميل…</span>}
              >
                <For each={filteredSections()}>
                  {(s, idx) => (
                    <label>
                      <input
                        type="checkbox"
                        checked={selected().has(s.id)}
                        onChange={() => toggle(s.id)}
                      />
                      <Show when={st.colorMode === "perSection" && !st.eco}>
                        <span
                          class="sc-dot"
                          style={{
                            background: (PAL[effectiveColor(s.name, idx())] ?? PAL.teal)[1],
                          }}
                        />
                      </Show>
                      <span>{s.name}</span>
                      <span class="cnt">{s.count}</span>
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
        </div>
      </details>

      {/* 2. الألوان والتصميم */}
      <details class="sec" open>
        <summary>الألوان والتصميم</summary>
        <div class="sec-body">
          <div class="seg" role="radiogroup" aria-label="نظام التلوين">
            <button
              type="button"
              class={st.colorMode === "all" ? "on" : ""}
              aria-checked={st.colorMode === "all"}
              onClick={unifyColors}
            >
              لون موحّد للكل
            </button>
            <button
              type="button"
              class={st.colorMode === "perSection" ? "on" : ""}
              aria-checked={st.colorMode === "perSection"}
              onClick={() =>
                setSt((draft) => {
                  draft.colorMode = "perSection";
                })
              }
            >
              لون لكل قسم
            </button>
          </div>

          <Show when={st.colorMode === "all"}>
            <div class="color-row">
              <span>لون نوفا</span>
              <span class="color-name">{(PAL[st.color] ?? PAL.teal)[2]}</span>
            </div>
            <div class="swatches" role="radiogroup" aria-label="لون القالب">
              <For each={Object.entries(PAL)}>
                {([k, v]) => (
                  <button
                    type="button"
                    class={`swatch${st.color === k ? " on" : ""}`}
                    style={{ background: v[0] }}
                    title={v[2]}
                    aria-label={v[2]}
                    aria-checked={st.color === k}
                    onClick={() =>
                      setSt((draft) => {
                        draft.color = k;
                      })
                    }
                  />
                )}
              </For>
            </div>
          </Show>

          <Show when={st.colorMode === "perSection"}>
            <div class="chk-actions">
              <button type="button" onClick={assignAutoColors}>توزيع تلقائي</button>
              <button type="button" onClick={unifyColors}>توحيد الكل</button>
            </div>
            <div class="sec-colors">
              <Show
                when={selectedSections().length > 0}
                fallback={<span style={{ color: "#64748b", "font-size": "11px" }}>اختر قسماً واحداً على الأقل</span>}
              >
                <For each={selectedSections()}>
                  {(s, idx) => {
                    const activeKey = () => effectiveColor(s.name, idx());
                    return (
                      <div class="sc-row">
                        <div class="sc-name">
                          <span
                            class="sc-dot"
                            style={{ background: (PAL[activeKey()] ?? PAL.teal)[1] }}
                          />
                          <span>{s.name}</span>
                        </div>
                        <div class="swatches mini">
                          <For each={NOVA_CYCLE}>
                            {(ck) => (
                              <button
                                type="button"
                                class={`swatch${activeKey() === ck ? " on" : ""}`}
                                style={{ background: PAL[ck][0] }}
                                title={PAL[ck][2]}
                                aria-label={`${s.name}: ${PAL[ck][2]}`}
                                onClick={() => setSectionColor(s.name, ck)}
                              />
                            )}
                          </For>
                        </div>
                      </div>
                    );
                  }}
                </For>
              </Show>
            </div>
          </Show>

          <label>
            نمط البطاقات
            <select
              value={st.cardStyle}
              onChange={(e) =>
                setSt((draft) => {
                  draft.cardStyle = e.currentTarget.value as Settings["cardStyle"];
                })
              }
            >
              <option value="modern">عصري (موفّر للحبر)</option>
              <option value="classic">كلاسيكي (جدول متصل)</option>
            </select>
          </label>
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
        </div>
      </details>

      {/* 3. التخطيط والمحتوى */}
      <details class="sec" open>
        <summary>التخطيط والمحتوى</summary>
        <div class="sec-body">
          <label>
            الأعمدة
            <select
              value={String(st.cols)}
              onChange={(e) =>
                setSt((draft) => {
                  draft.cols = e.currentTarget.value === "1" ? 1 : "auto";
                })
              }
            >
              <option value="auto">تلقائي (عمودان للقصيرة)</option>
              <option value="1">عمود واحد (عرض كامل)</option>
            </select>
          </label>
          <label>
            الخط
            <span class="rng">
              <input
                type="range"
                min="8"
                max="13.5"
                step=".5"
                value={st.fs}
                onInput={(e) =>
                  setSt((draft) => {
                    draft.fs = +e.currentTarget.value;
                  })
                }
              />
              <span class="val">{st.fs}pt</span>
            </span>
          </label>
          <label>
            التباعد
            <span class="rng">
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
              <span class="val">{st.lh.toFixed(2)}</span>
            </span>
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
          <label>
            إظهار الشرح/التعليل{" "}
            <input
              type="checkbox"
              checked={st.exp}
              onChange={(e) =>
                setSt((draft) => {
                  draft.exp = e.currentTarget.checked;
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
        </div>
      </details>

      {/* 4. بيانات الغلاف */}
      <details class="sec">
        <summary>بيانات الغلاف</summary>
        <div class="sec-body">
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
        </div>
      </details>

      <Show when={!props.panelMount}>
        <button class="go" onClick={() => window.print()}>
          طباعة / حفظ PDF
        </button>
      </Show>

      <div class="st">
        <Show when={status()}>
          {(s) => (
            <>
              <div class="st-sum">
                <span>{qs().length} سؤال · {s().total} صفحة</span>
              </div>
              <Show when={overflowPages().length > 0}>
                <div class="ov-alert">
                  <div>
                    <b>يوجد فائض في {overflowPages().length} صفحة.</b> انقر على رقم الصفحة لمعاينتها، أو اضغط إصلاح تلقائي.
                  </div>
                  <button type="button" class="fix-btn" onClick={autoFixOverflow}>
                    إصلاح الصفحات الزائدة (تقليص التباعد فقط)
                  </button>
                </div>
              </Show>
              <div class="st-grid">
                <For each={s().status}>
                  {(p) => (
                    <button
                      type="button"
                      class={`st-pill${p.over ? " bad" : p.fill >= 95 ? " warn" : ""}`}
                      title="الانتقال إلى هذه الصفحة"
                      onClick={() => jumpToPage(p.page)}
                    >
                      ص{p.page}: {p.over ? "فائض! " : ""}{p.fill}%
                    </button>
                  )}
                </For>
              </div>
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
