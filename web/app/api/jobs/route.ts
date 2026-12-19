import { NextResponse } from "next/server";
import { v4 as uuid } from "uuid";
import { calcSheets, calcTotal } from "@/lib/pricing";
import { store, effectiveTiers, sweepExpired, findPrinter, type PrintJob } from "@/lib/store";
import { rateLimit } from "@/lib/ratelimit";
import { checkDataUrl } from "@/lib/filefilter";
import { encDataUrl } from "@/lib/crypto";
import { storageEnabled } from "@/lib/storage";
import { otpEnabled, checkToken } from "@/lib/otp";
import { evoEnabled, normalizeBrNumber } from "@/lib/evolution";

// Conta páginas do PDF via /Count (mesma heurística do front). 0 = indeterminado.
function countPdfPages(dataUrl: string): number {
  try {
    const b64 = dataUrl.split(",", 2)[1] ?? "";
    const text = Buffer.from(b64, "base64").toString("latin1");
    let best = 0;
    const re = /\/Type\s*\/Pages[\s\S]*?\/Count\s+(\d+)/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text))) best = Math.max(best, Number(m[1]));
    return best;
  } catch {
    return 0;
  }
}

export async function POST(req: Request) {
  const rl = rateLimit(req, "jobs-post", 30, 60 * 60 * 1000);
  if (!rl.ok) return NextResponse.json({ error: `Muitos pedidos seguidos. Tente em ${rl.retryAfter}s.` }, { status: 429 });
  // Guarda anti-DoS: rejeita corpo gigante antes de carregar na memória.
  if (Number(req.headers.get("content-length") || 0) > 3_000_000) {
    return NextResponse.json({ error: "Requisição grande demais." }, { status: 413 });
  }
  await sweepExpired();
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") return NextResponse.json({ error: "Requisição inválida" }, { status: 400 });
  const { printerSlug, fileName, fileType, pages, fileDataUrl, pagesPerSheet, landscape, couponCode, fileKey: rawFileKey } = body;
  const fileKey = storageEnabled() && typeof rawFileKey === "string" && rawFileKey.trim() ? rawFileKey.trim() : undefined;
  const copies = Math.min(100, Math.max(1, Number(body.copies ?? 1) || 1));

  const printer = await findPrinter(printerSlug);
  if (!printer) return NextResponse.json({ error: "Impressora não encontrada" }, { status: 404 });
  const liveStatus = (await store.meta.get(printer.id)).status ?? printer.status;
  if (liveStatus !== "online") return NextResponse.json({ error: "Impressora offline no momento" }, { status: 409 });
  const phoneDigits = String(body.phone ?? "").replace(/\D/g, "");
  if (phoneDigits.length < 10 || phoneDigits.length > 11) {
    return NextResponse.json({ error: "Informe um WhatsApp válido com DDD" }, { status: 400 });
  }
  // Verificação OTP do WhatsApp (quando ativa): exige número confirmado antes de criar o pedido.
  if (otpEnabled() && evoEnabled()) {
    if (!checkToken(normalizeBrNumber(phoneDigits), String(body.otpToken ?? ""))) {
      return NextResponse.json({ error: "Confirme o código do WhatsApp antes de continuar." }, { status: 403 });
    }
  }
  if (!pages?.length) return NextResponse.json({ error: "Selecione ao menos 1 página" }, { status: 400 });
  if (pages.length > 100) return NextResponse.json({ error: "Máximo 100 páginas por arquivo" }, { status: 400 });
  if (fileDataUrl && fileDataUrl.length > 2_000_000) {
    return NextResponse.json({ error: "Arquivo grande demais para envio direto (limite ~1,5 MB). Comprima ou use imagem." }, { status: 413 });
  }
  // Validação server-side: páginas pedidas não podem exceder o total real do PDF (client mente)
  if (fileDataUrl && fileType !== "image") {
    const total = countPdfPages(fileDataUrl);
    if (total > 0) {
      if (pages.some((p: number) => p < 1 || p > total)) {
        return NextResponse.json({ error: `PDF tem ${total} página(s). Ajuste o intervalo.` }, { status: 400 });
      }
    }
  }

  const perSheet = [1, 2, 4, 6, 9].includes(Number(pagesPerSheet)) ? Number(pagesPerSheet) : 1;
  const sheets = calcSheets(pages.length, copies, false, perSheet);
  let { totalCents } = calcTotal(sheets, await effectiveTiers(printer.id, printer.tiers));

  let discountCents = 0;
  let appliedCoupon: string | undefined;
  if (typeof couponCode === "string" && couponCode.trim()) {
    const c = (await store.config.get()).coupons?.find((x) => x.active && x.code.trim().toUpperCase() === couponCode.trim().toUpperCase());
    if (!c) return NextResponse.json({ error: "Cupom inválido ou expirado" }, { status: 400 });
    if (c.singleUse && (await store.couponsUsed.has(c.code))) {
      return NextResponse.json({ error: "Cupom de uso único já utilizado" }, { status: 400 });
    }
    discountCents = Math.floor((totalCents * Math.min(100, Math.max(0, c.percentOff))) / 100);
    appliedCoupon = c.code.toUpperCase();
    totalCents = Math.max(0, totalCents - discountCents);
  }

  const remaining = await store.paper.get(printer.id, printer.paperCurrent);
  if (remaining < 150) {
    return NextResponse.json({ error: `Máquina com pouco papel (restam ${remaining}). Recarga necessária antes de novos pedidos.` }, { status: 409 });
  }
  if (sheets > remaining) {
    return NextResponse.json({ error: `Papel insuficiente na máquina (restam ${remaining}). Tente menos folhas.` }, { status: 409 });
  }

  const job: PrintJob = {
    id: uuid(),
    printerId: printer.id,
    printerSlug: printer.slug,
    fileName: fileName ?? "documento",
    fileType: fileType === "image" ? "image" : "pdf",
    pages,
    copies,
    duplex: false,
    pagesPerSheet: perSheet,
    landscape: Boolean(landscape),
    sheets,
    totalCents,
    discountCents,
    couponCode: appliedCoupon,
    status: "awaiting_payment",
    createdAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
    customerPhone: phoneDigits,
    fileKey: fileKey ?? undefined,
    fileDataUrl: fileKey ? undefined : encDataUrl(fileDataUrl),
  };
  await store.jobs.save(job);
  // Cupom de uso único é queimado só na confirmação do pagamento (PUT/webhook),
  // para não ser consumido por pedido não pago nem quebrar pedido de vários arquivos.
  return NextResponse.json({ job });
}

// Queima um cupom de uso único. Idempotente: chamar para vários jobs do mesmo
// pedido só marca uma vez. Chamado quando o pagamento confirma.
async function burnSingleUse(couponCode?: string | null) {
  if (!couponCode) return;
  const c = (await store.config.get()).coupons?.find((x) => x.code.toUpperCase() === couponCode.toUpperCase());
  if (c?.singleUse) await store.couponsUsed.burn(c.code.toUpperCase());
}

// Confirmação de pagamento: em produção SÓ via Pix (webhook/polling),
// exceto pedido com total zerado (cupom 100%) que libera direto.
export async function PUT(req: Request) {
  const { jobId } = await req.json();
  const job = await store.jobs.get(jobId);
  if (!job) return NextResponse.json({ error: "Job não encontrado" }, { status: 404 });
  if (job.status !== "awaiting_payment") return NextResponse.json({ error: "Pedido já processado" }, { status: 409 });
  const { mpEnabled } = await import("@/lib/mercadopago");
  // Produção sem token do Mercado Pago NUNCA libera pedido pago: evita impressão grátis por configuração faltando.
  if (!mpEnabled() && process.env.NODE_ENV === "production" && (job.totalCents ?? 0) > 0) {
    return NextResponse.json({ error: "Pagamento indisponível no momento. Avise o operador." }, { status: 503 });
  }
  if (mpEnabled() && (job.totalCents ?? 0) > 0) {
    return NextResponse.json({ error: "Use o Pix para liberar a impressão" }, { status: 403 });
  }
  job.status = "queued";
  await store.jobs.save(job);
  await burnSingleUse(job.couponCode);
  return NextResponse.json({ job });
}
