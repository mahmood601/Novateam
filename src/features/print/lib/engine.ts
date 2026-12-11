// محرك تقطيع الأسئلة على صفحات A4 بالقياس الفعلي.
// الفكرة: نرسم كل كتلة (سؤال/زوج/صح-خطأ) داخل حاوية مخفية بنفس العرض والخط،
// نقرأ ارتفاعها، ثم نوزّعها على الصفحات حسب المساحة الفعلية المتاحة.
import { escapeHtml as E } from "@/features/shared/lib/sanitizeHtml";
import { COVERS, HEADERS, TOCS, PAL, ink, rgb } from "./templates";
import type { Meta, PQ, PageStatus, Settings } from "./types";

const L = "abcde", U = "ABCDE", MAXKEY = 30, PER_ROW = 15;
const isTF = (q: PQ) => q.type ? q.type === "tf" : q.o.length === 2 && /^(صح|صحيح|خطأ|خاطئ)$/.test(q.o[0].trim());

interface Block { k: "row" | "tf" | "band" | "sub" | "ps"; html: string; tfr?: string; t?: string; qs: PQ[]; keep?: boolean; brk?: boolean; h: number }

export async function renderPages(o: {
  root: HTMLElement; pages: HTMLElement; sb: HTMLElement;
  qs: PQ[]; st: Settings; meta: Meta; stale: () => boolean;
}): Promise<{ status: PageStatus[]; total: number } | null> {
  const { root, pages: R, sb, st, meta } = o;
  await document.fonts.ready; // القياس قبل تحميل الخط يعطي أرقاماً خاطئة
  if (o.stale()) return null;

  // ---------- مساعدات HTML ----------
  const card = (q: PQ) => `<div class="qc"><div class="qh"><b>${q.n}.</b><span dir="auto">${E(q.q)}</span>${st.tag && q.tag ? `<small class="tag">${E(q.tag)}</small>` : ""}</div><div class="qb">${q.img ? `<img src="${E(q.img)}">` : ""}${q.o.map((t, i) => `<div class="o${st.hl && i === q.a ? " ok" : ""}"><b>${L[i]}.</b><span dir="auto">${E(t)}</span></div>`).join("")}</div></div>`;
  const rowH = (qs: PQ[], mid = false) => `<div class="row ${mid ? "mid" : ""}" style="--n:${mid ? 1 : qs.length}">${qs.map(card).join("")}</div>`;
  const tfRow = (q: PQ) => `<tr><td class="ts"><b>${q.n}.</b> <span dir="auto">${E(q.q)}</span></td><td class="tk">${st.hl ? U[q.a] : ""}</td></tr>`;
  const TT = '<div class="tt">أجب بـ صح (A) أو خطأ (B) :</div>';

  // قياس دفعة واحدة: نكتب كل القطع ثم نقرأ الارتفاعات في تمريرة واحدة (reflow واحد)
  const meas = async (htmls: string[], w: number) => {
    sb.style.width = w + "px";
    sb.innerHTML = htmls.map((h) => `<div>${h}</div>`).join("");
    await Promise.all([...sb.querySelectorAll("img")].map((i) => (i as HTMLImageElement).decode().catch(() => 0)));
    return [...sb.children].map((e) => e.getBoundingClientRect().height);
  };

  const keyHtml = (bl: Block[]) => {
    const a = bl.flatMap((b) => b.qs); let h = "";
    for (let i = 0; i < a.length; i += PER_ROW) {
      const c = a.slice(i, i + PER_ROW);
      h += `<table class="kt"><tr>${c.map((q) => `<th>${q.n}</th>`).join("")}</tr><tr>${c.map((q) => `<td>${U[q.a]}</td>`).join("")}</tr></table>`;
    }
    return h;
  };
  const bodyHtml = (bl: Block[]) => {
    let out = "", tf = "";
    const flush = () => { if (tf) { out += TT + `<table class="tf">${tf}</table>`; tf = ""; } };
    for (const b of bl) { if (b.k === "tf") tf += b.tfr; else { flush(); out += `<div>${b.html}</div>`; } }
    flush(); return out;
  };
  const H = HEADERS[st.tpl.header] ?? HEADERS.bar;
  const keysCls = st.key === "bottom" || st.key === "flip" ? (st.key === "flip" ? "flip" : "") : "off";
  const sheet = (bl: Block[] | null, p: number, t: number, i = -1) =>
    `<section class="sheet pg fx" ${i >= 0 ? `data-i="${i}"` : ""}><div>${H.hd(meta)}</div><div class="body">${bl ? bodyHtml(bl) : ""}</div><div class="keys ${keysCls}">${bl ? keyHtml(bl) : ""}</div>${H.ft(meta, p, t)}</section>`;

  // ---------- المتغيرات ----------
  const P0 = PAL[st.color] ?? PAL.magenta, c = st.eco ? "#e5e5e5" : P0[0], d = st.eco ? "#000" : P0[1];
  root.style.setProperty("--fs", st.fs + "px"); root.style.setProperty("--lh", String(st.lh));
  R.style.cssText += `;--c:${c};--d:${d};--ink:${st.eco ? "#000" : ink(c)};--soft:${st.eco ? "#fff" : `rgba(${rgb(P0[0])},.12)`}`;
  R.classList.toggle("eco", st.eco);

  // ---------- مساحة المحتوى الفعلية من صفحة فارغة (لا أرقام تقديرية) ----------
  sb.style.width = "auto"; sb.innerHTML = sheet(null, 1, 1);
  const bd = sb.querySelector(".body") as HTMLElement, W = bd.clientWidth - 1, CAP = bd.clientHeight - 4;

  // ---------- بناء الكتل ----------
  let n = 0; const qs = o.qs.map((q) => ({ ...q, n: ++n, tf: isTF(q), long: false }));
  // "السؤال الطويل" بالقياس: نرسم كل سؤال بنصف العرض ونقارن ارتفاعه
  const hh = await meas(qs.map((q) => (q.tf ? "" : card(q))), (W - 8) / 2);
  qs.forEach((q, i) => { q.long = !q.tf && (hh[i] > st.fs * st.lh * 9 || !!q.img || !!q.passage); });
  const B: Block[] = []; let prevG: string | null = null, prevSG: string | null = null, prevP: string | null = null, i = 0;
  while (i < qs.length) {
    const q = qs[i];
    if (q.g && q.g !== prevG) { B.push({ k: "band", t: q.g, html: `<h1 class="band">${E(q.g)}</h1>`, qs: [], keep: true, brk: st.np && prevG !== null, h: 0 }); prevG = q.g; prevSG = null; }
    if (q.sg && q.sg !== prevSG) { B.push({ k: "sub", html: `<h5 class="band2">${E(q.sg)}</h5>`, qs: [], keep: true, h: 0 }); prevSG = q.sg; }
    if (q.passage && q.pid !== prevP) { B.push({ k: "ps", html: `<div class="ps" dir="auto">${E(q.passage)}</div>`, qs: [], keep: true, h: 0 }); prevP = q.pid ?? null; }
    if (q.tf) { B.push({ k: "tf", html: `<table class="tf">${tfRow(q)}</table>`, tfr: tfRow(q), qs: [q], h: 0 }); i++; continue; }
    const nx = qs[i + 1];
    if (!q.long && nx && !nx.tf && !nx.long && nx.g === q.g && nx.sg === q.sg) { B.push({ k: "row", html: rowH([q, nx]), qs: [q, nx], h: 0 }); i += 2; }
    else { B.push({ k: "row", html: rowH([q], !q.long), qs: [q], h: 0 }); i++; }
  }
  const hs = await meas(B.map((b) => b.html), W); B.forEach((b, j) => (b.h = Math.ceil(hs[j]) + 2));
  const tt = Math.ceil((await meas([TT], W))[0]) + 4;
  if (o.stale()) return null;

  // ---------- التقطيع (greedy مع keep-with-next للعناوين والمقالات) ----------
  const P: { bl: Block[]; used: number; n: number }[] = []; let cur: (typeof P)[number] | null = null;
  const newPage = () => { cur = { bl: [], used: 0, n: 0 }; P.push(cur); };
  B.forEach((b, j) => {
    const tfx = () => (b.k === "tf" && cur?.bl[cur.bl.length - 1]?.k !== "tf" ? tt : 0);
    const nxt = b.keep ? B[j + 1]?.h ?? 0 : 0;
    if (!cur || (cur.bl.length && (b.brk || cur.used + b.h + tfx() + nxt > CAP || cur.n + b.qs.length > MAXKEY))) newPage();
    cur!.used += b.h + tfx(); cur!.n += b.qs.length; cur!.bl.push(b);
  });

  // ---------- الغلاف والفهرس والصفحات ----------
  const groups = [...new Set(qs.map((q) => q.g).filter(Boolean))] as string[];
  const tocT = TOCS[st.tpl.toc]; const useToc = !!tocT?.f && groups.length > 0, fp = 1 + (useToc ? 1 : 0);
  const endPages = st.key === "end" ? Math.ceil(n / 120) : 0, total = fp + P.length + endPages;
  const ent: { t: string; p: number }[] = [];
  P.forEach((pg, k) => pg.bl.forEach((b) => { if (b.k === "band") ent.push({ t: b.t!, p: fp + k + 1 }); }));

  let h = `<section class="sheet cvr">${COVERS.exam.f(meta, { total, qn: n, groups })}</section>`;
  if (useToc) h += `<section class="sheet cvr">${tocT.f!(ent.slice(0, 28))}</section>`;
  P.forEach((pg, k) => (h += sheet(pg.bl, fp + k + 1, total, k)));
  if (endPages) {
    const all = P.flatMap((p) => p.bl.flatMap((b) => b.qs));
    for (let k = 0; k < endPages; k++)
      h += `<section class="sheet pg fx"><div>${H.hd(meta)}</div><div class="body"><div class="band">مفتاح الإجابات</div><div class="ans">${all.slice(k * 120, k * 120 + 120).map((q) => `<div>${q.n} — <b>${U[q.a]}</b></div>`).join("")}</div></div>${H.ft(meta, fp + P.length + k + 1, total)}</section>`;
  }
  R.innerHTML = h;

  // كشف الفائض: بدل القص الصامت نُنبّه المستخدم
  const status = [...R.querySelectorAll<HTMLElement>(".pg[data-i]")].map((s) => {
    const b = s.querySelector(".body") as HTMLElement, k = +s.dataset.i!;
    return { page: fp + k + 1, fill: Math.round((P[k].used / CAP) * 100), over: b.scrollHeight > b.clientHeight + 1 };
  });
  return { status, total };
}
