import { NextResponse } from "next/server";
import fs from "fs";
import path from "path";
import { rateLimit } from "@/lib/ratelimit";
import { timingSafeEqual } from "crypto";

function secretOk(given: unknown): boolean {
  // Em produção o RELAY_SECRET é obrigatório; sem ele, o relay fica indisponível
  // (evita que qualquer um dispare mensagens no grupo com o segredo-padrão de dev).
  const expected = process.env.RELAY_SECRET || (process.env.NODE_ENV !== "production" ? "safeprint-dev-relay" : null);
  if (!expected) return false;
  if (typeof given !== "string") return false;
  const a = Buffer.from(given), b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

// Relay do notebook-vigia (armário) → grupo WhatsApp (Evolution na mesma VPS).
// POST { secret, action: "hb" | "text", text?, metrics? }
//  - hb: registra heartbeat (o cron da VPS detecta offline/online)
//  - text: encaminha mensagem pro grupo

function readMonitorConfig(): Record<string, string> {
  const cfg: Record<string, string> = {};
  try {
    const p = path.join(process.cwd(), "..", "monitor", "config.env");
    for (const line of fs.readFileSync(p, "utf-8").split("\n")) {
      const l = line.trim();
      if (l && !l.startsWith("#") && l.includes("=")) {
        const [k, ...v] = l.split("=");
        cfg[k.trim()] = v.join("=");
      }
    }
  } catch {}
  return cfg;
}

async function sendToGroup(text: string) {
  const cfg = readMonitorConfig();
  const url = cfg.EVOLUTION_URL || "http://localhost:8081";
  const key = cfg.EVOLUTION_API_KEY || "";
  const instance = cfg.INSTANCE || "safeprint";
  const group = cfg.GROUP_ID || "";
  if (!group) { console.log("[relay sem grupo]", text); return { sent: false, reason: "GROUP_ID vazio" }; }
  try {
    const r = await fetch(`${url}/message/sendText/${instance}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: key },
      body: JSON.stringify({ number: group, text }),
      signal: AbortSignal.timeout(15000),
    });
    return { sent: r.ok };
  } catch (e) {
    console.error("relay erro:", e);
    return { sent: false };
  }
}

export async function POST(req: Request) {
  const rl = rateLimit(req, "relay", 60, 60 * 1000);
  if (!rl.ok) return NextResponse.json({ error: "Muitas tentativas" }, { status: 429 });
  const body = await req.json().catch(() => ({}));
  if (!process.env.RELAY_SECRET && process.env.NODE_ENV === "production") {
    return NextResponse.json({ error: "relay indisponível" }, { status: 503 });
  }
  if (!secretOk(body.secret)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const HB = path.join(process.cwd(), "data", "net-heartbeat.json");

  if (body.action === "hb") {
    const prev = (() => { try { return JSON.parse(fs.readFileSync(HB, "utf-8")); } catch { return {}; } })();
    fs.writeFileSync(HB, JSON.stringify({
      ts: Date.now(),
      metrics: body.metrics ?? prev.metrics ?? null,
      offlineSince: prev.offlineSince ?? null,
    }));
    return NextResponse.json({ ok: true });
  }

  if (body.action === "text" && typeof body.text === "string" && body.text.length <= 2000) {
    const res = await sendToGroup(body.text.slice(0, 2000));
    return NextResponse.json(res, { status: res.sent ? 200 : 502 });
  }

  return NextResponse.json({ error: "ação inválida" }, { status: 400 });
}
