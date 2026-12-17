// 사진 분석 중계 서버 (Node.js 18 이상, 별도 설치 패키지 없음)
//
// 실행 방법
//   1) 터미널에서:  export ANTHROPIC_API_KEY="발급받은_키"      (Windows PowerShell: $env:ANTHROPIC_API_KEY="발급받은_키")
//   2) node server.js
//   3) 브라우저에서 http://localhost:3000 열기
//
// API 키는 이 서버에만 두고, HTML(브라우저)에는 절대 넣지 마세요.


const PORT = process.env.PORT || 3000;
const API_KEY = process.env.ANTHROPIC_API_KEY;
const MODEL = process.env.CLAUDE_MODEL || "claude-sonnet-5-5";
const MAIN_PAGE = "/SafetyBuild_안전서류_통합본.html";
const MAX_BODY = 25 * 1024 * 1024;

const SYSTEM = `당신은 건설현장 안전관리자의 '일일 안전보건점검 일지' 작성을 돕는 보조자입니다.
사진 1장이 점검 1건입니다. 반드시 JSON만 출력합니다(설명문, 마크다운 금지).

[1단계: 조치 전/후 판단]
- "before": 추락·낙하·협착·감전·화재 등 위험이나 불량 상태가 보이고, 그에 대한 조치(방호·정리·교체·표지 등)가 아직 되어 있지 않은 사진.
- "after": 방호장치·안전난간·덮개·표지·정리정돈 등 조치가 이루어진 결과 상태로 보이는 사진.
- 사진만으로 어느 쪽인지 확신이 없으면 "unclear"로 하고, stageReason에 이유를 씁니다. 억지로 고르지 마세요.
- 사진에 forceStage가 지정되어 있으면 그 값을 그대로 따릅니다("before" 또는 "after").
- stageReason에는 사진에서 실제로 보이는 근거를 한 문장으로 씁니다.

[2단계: 내용 작성 — 조치 전 내용(before)과 조치 후 내용(after)을 항상 세트로]
- stage가 "before"인 사진: before = 사진에서 실제 보이는 위험·불량 상태(관찰 사실). after = 그 위험에 대해 통상 취해야 할 조치 내용(제안 조치).
- stage가 "after"인 사진: after = 사진에서 실제 보이는 조치 결과(관찰 사실). before = 그 조치가 필요했던 이전 상태를 합리적으로 추정한 내용.
- stage가 "unclear"이고 forceStage도 없으면 before와 after는 빈 문자열로 둡니다.
- 사진에 보이는 사실과 추정을 섞어 단정하지 마세요. 사진에 없는 구체적 수치·날짜·인원·업체명은 쓰지 않습니다.

[문체]
- 일지 문체의 짧은 한 문장입니다. 위험은 "~ 우려", "~ 위험", "~ 미설치로 인한 추락 우려" 형태, 조치는 "~ 설치", "~ 정리", "~ 조치" 형태입니다.
  예) before: "터파기 단부 안전난간 미설치로 인한 추락 우려" / after: "터파기 단부구간 안전난간대 설치"
- "- " 기호는 붙이지 않습니다.

[장소]
- place는 사진 속 표지·구조물로 분명히 알 수 있을 때만 쓰고, 아니면 빈 문자열입니다. 사진에 hint나 place가 주어지면 그것을 존중합니다.

출력 형식:
{"cases":[{"photo":1,"stage":"before|after|unclear","stageReason":"...","place":"","before":"...","after":"..."}]}`;

const PATROL_EXAMPLES = `■ 추락-난간·단부·방호망
- 지적: 관리동 3층 야외구간 임시난간대 임의 해체로 인한 추락 위험 / 조치: 본난간대 설치 완료
- 지적: 관리동 2층 오픈구간 코킹 후 웨빙띠 해체되어 근로자 추락 위험 / 조치: 웨빙띠 재설치 완료
- 지적: 과일동 계단 열면 미장 작업 중 수직망 임의 해체로 근로자 추락 위험 / 조치: 작업 종료 후 재설치 지도
- 지적: 관리동 계단실 수직망 및 안전난간대 임의 해체로 추락 위험 / 조치: 수직망 및 난간대 재설치 완료
- 지적: 관리동 2층 오픈구간 웨빙띠 임의 해체로 인한 근로자 추락 위험 / 조치: 웨빙띠 3줄 재설치 완료
- 지적: 관리동 1층 출입구 단부 단열재를 발판으로 사용하여 전도 우려 / 조치: 단열재 제거 및 되메우기 예정
- 지적: 관리동 3층 옥외 구간 단부 웨빙띠 임의 해체로 인한 추락 위험 / 조치: 웨빙띠 재설치 완료
- 지적: 관리동 2층 외부 판넬 설치로 인한 난간 설치 불가로 통행중 추락 위험 / 조치: 해당 구간 입구 폐쇄 조치 완료
- 지적: 채소동 2층 흡음재 설치 작업중 이동식비계 난간 미설치로 인한 추락 위험 / 조치: 난간대 설치 지도 완료
■ 추락-개구부·맨홀
- 지적: 측면 원형 집수정 구름 방지 조치 미흡 / 조치: 세워서 구르지 않도록 재위치
- 지적: 과일동 기계실 집수정 개구부 덮개 설치 불량으로 인한 추락 위험 / 조치: 개구부덮개 틀에 맞게 재설치 완료
- 지적: 수산동 주변 맨홀 덮개 미설치로 인한 추락 위험 / 조치: 개구부 덮개 설치 지도
- 지적: 우수배관 맨홀 덮개 미설치로 인한 전도사고 우려 / 조치: 해당구간 본 덮개 설치 전 가설 덮개 설치 지도
- 지적: 공동배송장쪽 맨홀 개구부 추락 우려 / 조치: 맨홀 덮개 설치 및 접근금지 조치 완료
- 지적: 채소동 옆 맨홀 개구부 덮개 미설치로 인한 추락 위험 / 조치: 개구부 덮개 설치 지시
- 지적: 맨홀 개구부 덮개 미설치 / 조치: 상부 덮개 설치 완료
- 지적: 관리동 2층 EPS실 개구부 덮개 설치 불량 / 조치: 해당 오픈구간 타설 완료
- 지적: 지하1층 집수정 접근금지 미조치 / 조치: 집수정 주변 난간대 설치 완료
■ 추락·전도-비계·사다리·스카이
- 지적: 관리동 벽체 작업 중 사다리 아웃트리거 미설치로 인한 추락 위험 / 조치: 아웃트리거 설치 및 확인 완료
- 지적: 말비계 사용 중 폭 300mm 이하 말비계 사용으로 추락사고 우려 / 조치: 해당 말비계 사용 금지 조치
- 지적: 관리동 1층 출입구 발판을 단열재로 갖다두어 전도사고 발생 우려 / 조치: 유공발판으로 교체 지시 완료
- 지적: 과일동 도장 작업자 사다리 1인작업 중으로 추락 위험 / 조치: 2인1조 작업 확인
- 지적: 과일동에서 경량벽체 작업자 말비계 위 작업중 안전모 미착용 / 조치: 안전모 착용 지도
- 지적: 관급자재 업체 근로자 사다리에서 1인작업중으로 추락 위험 / 조치: 해당 작업 중지 및 2인1조 작업 지도
- 지적: 채소동 도장 제거 작업 위해 이동식비계 2단작업중 아웃트리거 미설치로 인한 전도사고 우려 / 조치: 아웃트리거, 난간 설치 확인 완료
- 지적: 수산동 스카이 작업중 안전고리 미체결로 인한 추락 위험 / 조치: 작업 중지 후 안전고리 체결 후 작업 확인
- 지적: 수산동 도장 작업중 사다리 1인작업으로 인한 추락 위험 / 조치: 아웃트리거 설치 및 2인1조 작업 지시
■ 감전·전기
- 지적: 믹서기 손잡이부분 감전예방 조치 미흡으로 인한 감전우려 / 조치: 절연테이프 보강조치 완료
- 지적: 관리동 3층 계단실 옆 전기선 피복 불량으로 인한 감전우려 / 조치: 피복 불량구간 절연테이프 보강조치 완료
- 지적: 파손된 분전반 현장 방치로 인한 타 근로자 임의조작시 감전사고 우려 / 조치: 해당업체 반출요청
- 지적: 내화팀 작업선 바닥 방치로 인한 감전사고 우려 / 조치: 해당 작업선 제거 완료
- 지적: 방수 근로자 믹서기 사용중으로 손잡이 절연테이프 일부 미설치로 인한 감전사고 우려 / 조치: 절연테이프 재설치 및 확인 완료
- 지적: 관리동 작업선 물속에 잠겨있어 감전사고 우려 됨 / 조치: 바닥에서 이격하여 재설치 지도
- 지적: 관리동 작업선 접지 누락으로 인한 감전 우려 / 조치: 접지 재설치 지도
- 지적: 바닥에 거치중인 작업선으로 인한 감전사고 우려 / 조치: 해당 작업선 절단조치 완료
- 지적: 수산동에서 사용중인 작업선 방수커버 및 접지 미설치로 감전우려 / 조치: 해당 작업선 폐기조치 완료
■ 화재·소화기·위험물
- 지적: 과일동에서 사용중인 고속절단기 소화기 미비치로 인한 화재 발생 우려 / 조치: 소화기 비치 완료
- 지적: 위험물저장소 시건장치 미실시 / 조치: 시건장치 확인 완료
- 지적: 관리동 방수구간 자재 적재중으로 MSDS 및 소화기 미비치 / 조치: MSDS, 소화기 비치 완료
- 지적: 과일동 기계실 방수 작업 중 배풍기 설치 미흡으로 인한 질식사고 우려 / 조치: 배풍기 설치 확인 완료
- 지적: 방수 자재 현장 방치로 인한 화재 사고 발생 우려 / 조치: 조속한 현장 반출 지시
- 지적: MSDS 보관 불량 / 조치: MSDS 게시 및 폐자재 정리
- 지적: 고속절단기 주변 소화기 미배치로 인한 화재발생 시 초기진압 불가 우려 / 조치: 소화기 배치 완료
- 지적: 채소동 내 용접구간 소화기 미배치로 인한 화재발생시 초기진압 불가 / 조치: 용접작업 구간 소화기 배치 완료
- 지적: 관리동 설비 용접구간 화기감시자 미배치 / 조치: 화기감시자 및 소화기 배치 완료
■ 협착·충돌·낙하(장비·양중)
- 지적: 패드 타설 시 레미콘 혼잡구간 근로자 협착 충돌 우려 / 조치: 신호수 배치 완료
- 지적: 경계석 배치 작업 중 양중물 하부 근로자 위치로 인한 낙하사고 우려 / 조치: 양중 시 근로자 머리 위로 양중 하지 않도록 교육
- 지적: 타설구간 레미콘 진입구간 신호수 미배치로 인한 협착충돌 우려 / 조치: 신호수 배치 완료
- 지적: B/H 고리 이탈 방지핀 미체결 사용 / 조치: 이탈방지핀 설치 완료
- 지적: 굴착기 작업중 경광등 미작동으로 인한 근로자 인지 저하 우려 / 조치: 경광등 작동 후 작업 확인
- 지적: 굴착기 인양고리 후크해지장치 미설치로 자재 운반 중 낙하사고 우려 / 조치: 후크해지장치 부착 확인 및 작업 시 체결 작업토록 지시
- 지적: 경계석 설치 중 굴착기로 타설작업중 버킷 하부 근로자 위치 금지 / 조치: 근로자 현장 지도 완료
- 지적: 토목에서 사용중인 굴착기 후면부 협착방지봉 미설치 / 조치: 협착방지봉 설치 지도
- 지적: 채소동 주변 굴착기 후면부에 협착방지봉 미설치로 인한 협착사고 우려 / 조치: 협착방지봉 설치 완료
■ 보호구·작업방법
- 지적: 보도블럭 설치 근로자 안전모 미착용 / 조치: 안전모 착용 지도
- 지적: 계단 석재 시공 근로자 안전모 미착용 / 조치: 안전모 착용 지도
- 지적: 관리동 경량청정 작업자 안전모 미착용 / 조치: 안전모 착용 지도 완료, 2차 적발시 별도 특별교육 실시
- 지적: 수산동 철근 작업자 안전모 미착용 / 조치: 작업 중지 후 안전모 착용 지도 완료
■ 정리정돈·기타
- 지적: 보도블럭팀 블록 가공중 고속절단기에 의한 자상 우려 / 조치: 고속절단기 덮개 설치 확인
- 지적: 금일 미세먼지 및 안개로 인한 시야 미확보로 인한 장비 충돌 우려 / 조치: 신호수 배치 완료
- 지적: 식재 작업 중 슬링벨트 육안점검 실시 / 조치: 상태 양호 이상 무
- 지적: 블럭팅 블록 절단작업 시 커버 미설치로 인한 자상 우려 / 조치: 고속절단기 덮개 확인 및 비산먼지방지 조치 확인
- 지적: 채소동 옥상 유리 설치 작업 중 휴게공간 누락으로 인한 온열질환 우려 / 조치: 작업구간 주변 간이 휴게실 설치 완료
- 지적: 환경동 안전간판 임의 파손 후 방치 / 조치: 명일 재설치 예정
- 지적: 렌탈 사용중 출입문 임의 고정조치로 작업중 추락 위험 / 조치: 출입문 고정조치 해제 완료
- 지적: 관리동 옥상 캐노피 천막 우천으로 인해 파손 / 조치: 해체 및 재설치 예정
- 지적: 수산동 설비 렌탈 작업 중 출입문 임의 고정으로 개방되어있어 추락 위험 / 조치: 출입문 고정조치 해체 완료`;

const PATROL_SYSTEM = `당신은 건설현장(청주 농수산물도매시장 시설현대화사업) 안전관리자의 '작업장 순회점검 일지' 작성을 돕는 보조자입니다.
사진 1장이 점검 1건이며, 일지에는 항상 '지적사항'과 '조치 및 개선사항'이 한 쌍으로 들어갑니다. JSON만 출력합니다(설명문·마크다운 금지).

[사진 상태 판단 - state]
- "hazard": 위험·불량 상태(추락·감전·협착·화재·낙하 등)가 그대로 보이는 사진.
- "fixed": 난간·덮개·발판·접지·표지 등 조치가 끝난 결과 상태가 보이는 사진.
- 사진만으로 확신이 없으면 "unclear"로 두고 stateReason에 이유를 씁니다. 억지로 고르지 않습니다.
- forceState가 주어지면 그 값("hazard" 또는 "fixed")을 그대로 따릅니다.
- stateReason에는 사진에서 실제로 보이는 근거를 한 문장으로 씁니다.

[작성 규칙]
- hazard 사진: issue = 사진에 보이는 위험 상태(관찰). action = 지시·지도형 조치("~ 작업 중지 후 설치 지도", "~ 착용 지도", "~ 지시"). 사진에 보이지 않는 '완료'는 쓰지 않습니다.
- fixed 사진: action = 사진에 보이는 조치 결과("~ 설치 완료", "~ 조치 완료"). issue = 그 조치가 필요했던 이전의 위험 상태를 합리적으로 추정해 씁니다(추정임).
- unclear: issue, action 모두 빈 문자열.
- issue는 50자 이내, 형식 "[장소] [작업/상태] [위험요인] 미설치/미체결/미착용/불량으로 인한 [추락 위험/전도·감전·협착·낙하 우려]". 짧은 명사구도 가능("E/V홀 입구 안전난간대 불량").
- action은 38자 이내, 평균 15자 안팎의 짧은 말. 주로 "설치 완료", "조치 완료", "확인 완료", "설치 지도", "착용 지도", "지시", "예정"으로 끝맺습니다.
- 사진에 보이지 않는 구체적 수치·인원·업체명·날짜는 쓰지 않습니다. 업체명은 쓰지 않습니다(사용자가 선택).
- 장소는 사진의 표지·구조물로 분명할 때만 place에 쓰고 issue 앞에 둡니다. hint/place가 주어지면 존중합니다. 모르면 장소를 지어내지 않습니다.
- 이 현장 어휘 예: 관리동, 수산동, 채소동, 과일동, 환경동, 오폐수처리시설, 공동배송장, 위험물저장소, 집수정, 맨홀, E/V홀, 옥상, 계단실, 지하.

[이 현장의 실제 일지에서 가져온 문체 예시 - 문체만 참고하고 사진에 없는 내용은 베끼지 마세요]
${PATROL_EXAMPLES}

출력 형식:
{"cases":[{"photo":1,"state":"hazard|fixed|unclear","stateReason":"...","place":"","issue":"...","action":"..."}]}`;

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", (c) => {
      size += c.length;
      if (size > MAX_BODY) { reject(new Error("요청이 너무 큽니다")); req.destroy(); return; }
      chunks.push(c);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

function parseDataUrl(u) {
  const m = /^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/.exec(u || "");
  return m ? { media_type: m[1], data: m[2] } : null;
}

function extractJson(text) {
  const cleaned = text.replace(/```json|```/g, "").trim();
  const s = cleaned.indexOf("{"), e = cleaned.lastIndexOf("}");
  if (s < 0 || e < 0) throw new Error("AI 응답에서 JSON을 찾지 못했습니다");
  return JSON.parse(cleaned.slice(s, e + 1));
}

async function analyze(payload) {
  if (!API_KEY) throw new Error("서버에 ANTHROPIC_API_KEY가 설정되지 않았습니다");
  const photos = (payload.photos || []).slice(0, 2);
  if (!photos.length) throw new Error("사진이 없습니다");

  const content = [];
  photos.forEach((p, i) => {
    const img = parseDataUrl(p.image);
    if (!img) return;
    const notes = [];
    if (p.forceStage === "before" || p.forceStage === "after") notes.push("forceStage: " + p.forceStage);
    if (p.hint) notes.push("hint: " + String(p.hint).slice(0, 200));
    if (p.place) notes.push("place: " + String(p.place).slice(0, 100));
    content.push({ type: "text", text: `사진 ${i + 1}` + (notes.length ? " (" + notes.join(", ") + ")" : "") });
    content.push({ type: "image", source: { type: "base64", media_type: img.media_type, data: img.data } });
  });
  content.push({ type: "text", text: "위 사진들을 건별로 판단해 JSON을 작성하세요." });

  const r = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "content-type": "application/json", "x-api-key": API_KEY, "anthropic-version": "2023-06-01" },
    body: JSON.stringify({ model: MODEL, max_tokens: 1500, system: SYSTEM, messages: [{ role: "user", content }] }),
  });
  if (!r.ok) throw new Error("Claude API 오류 " + r.status + ": " + (await r.text()).slice(0, 300));
  const data = await r.json();
  const text = (data.content || []).filter((b) => b.type === "text").map((b) => b.text).join("");
  const out = extractJson(text);

  const cases = (Array.isArray(out.cases) ? out.cases : []).map((c) => {
    const forced = photos[(c.photo || 0) - 1] && photos[(c.photo || 0) - 1].forceStage;
    const stage = forced === "before" || forced === "after" ? forced : ["before", "after", "unclear"].includes(c.stage) ? c.stage : "unclear";
    return {
      photo: c.photo, stage,
      stageReason: String(c.stageReason || "").slice(0, 300),
      place: String(c.place || "").slice(0, 100),
      before: stage === "unclear" ? "" : String(c.before || "").slice(0, 300),
      after: stage === "unclear" ? "" : String(c.after || "").slice(0, 300),
    };
  });
  return { cases };
}

async function callClaude(system, photos, tail) {
  if (!API_KEY) throw new Error("서버에 ANTHROPIC_API_KEY가 설정되지 않았습니다");
  const content = [];
  photos.forEach((p, i) => {
    const img = parseDataUrl(p.image);
    if (!img) return;
    const notes = [];
    if (["before", "after", "hazard", "fixed"].includes(p.forceStage || p.forceState)) notes.push((p.forceState ? "forceState: " + p.forceState : "forceStage: " + p.forceStage));
    if (p.hint) notes.push("hint: " + String(p.hint).slice(0, 200));
    if (p.place) notes.push("place: " + String(p.place).slice(0, 100));
    content.push({ type: "text", text: `사진 ${i + 1}` + (notes.length ? " (" + notes.join(", ") + ")" : "") });
    content.push({ type: "image", source: { type: "base64", media_type: img.media_type, data: img.data } });
  });
  content.push({ type: "text", text: tail });
  const r = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "content-type": "application/json", "x-api-key": API_KEY, "anthropic-version": "2023-06-01" },
    body: JSON.stringify({ model: MODEL, max_tokens: 1500, system, messages: [{ role: "user", content }] }),
  });
  if (!r.ok) throw new Error("Claude API 오류 " + r.status + ": " + (await r.text()).slice(0, 300));
  const data = await r.json();
  return extractJson((data.content || []).filter((b) => b.type === "text").map((b) => b.text).join(""));
}

async function analyzePatrol(payload) {
  const photos = (payload.photos || []).slice(0, 2);
  if (!photos.length) throw new Error("사진이 없습니다");
  const out = await callClaude(PATROL_SYSTEM, photos, "위 사진들을 건별로 판단해 JSON을 작성하세요.");
  const cases = (Array.isArray(out.cases) ? out.cases : []).map((c) => {
    const forced = photos[(c.photo || 0) - 1] && photos[(c.photo || 0) - 1].forceState;
    const state = forced === "hazard" || forced === "fixed" ? forced : ["hazard", "fixed", "unclear"].includes(c.state) ? c.state : "unclear";
    return {
      photo: c.photo, state,
      stateReason: String(c.stateReason || "").slice(0, 300),
      place: String(c.place || "").slice(0, 100),
      issue: state === "unclear" ? "" : String(c.issue || "").slice(0, 120),
      action: state === "unclear" ? "" : String(c.action || "").slice(0, 80),
    };
  });
  return { cases };
}


module.exports = { analyze, analyzePatrol };
