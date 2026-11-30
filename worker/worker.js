// Worker do Confere AI (Cloudflare). Cole este código em Trabalhadores e Páginas > confere-ai > Editar código.
// A chave fica em Configurações > Variáveis e segredos > ANTHROPIC_API_KEY (tipo Segredo).
const ORIGENS = ["https://thifanyuliana.github.io"];

export default {
  async fetch(req, env) {
    const origin = req.headers.get("Origin") || "";
    const cors = {
      "Access-Control-Allow-Origin": ORIGENS.includes(origin) ? origin : ORIGENS[0],
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
    };
    const json = (obj, status = 200) =>
      new Response(JSON.stringify(obj), { status, headers: { ...cors, "Content-Type": "application/json" } });

    if (req.method === "OPTIONS") return new Response(null, { headers: cors });
    if (req.method !== "POST" || !ORIGENS.includes(origin)) return json({ error: "origem não permitida" }, 403);
    if (!env.ANTHROPIC_API_KEY) return json({ error: "a chave ANTHROPIC_API_KEY não está salva no Worker" }, 500);

    let body;
    try { body = await req.json(); } catch { return json({ error: "JSON inválido" }, 400); }
    const prompt = String(body.prompt || "").slice(0, 20000);
    const imagens = Array.isArray(body.images) ? body.images.slice(0, 6) : [];
    if (!prompt) return json({ error: "sem pergunta" }, 400);

    const content = [
      ...imagens.map(i => ({ type: "image", source: { type: "base64", media_type: i.media_type || "image/jpeg", data: i.data } })),
      { type: "text", text: prompt },
    ];
    const pedido = { model: "claude-haiku-5-5", max_tokens: body.search ? 1500 : 800, messages: [{ role: "user", content }] };
    if (body.search) pedido.tools = [{ type: "web_search_20250305", name: "web_search", max_uses: 3 }];

    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "x-api-key": env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify(pedido),
    });
    const j = await r.json();
    if (!r.ok) return json({ error: j.error?.message || "erro na API da Anthropic" }, 502);

    const blocos = j.content || [];
    const text = blocos.filter(c => c.type === "text").map(c => c.text).join("");
    const vistos = new Set(), sources = [];
    const add = (url, title) => { if (url && url.startsWith("https://") && !vistos.has(url) && sources.length < 5) { vistos.add(url); sources.push({ url, title: title || "" }); } };
    blocos.forEach(b => (b.citations || []).forEach(c => add(c.url, c.title)));
    if (!sources.length) blocos.filter(b => b.type === "web_search_tool_result" && Array.isArray(b.content)).forEach(b => b.content.forEach(x => add(x.url, x.title)));
    return json({ text, sources });
  },
};
