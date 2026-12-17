// 협력사 산업안전보건관리비 스캔본 판독 (내역서 + 실적집계표)
const API_KEY = process.env.ANTHROPIC_API_KEY;
const MODEL = process.env.CLAUDE_MODEL || "claude-sonnet-5-5";

const SYSTEM = `당신은 건설현장의 '산업안전보건관리비' 서류를 옮겨 적는 보조자입니다. 협력사가 제출한 스캔 페이지(이미지)를 읽고 JSON만 출력합니다(설명·마크다운 금지).

페이지 종류는 3가지입니다.
1) "summary" = "OOOO년 N월 산업안전보건관리비 항목별 사용내역서". 위쪽에 건설업체명(협력사 이름), 아래쪽 표에 9개 항목(1 안전관리자 등 인건비·업무수당 / 2 안전시설비 / 3 개인보호구·안전장구 구입비 / 4 안전진단비 / 5 안전보건교육비·행사비 / 6 근로자 건강진단비 / 7 건설재해예방전문지도기관 기술지도비 / 8 본사 전담조직 근로자 임금 / 9 위험성평가 등에 따른 소요비용)별 사용계획금액·전월누계·금월사용·사용누계금액과 총계가 있습니다.
2) "ledger" = "OOOO년 N월 실적집계표". 왼쪽 '사용항목'(1~9 번호 블록)별로 년·월·일·세부내역·(규격)·수량·단가·금액·비고 줄이 있고, 블록마다 소계, 맨 아래 합계가 있습니다. 블록 안의 '내용이 적힌 줄'만 lines에 담고 빈 줄은 무시합니다. 블록 번호가 곧 항목 번호(cat 1~9)입니다.
3) "other" = 위 둘이 아닌 페이지(세금계산서, 거래명세서, 입금확인증, 사진대지, 보호구지급대장, 공문, 표지 등). 내용은 읽지 말고 kind만 "other"로 표시합니다. 단, 거래명세서·세금계산서의 공급자 상호가 눈에 띄면 vendor에 적어도 됩니다.

규칙(가장 중요)
- 숫자는 인쇄·기재된 그대로 옮깁니다. 천 단위 쉼표는 제거하고 정수로 씁니다. 추측·계산으로 값을 만들지 않습니다.
- '-' 또는 빈칸은 0이 아니라 null로 둡니다(총계 칸의 '-'는 0).
- 글씨가 흐리거나 확신이 없는 칸은 값을 null로 하고 note에 "판독불확실: 이유"를 적습니다. 억지로 채우지 않습니다.
- 줄의 날짜 년은 인쇄된 대로 두 자리(26)로 씁니다.
- 줄의 amount는 종이에 적힌 금액 칸을 그대로 씁니다(수량×단가로 다시 계산해서 덮어쓰지 않습니다).
- summary 페이지의 vendor는 맨 위 '건설업체명' 칸 글자를 그대로 씁니다. ledger 페이지에는 업체명이 없는 경우가 많으니 vendor를 null로 두고, 같은 요청 안의 summary 페이지와 짝을 짓는 것은 하지 않습니다(호출한 쪽에서 합니다).
- month는 문서 제목의 '년 월'로 "YYYY-MM" 형식으로 씁니다.

출력 형식:
{"pages":[
 {"page":1,"kind":"summary","vendor":"㈜삼정토건","month":"2026-11","summary":{"rows":[{"cat":1,"plan":6164493,"prev":6160000,"month":null,"cum":6160000}],"total":{"plan":24657971,"prev":13310000,"month":3094000,"cum":16404000}},"note":""},
 {"page":2,"kind":"ledger","vendor":null,"month":"2026-11","lines":[{"cat":3,"y":26,"m":11,"d":13,"item":"안전벨트(k2)","spec":"","qty":13,"price":150000,"amount":1950000,"note":""}],"total":3094000,"note":""},
 {"page":3,"kind":"other","vendor":null,"month":null,"note":"거래명세서"}
]}
page는 요청에서 알려준 페이지 번호를 그대로 씁니다.`;

function parseDataUrl(u) {
  const m = /^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/.exec(u || "");
  return m ? { media_type: m[1], data: m[2] } : null;
}
function extractJson(text) {
  const cleaned = String(text).replace(/```json|```/g, "").trim();
  const s = cleaned.indexOf("{"), e = cleaned.lastIndexOf("}");
  if (s < 0 || e < 0) throw new Error("AI 응답에서 JSON을 찾지 못했습니다");
  return JSON.parse(cleaned.slice(s, e + 1));
}
const num = (v) => { if (v === null || v === undefined || v === "") return null; const n = typeof v === "number" ? v : parseFloat(String(v).replace(/[,\s원]/g, "")); return Number.isFinite(n) ? n : null; };
const cat = (v) => { const n = parseInt(v, 10); return n >= 1 && n <= 9 ? n : null; };

function normalize(out, pages) {
  const asked = new Set(pages.map((p) => p.page));
  const list = (Array.isArray(out.pages) ? out.pages : []).filter((p) => asked.has(p.page));
  return list.map((p) => {
    const kind = ["summary", "ledger", "other"].includes(p.kind) ? p.kind : "other";
    const base = { page: p.page, kind, vendor: p.vendor ? String(p.vendor).slice(0, 40) : null, month: /^\d{4}-\d{2}$/.test(p.month || "") ? p.month : null, note: String(p.note || "").slice(0, 200) };
    if (kind === "summary") {
      const rows = (Array.isArray(p.summary && p.summary.rows) ? p.summary.rows : []).map((r) => ({ cat: cat(r.cat), plan: num(r.plan), prev: num(r.prev), month: num(r.month), cum: num(r.cum) })).filter((r) => r.cat);
      const t = (p.summary && p.summary.total) || {};
      const sumMonth = rows.reduce((s, r) => s + (r.month || 0), 0), totMonth = num(t.month);
      base.summary = { rows, total: { plan: num(t.plan), prev: num(t.prev), month: totMonth === null ? sumMonth : totMonth, cum: num(t.cum) } };
      base.check = totMonth !== null && totMonth !== sumMonth ? "항목별 금월사용 합(" + sumMonth + ")과 총계(" + totMonth + ")가 다릅니다" : "";
    } else if (kind === "ledger") {
      base.lines = (Array.isArray(p.lines) ? p.lines : []).map((l) => {
        const q = num(l.qty), pr = num(l.price), am = num(l.amount), calc = q !== null && pr !== null ? q * pr : null;
        return { cat: cat(l.cat), y: num(l.y), m: num(l.m), d: num(l.d), item: String(l.item || "").trim().slice(0, 80), spec: String(l.spec || "").trim().slice(0, 40), qty: q, price: pr, amount: am, calc, mismatch: am !== null && calc !== null && Math.abs(am - calc) > 1, note: String(l.note || "").slice(0, 120) };
      }).filter((l) => l.cat && (l.item || l.qty !== null || l.price !== null));
      base.total = num(p.total);
      const s = base.lines.reduce((a, l) => a + (l.amount !== null ? l.amount : l.calc || 0), 0);
      base.linesSum = s;
      base.check = base.total !== null && base.total !== s ? "줄 합계(" + s + ")와 종이 합계(" + base.total + ")가 다릅니다" : "";
    }
    return base;
  });
}

async function readFee(payload) {
  if (!API_KEY) throw new Error("서버에 ANTHROPIC_API_KEY가 설정되지 않았습니다");
  const pages = (payload.pages || []).slice(0, 6).filter((p) => parseDataUrl(p.image));
  if (!pages.length) throw new Error("읽을 페이지 이미지가 없습니다");
  const content = [];
  pages.forEach((p) => {
    const img = parseDataUrl(p.image);
    content.push({ type: "text", text: "페이지 번호 " + p.page });
    content.push({ type: "image", source: { type: "base64", media_type: img.media_type, data: img.data } });
  });
  content.push({ type: "text", text: "위 페이지를 각각 판독해 JSON으로만 답하세요." });
  const r = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "content-type": "application/json", "x-api-key": API_KEY, "anthropic-version": "2023-06-01" },
    body: JSON.stringify({ model: MODEL, max_tokens: 6000, system: SYSTEM, messages: [{ role: "user", content }] }),
  });
  if (!r.ok) throw new Error("Claude API 오류 " + r.status + ": " + (await r.text()).slice(0, 300));
  const data = await r.json();
  const text = (data.content || []).filter((b) => b.type === "text").map((b) => b.text).join("");
  return { pages: normalize(extractJson(text), pages) };
}
module.exports = { readFee, normalize };
