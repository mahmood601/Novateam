// سجلات القوالب. لإضافة قالب جديد: أضف مدخلاً في COVERS أو HEADERS أو TOCS فقط،
// وتظهر في اللوحة الجانبية تلقائياً.
import { escapeHtml as E } from "@/features/shared/lib/sanitizeHtml";
import type { Meta } from "./types";

export const PAL: Record<string, [string, string, string]> = {
  magenta: ["#ec008c", "#991f60", "ماجنتا نوفا"],
  blue: ["#3399ff", "#297acc", "أزرق"],
  orange: ["#ff9933", "#cc7a29", "برتقالي"],
  green: ["#00b050", "#008d40", "أخضر"],
  teal: ["#079494", "#056f6f", "زمردي"],
  purple: ["#cc00ff", "#a300cc", "بنفسجي"],
  gold: ["#bf8f00", "#997200", "ذهبي"],
};
export const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
// لون نص مقروء فوق لون الخلفية (يحلّ مشكلة الأبيض على البرتقالي)
export const ink = (h: string) => {
  const [r, g, b] = rgb(h);
  return r * 0.299 + g * 0.587 + b * 0.114 > 160 ? "#111" : "#fff";
};

export interface Ctx { total: number; qn: number; groups: string[] }
export interface TocEntry { t: string; p: number }

// غلاف الأسئلة الوحيد. أغلفة «المحاضرة» و«الملخص» خاصة بطباعة المحاضرات
// (LecturePrintPanel + القالب الأساسي paged-print.css) ولا تُستخدم هنا.
export const COVERS: Record<string, { n: string; f: (m: Meta, c: Ctx) => string }> = {
  exam: {
    n: "غلاف الأسئلة",
    f: (m, c) => `<div class="cv exm"><div class="bn">${E(m.sub)}</div><h1>${E(m.title)}</h1><div style="font-size:16pt">${E(m.year)}</div>
      <div class="chips">${c.groups.map((g) => `<span>${E(g)}</span>`).join("")}</div><div class="tm">${E(m.team)}</div><div style="font-size:14pt">${c.qn} سؤال · ${c.total} صفحة</div></div>`,
  },
};

export const HEADERS: Record<string, { n: string; hd: (m: Meta) => string; ft: (m: Meta, p: number, t: number) => string }> = {
  bar: {
    n: "شريط نوفا",
    hd: (m) => `<div class="hb"><img src="/print/image1.png" onerror="this.remove()"><div class="tb"><span>${E(m.title)}</span><span>${E(m.sub)}</span></div></div>`,
    ft: (m, p) => `<div class="fb"><div class="pn">${p}</div><div class="ib"><span>${E(m.team)}</span><span>${E(m.year)}</span></div></div>`,
  },
  line: {
    n: "خط بسيط",
    hd: (m) => `<div class="hl"><b>${E(m.title)}</b><span>${E(m.year)}</span></div>`,
    ft: (_m, p) => `<div class="fl">${p}</div>`,
  },
  min: {
    n: "مصغّر",
    hd: (m) => `<div class="hm">${E(m.title)} · ${E(m.sub)}</div>`,
    ft: (m, p, t) => `<div class="fm"><span>${E(m.team)}</span><span>${p} / ${t}</span></div>`,
  },
};

export const TOCS: Record<string, { n: string; f: ((e: TocEntry[]) => string) | null }> = {
  nova: {
    n: "نوفا (صندوق)",
    f: (e) => `<div class="tc"><div class="th">فهرس المحتويات</div><div class="tx"><table>${e.map((x) => `<tr><td>${x.p}</td><td dir="auto">${E(x.t)}</td></tr>`).join("")}</table></div></div>`,
  },
  plain: {
    n: "قائمة بنقاط",
    f: (e) => `<div class="tc"><div class="pl"><h2>فهرس المحتويات</h2>${e.map((x) => `<div><span dir="auto">${E(x.t)}</span><i></i><b>${x.p}</b></div>`).join("")}</div></div>`,
  },
  none: { n: "بدون فهرس", f: null },
};

// القالب الافتراضي للأسئلة: يضبط الترويسة والفهرس واللون (الغلاف ثابت)
export const QUESTIONS_PRESET = { cover: "exam", header: "min", toc: "nova", color: "teal" } as const;
