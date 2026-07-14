interface GBEntry {
  id: string;
  name: string;
  message: string;
  website: string;
  timestamp: number;
  date: string;
}

// minimal inline types -- install @cloudflare/workers-types for full IDE support
interface KV {
  get(key: string): Promise<string | null>;
  get<T>(key: string, type: "json"): Promise<T | null>;
  put(
    key: string,
    value: string,
    options?: { expirationTtl?: number },
  ): Promise<void>;
}

interface Env {
  GUESTBOOK: KV;
}

interface PagesCtx {
  request: Request;
  env: Env;
}

const ENTRIES_KEY = "entries";
const MAX_ENTRIES = 200;
const RATE_TTL = 60; // seconds between submissions per IP

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    },
  });
}

export const onRequest = async ({
  request,
  env,
}: PagesCtx): Promise<Response> => {
  if (!env.GUESTBOOK) return json({ error: "guestbook not configured" }, 503);

  if (request.method === "GET") {
    const entries = await env.GUESTBOOK.get<GBEntry[]>(ENTRIES_KEY, "json");
    return json({ entries: entries ?? [] });
  }

  if (request.method === "POST") {
    let body: Record<string, string>;
    try {
      body = (await request.json()) as Record<string, string>;
    } catch {
      return json({ error: "invalid json" }, 400);
    }

    // honeypot -- bots fill this, humans don't
    if (body.hp) return json({ ok: true });

    const name = (body.name ?? "").trim().slice(0, 50);
    const message = (body.message ?? "").trim().slice(0, 500);
    const website = (body.website ?? "").trim().slice(0, 100);

    if (!name || !message)
      return json({ error: "name and message required" }, 400);

    const ip = request.headers.get("cf-connecting-ip") ?? "unknown";
    const rlKey = `ratelimit:${ip}`;
    const ratelimited = await env.GUESTBOOK.get(rlKey);
    if (ratelimited) return json({ error: "slow down" }, 429);

    const now = Date.now();
    const entry: GBEntry = {
      id: `${now}-${Math.random().toString(36).slice(2, 7)}`,
      name,
      message,
      website,
      timestamp: now,
      date: new Date(now).toISOString().slice(0, 10),
    };

    // read-modify-write -- race acceptable at personal site traffic levels
    const entries =
      (await env.GUESTBOOK.get<GBEntry[]>(ENTRIES_KEY, "json")) ?? [];
    entries.unshift(entry);
    if (entries.length > MAX_ENTRIES) entries.splice(MAX_ENTRIES);

    await Promise.all([
      env.GUESTBOOK.put(ENTRIES_KEY, JSON.stringify(entries)),
      env.GUESTBOOK.put(rlKey, "1", { expirationTtl: RATE_TTL }),
    ]);

    return json({ ok: true, entry }, 201);
  }

  return json({ error: "method not allowed" }, 405);
};
