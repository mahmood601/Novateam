// محرك تقطيع الأسئلة على صفحات A4 بالقياس الفعلي.
// الفكرة: نرسم كل كتلة (سؤال/زوج/صح-خطأ) داخل حاوية مخفية بنفس العرض والخط،
// نقرأ ارتفاعها، ثم نوزّعها على الصفحات حسب المساحة الفعلية المتاحة.
import { escapeHtml as E } from "@/features/shared/lib/sanitizeHtml";
import {
  COVERS,
  HEADERS,
  TOCS,
  NOVA_CYCLE,
  colorVarsCss,
  type GroupStat,
  type TocEntry,
} from "./templates";
import type { Meta, PQ, PageStatus, Settings } from "./types";

const L = "abcde", U = "ABCDE", MAXKEY = 30, PER_ROW = 15, TOC_PER_PAGE = 30, END_PER_PAGE = 104;
const isTF = (q: PQ) => q.type ? q.type === "tf" : q.o.length === 2 && /^(صح|صحيح|خطأ|خاطئ)$/.test(String(q.o[0] ?? "").trim());

interface Block {
  k: "row" | "tf" | "band" | "sub" | "ps";
  g?: string;
  colorKey?: string;
  html: string;
  tfr?: string;
  t?: string;
  count?: number;
  qs: PQ[];
  keep?: boolean;
  brk?: boolean;
  h: number;
}

export async function renderPages(o: {
  root: HTMLElement; pages: HTMLElement; sb: HTMLElement;
  qs: PQ[]; st: Settings; meta: Meta; stale: () => boolean;
}): Promise<{ status: PageStatus[]; total: number } | null> {
  const { root, pages: R, sb, st, meta } = o;
  await document.fonts.ready; // القياس قبل تحميل الخط يعطي أرقاماً خاطئة
  if (o.stale()) return null;

  // ---------- ترتيب المجموعات وحساب لون كل قسم ----------
  const gCounts = new Map<string, number>();
  const sgCounts = new Map<string, number>();
  o.qs.forEach((q) => {
    if (q.g) gCounts.set(q.g, (gCounts.get(q.g) ?? 0) + 1);
    if (q.g && q.sg) sgCounts.set(`${q.g}\0${q.sg}`, (sgCounts.get(`${q.g}\0${q.sg}`) ?? 0) + 1);
  });
  const groupOrder = [...gCounts.keys()];
  const getGroupColorKey = (g?: string): string => {
    if (!g || st.colorMode === "all") return st.color;
    const custom = st.groupColors?.[g];
    if (custom) return custom;
    if (st.autoCycleColors) {
      const idx = groupOrder.indexOf(g);
      return NOVA_CYCLE[(idx >= 0 ? idx : 0) % NOVA_CYCLE.length];
    }
    return st.color;
  };
  const blockStyle = (b: Block) =>
    st.colorMode === "perSection" && b.colorKey ? ` style="${colorVarsCss(b.colorKey, st.eco)}"` : "";

  // ---------- مساعدات HTML ----------
  const expHtml = (q: PQ) =>
    st.exp && q.exp?.trim() ? `<div class="qexp" dir="auto"><b>الشرح:</b> ${E(q.exp.trim())}</div>` : "";
  const card = (q: PQ) =>
    `<div class="qc"><div class="qh"><span class="qnum">${q.n}</span><span class="qt" dir="auto">${E(q.q)}</span>${st.tag && q.tag ? `<small class="tag">${E(q.tag)}</small>` : ""}</div><div class="qb">${q.img ? `<img src="${E(q.img)}" alt="">` : ""}<div class="opts">${q.o.map((t, i) => `<div class="o${st.hl && i === q.a ? " ok" : ""}"><b>${L[i]}</b><span dir="auto">${E(t)}</span></div>`).join("")}</div>${expHtml(q)}</div></div>`;
  const rowH = (qs: PQ[], mid = false) =>
    `<div class="row ${mid ? "mid" : ""}" style="--n:${mid || st.cols === 1 ? 1 : qs.length}">${qs.map(card).join("")}</div>`;
  const tfRow = (q: PQ) =>
    `<tr><td class="ts"><span class="qnum">${q.n}</span> <span dir="auto">${E(q.q)}</span>${st.tag && q.tag ? `<small class="tag tf-tag">${E(q.tag)}</small>` : ""}${expHtml(q)}</td><td class="tk">${st.hl ? U[q.a] : ""}</td></tr>`;
  const TT = '<div class="tt">أجب بـ صح (A) أو خطأ (B) :</div>';

  // قياس دفعة واحدة: نكتب كل القطع ثم نقرأ الارتفاعات في تمريرة واحدة (reflow واحد)
  const meas = async (htmls: string[], w: number) => {
    sb.style.width = w + "px";
    sb.className = `sb fx ${st.cardStyle === "classic" ? "card-classic" : "card-modern"}${st.eco ? " eco" : ""}`;
    sb.innerHTML = htmls.map((h) => `<div>${h}</div>`).join("");
    await Promise.all([...sb.querySelectorAll("img")].map((i) => (i as HTMLImageElement).decode().catch(() => 0)));
    return [...sb.children].map((e) => e.getBoundingClientRect().height);
  };

  const keyHtml = (bl: Block[]) => {
    const a = bl.flatMap((b) => b.qs);
    if (!a.length) return "";
    let h = `<div class="klbl">مفتاح الإجابات</div>`;
    for (let i = 0; i < a.length; i += PER_ROW) {
      const c = a.slice(i, i + PER_ROW);
      h += `<table class="kt"><tr>${c.map((q) => `<th>${q.n}</th>`).join("")}</tr><tr>${c.map((q) => `<td>${U[q.a]}</td>`).join("")}</tr></table>`;
    }
    return h;
  };
  const bodyHtml = (bl: Block[]) => {
    let out = "", tf = "", tfColor: string | undefined;
    const flush = () => {
      if (tf) {
        const s = st.colorMode === "perSection" && tfColor ? ` style="${colorVarsCss(tfColor, st.eco)}"` : "";
        out += `<div class="bk-tf"${s}>${TT}<table class="tf">${tf}</table></div>`;
        tf = "";
        tfColor = undefined;
      }
    };
    for (const b of bl) {
      if (b.k === "tf") {
        if (tf && tfColor !== b.colorKey) flush();
        tfColor = b.colorKey;
        tf += b.tfr;
      } else {
        flush();
        out += `<div class="bk-${b.k}"${blockStyle(b)}>${b.html}</div>`;
      }
    }
    flush();
    return out;
  };

  const H = HEADERS[st.tpl.header] ?? HEADERS.bar;
  const keysCls = st.key === "bottom" || st.key === "flip" ? (st.key === "flip" ? "flip" : "") : "off";
  const styleCls = st.cardStyle === "classic" ? "card-classic" : "card-modern";
  const sheet = (bl: Block[] | null, p: number, t: number, i = -1) =>
    `<section class="sheet pg fx ${styleCls} ${p % 2 === 0 ? "is-even" : "is-odd"}" ${i >= 0 ? `data-i="${i}"` : ""}><div>${H.hd(meta)}</div><div class="body">${bl ? bodyHtml(bl) : ""}</div><div class="keys ${keysCls}">${bl ? keyHtml(bl) : ""}</div>${H.ft(meta, p, t)}</section>`;

  // ---------- المتغيرات العامة ----------
  root.style.setProperty("--fs", st.fs + "pt");
  root.style.setProperty("--lh", String(st.lh));
  R.style.cssText += `;${colorVarsCss(st.color, st.eco)}`;
  R.classList.toggle("eco", st.eco);
  R.classList.toggle("card-classic", st.cardStyle === "classic");
  R.classList.toggle("card-modern", st.cardStyle !== "classic");

  // ---------- مساحة المحتوى الفعلية من صفحة فارغة (لا أرقام تقديرية) ----------
  sb.style.width = "auto";
  sb.className = "sb fx";
  sb.innerHTML = sheet(null, 1, 1);
  const bd = sb.querySelector(".body") as HTMLElement, W = bd.clientWidth - 1, CAP = bd.clientHeight - 4;

  // ---------- بناء الكتل ----------
  let n = 0; const qs = o.qs.map((q) => ({ ...q, n: ++n, tf: isTF(q), long: false }));
  const halfW = st.cardStyle === "classic" ? (W - 8) / 2 : (W - 10) / 2;
  const hh = st.cols === 1 ? [] : await meas(qs.map((q) => (q.tf ? "" : card(q))), halfW);
  qs.forEach((q, i) => {
    const fsPx = st.fs * (96 / 72);
    q.long = st.cols === 1 || (!q.tf && (hh[i] > fsPx * st.lh * 10 || !!q.img || !!q.passage || (st.exp && !!q.exp?.trim())));
  });

  const B: Block[] = [];
  let prevG: string | null = null, prevSG: string | null = null, prevP: string | null = null;
  let i = 0;
  while (i < qs.length) {
    const q = qs[i];
    const gColor = getGroupColorKey(q.g);
    if (q.g && q.g !== prevG) {
      const cnt = gCounts.get(q.g) ?? 0;
      B.push({
        k: "band",
        g: q.g,
        colorKey: gColor,
        t: q.g,
        count: cnt,
        html: `<h1 class="band"><span>${E(q.g)}</span><small>${cnt} سؤال</small></h1>`,
        qs: [],
        keep: true,
        brk: st.np && prevG !== null,
        h: 0,
      });
      prevG = q.g;
      prevSG = null;
      prevP = null;
    }
    if (q.sg && q.sg !== prevSG) {
      const scnt = sgCounts.get(`${q.g ?? ""}\0${q.sg}`) ?? 0;
      B.push({
        k: "sub",
        g: q.g,
        colorKey: gColor,
        html: `<h5 class="band2"><span>${E(q.sg)}</span><small>${scnt} س</small></h5>`,
        qs: [],
        keep: true,
        h: 0,
      });
      prevSG = q.sg;
      prevP = null;
    }
    if (q.passage && q.pid !== prevP) {
      B.push({
        k: "ps",
        g: q.g,
        colorKey: gColor,
        html: `<div class="ps" dir="auto">${E(q.passage)}</div>`,
        qs: [],
        keep: true,
        h: 0,
      });
      prevP = q.pid ?? null;
    }
    if (q.tf) {
      B.push({
        k: "tf",
        g: q.g,
        colorKey: gColor,
        html: `<table class="tf">${tfRow(q)}</table>`,
        tfr: tfRow(q),
        qs: [q],
        h: 0,
      });
      i++;
      continue;
    }
    const nx = qs[i + 1];
    if (
      st.cols !== 1 &&
      !q.long &&
      nx &&
      !nx.tf &&
      !nx.long &&
      nx.g === q.g &&
      nx.sg === q.sg &&
      (nx.pid ?? null) === (q.pid ?? null)
    ) {
      B.push({ k: "row", g: q.g, colorKey: gColor, html: rowH([q, nx]), qs: [q, nx], h: 0 });
      i += 2;
    } else {
      B.push({ k: "row", g: q.g, colorKey: gColor, html: rowH([q], !q.long && st.cols !== 1), qs: [q], h: 0 });
      i++;
    }
  }
  const hs = await meas(B.map((b) => b.html), W);
  B.forEach((b, j) => (b.h = Math.ceil(hs[j]) + (st.cardStyle === "classic" ? 2 : 6)));
  const tt = Math.ceil((await meas([TT], W))[0]) + 4;
  if (o.stale()) return null;

  // ---------- التقطيع (greedy مع keep-with-next للعناوين والمقالات) ----------
  const P: { bl: Block[]; used: number; n: number }[] = []; let cur: (typeof P)[number] | null = null;
  const newPage = () => { cur = { bl: [], used: 0, n: 0 }; P.push(cur); };
  B.forEach((b, j) => {
    const prev = cur?.bl[cur.bl.length - 1];
    const tfx = () => (b.k === "tf" && (prev?.k !== "tf" || prev?.colorKey !== b.colorKey) ? tt : 0);
    const nxt = b.keep ? B[j + 1]?.h ?? 0 : 0;
    if (!cur || (cur.bl.length && (b.brk || cur.used + b.h + tfx() + nxt > CAP || cur.n + b.qs.length > MAXKEY))) newPage();
    cur!.used += b.h + tfx(); cur!.n += b.qs.length; cur!.bl.push(b);
  });

  // ---------- الغلاف والفهرس والصفحات ----------
  const groups: GroupStat[] = [...gCounts.entries()].map(([name, count]) => ({
    name,
    count,
    color: st.colorMode === "perSection" ? getGroupColorKey(name) : undefined,
  }));
  const tocT = TOCS[st.tpl.toc];
  const tocPages = tocT?.f && groups.length > 0 ? Math.ceil(groups.length / TOC_PER_PAGE) : 0;
  const fp = 1 + tocPages;
  const endPages = st.key === "end" ? Math.ceil(n / END_PER_PAGE) : 0;
  const total = fp + P.length + endPages;
  const ent: TocEntry[] = [];
  P.forEach((pg, k) =>
    pg.bl.forEach((b) => {
      if (b.k === "band") {
        ent.push({
          t: b.t!,
          p: fp + k + 1,
          count: b.count,
          color: st.colorMode === "perSection" ? b.colorKey : undefined,
        });
      }
    }),
  );

  let h = `<section class="sheet cvr">${COVERS.exam.f(meta, { total, qn: n, groups }, st.eco)}</section>`;
  for (let t = 0; t < tocPages; t++) {
    const slice = ent.slice(t * TOC_PER_PAGE, (t + 1) * TOC_PER_PAGE);
    h += `<section class="sheet cvr">${tocT!.f!(slice, t + 1, tocPages, st.eco)}</section>`;
  }
  P.forEach((pg, k) => (h += sheet(pg.bl, fp + k + 1, total, k)));
  if (endPages) {
    const all = P.flatMap((p) => p.bl.flatMap((b) => b.qs));
    for (let k = 0; k < endPages; k++) {
      const slice = all.slice(k * END_PER_PAGE, (k + 1) * END_PER_PAGE);
      const label = endPages > 1 ? `مفتاح الإجابات (${k + 1}/${endPages})` : "مفتاح الإجابات";
      h += `<section class="sheet pg fx ${styleCls} ${(fp + P.length + k + 1) % 2 === 0 ? "is-even" : "is-odd"}"><div>${H.hd(meta)}</div><div class="body"><h1 class="band"><span>${label}</span><small>${slice.length} إجابة</small></h1><div class="ans">${slice.map((q) => `<div><span>${q.n}</span><b>${U[q.a]}</b></div>`).join("")}</div></div>${H.ft(meta, fp + P.length + k + 1, total)}</section>`;
    }
  }
  R.innerHTML = h;

  // كشف الفائض: بدل القص الصامت نُنبّه المستخدم
  const status = [...R.querySelectorAll<HTMLElement>(".pg[data-i]")].map((s) => {
    const b = s.querySelector(".body") as HTMLElement, k = +s.dataset.i!;
    return { page: fp + k + 1, fill: Math.round((P[k].used / CAP) * 100), over: b.scrollHeight > b.clientHeight + 1 };
  });
  return { status, total };
}
