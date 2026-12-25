// The server half of Bolo Board. It holds the Sarvam key, so the browser never sees it.
export interface Env {
  SARVAM_API_KEY: string;
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });

export default {
  async fetch(request: Request): Promise<Response> {
    const { pathname } = new URL(request.url);
    if (pathname === "/api/health" && request.method === "GET") return json({ ok: true });
    return json({ error: "Not found" }, 404);
  },
} satisfies ExportedHandler<Env>;
