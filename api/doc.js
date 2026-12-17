// 서류 저장/불러오기 (Vercel Blob). 날짜별 1개 파일: docs/{type}/{YYYY-MM-DD}.json
const TYPES = ["tbm", "daily", "patrol", "special", "regular", "fee"];

module.exports = async (req, res) => {
  const code = process.env.APP_PASSWORD;
  if (code && req.headers["x-app-code"] !== code) return res.status(401).json({ error: "접속 코드가 맞지 않습니다" });
  try {
    if (!process.env.BLOB_READ_WRITE_TOKEN && !process.env.BLOB_STORE_ID) {
      return res.status(500).json({ error: "저장소(Blob)가 연결되지 않았습니다. Vercel 프로젝트의 Storage에서 Blob을 만들어 프로젝트에 연결한 뒤 다시 배포하세요." });
    }
    const blob = await import("@vercel/blob");
    const q = new URL(req.url, "http://x").searchParams;
    const body = req.method === "POST" ? (typeof req.body === "string" ? JSON.parse(req.body) : req.body || {}) : {};
    const type = q.get("type") || body.type, date = q.get("date") || body.date;
    if (!TYPES.includes(type)) return res.status(400).json({ error: "서류 종류가 올바르지 않습니다" });
    const okDate = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d || "");

    if (req.method === "GET" && !date) {
      const { blobs } = await blob.list({ prefix: `docs/${type}/`, limit: 1000 });
      const items = blobs.map((b) => ({ date: b.pathname.slice(`docs/${type}/`.length).replace(/\.json$/, ""), savedAt: b.uploadedAt })).filter((i) => okDate(i.date));
      return res.status(200).json({ items });
    }
    if (!okDate(date)) return res.status(400).json({ error: "날짜가 올바르지 않습니다" });
    const path = `docs/${type}/${date}.json`;
    const find = async () => (await blob.list({ prefix: path, limit: 5 })).blobs.find((b) => b.pathname === path);

    if (req.method === "GET") {
      const b = await find();
      if (!b) return res.status(404).json({ error: "저장된 문서가 없습니다" });
      const r = await fetch(b.url + (b.url.includes("?") ? "&" : "?") + "t=" + Date.now());
      if (!r.ok) throw new Error("저장소 읽기 실패 " + r.status);
      return res.status(200).json(await r.json());
    }
    if (req.method === "POST") {
      if (!body.data) return res.status(400).json({ error: "저장할 내용이 없습니다" });
      const savedAt = new Date().toISOString();
      await blob.put(path, JSON.stringify({ data: body.data, savedAt }), {
        access: "public", addRandomSuffix: false, allowOverwrite: true, contentType: "application/json", cacheControlMaxAge: 60,
      });
      return res.status(200).json({ ok: true, savedAt });
    }
    if (req.method === "DELETE") {
      const b = await find();
      if (b) await blob.del(b.url);
      return res.status(200).json({ ok: true });
    }
    return res.status(405).json({ error: "허용되지 않는 요청입니다" });
  } catch (e) {
    console.error(e.message);
    return res.status(500).json({ error: e.message });
  }
};
