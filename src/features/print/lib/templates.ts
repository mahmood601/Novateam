// سجلات القوالب. لإضافة قالب جديد: أضف مدخلاً في COVERS أو HEADERS أو TOCS فقط،
// وتظهر في اللوحة الجانبية تلقائياً.
import { escapeHtml as E } from "@/features/shared/lib/sanitizeHtml";
import type { Meta } from "./types";

// لوحة ألوان نوفا الرسمية + ألوان متناغمة للطباعة
export const PAL: Record<string, [string, string, string]> = {
  teal: ["#079494", "#056f6f", "زمردي"],
  rose: ["#d00054", "#a60043", "وردي داكن"],
  blue: ["#3399ff", "#297acc", "أزرق"],
  orange: ["#ff9933", "#cc7a29", "برتقالي"],
  green: ["#00b050", "#008d40", "أخضر"],
  purple: ["#cc00ff", "#a300cc", "بنفسجي"],
  yellow: ["#bf8f00", "#997200", "ذهبي"],
  pink: ["#ff3bff", "#cc2fcc", "زهري"],
  magenta: ["#ec008c", "#991f60", "ماجنتا نوفا"],
};

// ترتيب التوزيع التلقائي لألوان نوفا على الأقسام (ألوان متباينة بصرياً)
export const NOVA_CYCLE = ["teal", "rose", "blue", "orange", "green", "purple", "yellow", "pink"] as const;

export const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
// لون نص مقروء فوق لون الخلفية (يحلّ مشكلة الأبيض على البرتقالي)
export const ink = (h: string) => {
  const [r, g, b] = rgb(h);
  return r * 0.299 + g * 0.587 + b * 0.114 > 160 ? "#111" : "#fff";
};

/** يُحوّل مفتاح لون إلى متغيرات CSS جاهزة للطباعة أو المعاينة */
export function resolveColorVars(colorKey: string, eco: boolean) {
  const P0 = PAL[colorKey] ?? PAL.teal;
  const c = eco ? "#e5e5e5" : P0[0];
  const d = eco ? "#000" : P0[1];
  const [r, g, b] = rgb(P0[0]);
  return {
    c,
    d,
    ink: eco ? "#000" : ink(c),
    soft: eco ? "#f4f4f4" : `rgba(${r},${g},${b},.10)`,
    soft2: eco ? "#fff" : `rgba(${r},${g},${b},.05)`,
  };
}

export function colorVarsCss(colorKey: string, eco: boolean): string {
  const v = resolveColorVars(colorKey, eco);
  return `--c:${v.c};--d:${v.d};--ink:${v.ink};--soft:${v.soft};--soft2:${v.soft2}`;
}

export interface GroupStat { name: string; count: number; color?: string }
export interface Ctx {
  total: number;
  qn: number;
  groups: GroupStat[];
}
export interface TocEntry { t: string; p: number; count?: number; color?: string }

// غلاف الأسئلة/الدورات بهوية نوفا البصرية الكاملة.
export const COVERS: Record<string, { n: string; f: (m: Meta, c: Ctx, eco?: boolean) => string }> = {
  exam: {
    n: "غلاف الأسئلة",
    f: (m, c, eco = false) => {
      const MAX_CHIPS = 16;
      const shown = c.groups.slice(0, MAX_CHIPS);
      const rest = c.groups.length - shown.length;
      const chipStyle = (g: GroupStat) =>
        !eco && g.color ? ` style="${colorVarsCss(g.color, false)};border-color:var(--d)"` : "";
      const dotHtml = (g: GroupStat) =>
        !eco && g.color ? `<i class="cdot" style="background:var(--d)"></i>` : "";
      return `<div class="cv exm" dir="rtl">
        <div class="exm-arc"></div>
        <div class="exm-top">
          <div class="exm-logos">
            <img class="exm-nova" src="/print/image1.png" alt="Nova" onerror="this.remove()">
            <div class="tm">${E(m.team)}</div>
          </div>
          <img class="exm-uni" src="/print/image3.png" alt="" onerror="this.remove()">
        </div>

        <div class="exm-hero">
          <div class="exm-badge">${E(m.sub || "بنك الأسئلة والدورات")}</div>
          ${m.icon ? `<img class="exm-icon" src="${E(m.icon)}" alt="" onerror="this.remove()">` : ""}
          <h1>${E(m.title)}</h1>
          ${m.year ? `<div class="exm-year">${E(m.year)}</div>` : ""}
          ${m.doc ? `<div class="exm-doc">د. ${E(m.doc)}</div>` : ""}
        </div>

        <div class="exm-stats">
          <div class="exm-stat"><b>${c.qn}</b><span>سؤال</span></div>
          <div class="exm-stat"><b>${c.groups.length}</b><span>مجموعة</span></div>
          <div class="exm-stat"><b>${c.total}</b><span>صفحة</span></div>
        </div>

        ${shown.length ? `<div class="chips">${shown.map((g) => `<span${chipStyle(g)}>${dotHtml(g)}${E(g.name)}<small>${g.count}</small></span>`).join("")}${rest > 0 ? `<span class="more">+${rest} أخرى</span>` : ""}</div>` : ""}
      </div>`;
    },
  },
};

export const HEADERS: Record<string, { n: string; hd: (m: Meta) => string; ft: (m: Meta, p: number, t: number) => string }> = {
  bar: {
    n: "شريط نوفا",
    hd: (m) => `<div class="hb" dir="ltr"><img src="/print/image1.png" alt="" onerror="this.remove()"><div class="tb" dir="rtl">${E(m.title)}</div></div>`,
    ft: (m, p, t) => `<div class="fb" dir="ltr"><div class="pn"><span class="pn-num">${p}</span></div><div class="ib" dir="rtl">${E([m.sub, m.doc ? `د. ${m.doc}` : ""].filter(Boolean).join(" - "))}${m.year ? ` – ${E(m.year)}` : ""}</div></div>`,
  },
  line: {
    n: "خط بسيط",
    hd: (m) => `<div class="hl"><b>${E(m.title)}</b><span>${E(m.sub)}${m.year ? ` · ${E(m.year)}` : ""}</span></div>`,
    ft: (m, p, t) => `<div class="fl"><span>${E(m.team)}</span><b>${p} / ${t}</b></div>`,
  },
  min: {
    n: "مصغّر",
    hd: (m) => `<div class="hm"><span>${E(m.title)} · ${E(m.sub)}</span><span>${E(m.year)}</span></div>`,
    ft: (m, p, t) => `<div class="fm"><span>${E(m.team)}</span><span>${p} / ${t}</span></div>`,
  },
};

export const TOCS: Record<string, { n: string; f: ((e: TocEntry[], pageIdx?: number, pageCount?: number, eco?: boolean) => string) | null }> = {
  nova: {
    n: "نوفا (صندوق)",
    f: (e, pageIdx = 1, pageCount = 1, eco = false) => {
      const twoCols = e.length > 15;
      const swatch = (x: TocEntry) =>
        !eco && x.color ? `<i class="tdot" style="background:${(PAL[x.color] ?? PAL.teal)[1]}"></i>` : "";
      const rows = (list: TocEntry[]) =>
        `<table><thead><tr><th>ص</th><th>المحتوى</th><th>الأسئلة</th></tr></thead><tbody>${list
          .map(
            (x) =>
              `<tr><td>${x.p}</td><td dir="auto" class="ttitle">${swatch(x)}${E(x.t)}</td><td class="tcnt">${x.count ?? ""}</td></tr>`,
          )
          .join("")}</tbody></table>`;
      const mid = Math.ceil(e.length / 2);
      const inner = twoCols
        ? `<div class="tx-grid">${rows(e.slice(0, mid))}${rows(e.slice(mid))}</div>`
        : rows(e);
      const label = pageCount > 1 ? `فهرس المحتويات (${pageIdx}/${pageCount})` : "فهرس المحتويات";
      return `<div class="tc" dir="rtl"><div class="th">${label}</div><div class="tx${twoCols ? " cols2" : ""}">${inner}</div></div>`;
    },
  },
  plain: {
    n: "قائمة بنقاط",
    f: (e, pageIdx = 1, pageCount = 1, eco = false) => {
      const label = pageCount > 1 ? `فهرس المحتويات (${pageIdx}/${pageCount})` : "فهرس المحتويات";
      const twoCols = e.length > 18;
      const swatch = (x: TocEntry) =>
        !eco && x.color ? `<i class="tdot" style="background:${(PAL[x.color] ?? PAL.teal)[1]}"></i>` : "";
      return `<div class="tc" dir="rtl"><div class="pl${twoCols ? " cols2" : ""}"><h2>${label}</h2><div class="pl-list">${e
        .map(
          (x) =>
            `<div class="pl-row">${swatch(x)}<span dir="auto">${E(x.t)}</span>${x.count != null ? `<small>${x.count} س</small>` : ""}<i></i><b>${x.p}</b></div>`,
        )
        .join("")}</div></div></div>`;
    },
  },
  none: { n: "بدون فهرس", f: null },
};

// القالب الافتراضي للأسئلة: يضبط الترويسة والفهرس واللون (الغلاف ثابت)
export const QUESTIONS_PRESET = { cover: "exam", header: "bar", toc: "nova", color: "teal" } as const;
