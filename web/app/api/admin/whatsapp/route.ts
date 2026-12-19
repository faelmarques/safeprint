import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/store";
import { rateLimit } from "@/lib/ratelimit";
import { evoConfig, evoEnabled, evoState, evoConnect, evoSendText, evoSetWebhook, evoGroup, evoLeaveOtherGroups, normalizeBrNumber } from "@/lib/evolution";

// GET -> status da conexão (+ QR/pairing quando não conectado)
export async function GET(req: Request) {
  if (!(await isAdmin(req))) return NextResponse.json({ error: "Não autorizado" }, { status: 401 });
  if (!evoEnabled()) return NextResponse.json({ enabled: false });
  const c = evoConfig()!;
  // Garante que o webhook de entrada (comandos do grupo) está configurado.
  const base = process.env.NEXT_PUBLIC_BASE_URL ?? "";
  if (base) await evoSetWebhook(base).catch(() => {});
  const state = await evoState();
  let qr: string | undefined;
  let pairingCode: string | undefined;
  if (state !== "open") {
    const conn = await evoConnect();
    qr = conn.base64;
    pairingCode = conn.pairingCode;
  }
  return NextResponse.json({ enabled: true, instance: c.instance, hasGroup: !!c.group, state, qr, pairingCode });
}

// POST { action: "send", number, text }
export async function POST(req: Request) {
  if (!(await isAdmin(req))) return NextResponse.json({ error: "Não autorizado" }, { status: 401 });
  const rl = rateLimit(req, "wa-send", 30, 60 * 1000);
  if (!rl.ok) return NextResponse.json({ error: "Muitos envios seguidos. Aguarde um instante." }, { status: 429 });
  if (!evoEnabled()) return NextResponse.json({ error: "WhatsApp não configurado" }, { status: 503 });
  const body = await req.json().catch(() => ({}));

  if (body.action === "send") {
    const number = normalizeBrNumber(String(body.number ?? ""));
    const text = String(body.text ?? "").slice(0, 2000);
    if (number.length < 12) return NextResponse.json({ error: "Número inválido. Use DDD + número (ex: 16 99999-9999)." }, { status: 400 });
    if (!text.trim()) return NextResponse.json({ error: "Escreva a mensagem." }, { status: 400 });
    const r = await evoSendText(number, text);
    if (!r.ok) return NextResponse.json({ error: r.error ?? "Falha ao enviar" }, { status: r.status });
    return NextResponse.json({ ok: true });
  }

  if (body.action === "leave-others") {
    if (!evoGroup()) return NextResponse.json({ error: "Defina o EVOLUTION_GROUP_ID antes (senão o bot sairia de todos)." }, { status: 400 });
    const res = await evoLeaveOtherGroups();
    return NextResponse.json({ ok: true, ...res });
  }

  return NextResponse.json({ error: "ação inválida" }, { status: 400 });
}
