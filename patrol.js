const { analyzePatrol } = require("./_core.js");

module.exports = async (req, res) => {
  if (req.method !== "POST") return res.status(405).json({ error: "POST only" });
  const code = process.env.APP_PASSWORD;
  if (code && req.headers["x-app-code"] !== code) return res.status(401).json({ error: "접속 코드가 맞지 않습니다" });
  try {
    const body = typeof req.body === "string" ? JSON.parse(req.body) : req.body || {};
    res.status(200).json(await analyzePatrol(body));
  } catch (e) {
    console.error(e.message);
    res.status(500).json({ error: e.message });
  }
};
