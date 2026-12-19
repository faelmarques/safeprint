import { NextResponse } from "next/server";
import { rateLimit } from "@/lib/ratelimit";
import { otpEnabled, canSend, genCode } from "@/lib/otp";
import { evoEnabled, evoSendText, normalizeBrNumber } from "@/lib/evolution";

// POST { phone } -> envia código de 4 dígitos no WhatsApp do cliente
export async function POST(req: Request) {
  const rl = rateLimit(req, "otp-send", 15, 10 * 60 * 1000);
  if (!rl.ok) return NextResponse.json({ error: "Muitas tentativas. Aguarde." }, { status: 429 });
  if (!otpEnabled() || !evoEnabled()) return NextResponse.json({ error: "Verificação indisponível no momento." }, { status: 503 });

  const { phone } = await req.json().catch(() => ({}));
  const num = normalizeBrNumber(String(phone ?? ""));
  if (num.length < 12) return NextResponse.json({ error: "Número inválido. Use DDD + número." }, { status: 400 });

  const cs = canSend(num);
  if (!cs.ok) return NextResponse.json({ error: `Aguarde ${cs.wait}s para reenviar o código.` }, { status: 429 });

  const code = genCode(num);
  const r = await evoSendText(num, `🔐 SafePrint: seu código é *${code}*. Vale 5 minutos. Não compartilhe com ninguém.`);
  if (!r.ok) return NextResponse.json({ error: "Não consegui enviar o código pelo WhatsApp. Confira o número." }, { status: 502 });
  return NextResponse.json({ ok: true });
}
