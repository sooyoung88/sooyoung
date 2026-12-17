// 신분증 + 기초안전보건교육증 부분만 찾아 자를 위치(비율)를 돌려줍니다
const API_KEY = process.env.ANTHROPIC_API_KEY;
const MODEL = process.env.CLAUDE_MODEL || "claude-sonnet-5-5";

const SYSTEM = `당신은 건설현장 서류용 사진을 정리하는 보조자입니다. 사진에는 신분증(주민등록증·운전면허증 등)과 건설업 기초안전보건교육 이수증(카드 실물 또는 휴대폰 화면에 띄운 것)이 놓여 있고, 책상·바닥·손·주변 물건 같은 불필요한 여백이 함께 찍혀 있습니다.
할 일: 신분증과 교육이수증이 보이는 부분 전체를 빠짐없이 포함하는 가장 작은 직사각형 하나를 찾습니다.
- 휴대폰에 띄운 경우 그 휴대폰 화면(필요하면 휴대폰 전체)이 들어가게 합니다. 책상, 바닥, 신발, 서류 등 관련 없는 부분은 최대한 제외합니다.
- 카드 글씨와 얼굴이 잘리면 안 되므로 사방으로 사진 크기의 1~2% 정도 여유를 둡니다.
- 좌표는 사진 왼쪽 위를 (0,0), 오른쪽 아래를 (1,1)로 한 비율입니다.
- 신분증이나 교육이수증으로 보이는 것이 없으면 found를 false로 합니다. 억지로 찾지 마세요.
JSON만 출력합니다(설명·마크다운 금지): {"found":true,"box":{"x":0.08,"y":0.20,"w":0.85,"h":0.55}}`;

function parseDataUrl(u) {
  const m = /^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/.exec(u || "");
  return m ? { media_type: m[1], data: m[2] } : null;
}
function extractJson(text) {
  const c = String(text).replace(/```json|```/g, "").trim();
  const s = c.indexOf("{"), e = c.lastIndexOf("}");
  if (s < 0 || e < 0) throw new Error("AI 응답에서 JSON을 찾지 못했습니다");
  return JSON.parse(c.slice(s, e + 1));
}
function normalize(out) {
  const b = out && out.box, n = (v) => (typeof v === "number" && isFinite(v) ? v : NaN);
  if (!out || out.found === false || !b) return { found: false };
  let x = n(b.x), y = n(b.y), w = n(b.w), h = n(b.h);
  if ([x, y, w, h].some(isNaN)) return { found: false };
  x = Math.max(0, Math.min(1, x)); y = Math.max(0, Math.min(1, y));
  w = Math.min(w, 1 - x); h = Math.min(h, 1 - y);
  if (w * h < 0.06 || w < 0.15 || h < 0.1) return { found: false }; // 너무 작으면 믿지 않음
  return { found: true, box: { x, y, w, h } };
}
async function cropBox(payload) {
  if (!API_KEY) throw new Error("서버에 ANTHROPIC_API_KEY가 설정되지 않았습니다");
  const img = parseDataUrl(payload.image);
  if (!img) throw new Error("사진이 없습니다");
  const r = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "content-type": "application/json", "x-api-key": API_KEY, "anthropic-version": "2023-06-01" },
    body: JSON.stringify({ model: MODEL, max_tokens: 300, system: SYSTEM, messages: [{ role: "user", content: [{ type: "image", source: { type: "base64", media_type: img.media_type, data: img.data } }, { type: "text", text: "신분증과 교육이수증 부분만 자를 사각형을 JSON으로 알려주세요." }] }] }),
  });
  if (!r.ok) throw new Error("Claude API 오류 " + r.status + ": " + (await r.text()).slice(0, 300));
  const data = await r.json();
  return normalize(extractJson((data.content || []).filter((b) => b.type === "text").map((b) => b.text).join("")));
}
module.exports = { cropBox, normalize };
