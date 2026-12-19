import { NextResponse } from "next/server";
import { rateLimit } from "@/lib/ratelimit";
import { verifyCode, issueToken } from "@/lib/otp";
import { normalizeBrNumber } from "@/lib/evolution";

// POST { phone, code } -> { ok, token } quando o código bate
export async function POST(req: Request) {
  const rl = rateLimit(req, "otp-verify", 30, 10 * 60 * 1000);
  if (!rl.ok) return NextResponse.json({ error: "Muitas tentativas. Aguarde." }, { status: 429 });
  const { phone, code } = await req.json().catch(() => ({}));
  const num = normalizeBrNumber(String(phone ?? ""));
  if (!verifyCode(num, String(code ?? ""))) {
    return NextResponse.json({ error: "Código incorreto ou expirado." }, { status: 400 });
  }
  return NextResponse.json({ ok: true, token: issueToken(num) });
}
