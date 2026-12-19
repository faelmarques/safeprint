// Identidade SafePrint — "o recibo": uma folha com barra de topo e linhas de impressão.
// Monolinha e adaptável: usa currentColor, então funciona em tema claro, escuro e impresso.
export function LogoMark({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true">
      <rect x="8" y="5" width="16" height="21" rx="2.5" stroke="currentColor" strokeWidth="1.7" />
      <rect x="11" y="8.6" width="10" height="2.6" rx="1" fill="#1d63eb" />
      <rect x="11" y="14" width="10" height="1.5" rx=".75" fill="currentColor" opacity="0.5" />
      <rect x="11" y="17" width="10" height="1.5" rx=".75" fill="currentColor" opacity="0.5" />
      <rect x="11" y="20" width="6" height="1.5" rx=".75" fill="currentColor" opacity="0.5" />
    </svg>
  );
}

// Versão "tile" (favicon, ícone de app): folha branca sobre azul.
export function LogoTile({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <rect width="32" height="32" rx="8" fill="#1d63eb" />
      <rect x="8" y="5" width="16" height="21" rx="2.5" fill="#fff" />
      <rect x="11" y="8.6" width="10" height="2.6" rx="1" fill="#1d63eb" />
      <rect x="11" y="14" width="10" height="1.5" rx=".75" fill="#8ec6ff" />
      <rect x="11" y="17" width="10" height="1.5" rx=".75" fill="#bcdcff" />
      <rect x="11" y="20" width="6" height="1.5" rx=".75" fill="#bcdcff" />
    </svg>
  );
}

export function Logo({ name = "SafePrint" }: { name?: string }) {
  return (
    <a href="/" className="flex items-center gap-2.5" aria-label={`${name} — início`}>
      <LogoMark />
      <span className="font-semibold tracking-tight text-[17px] leading-none">
        {name === "SafePrint" ? <>Safe<span className="text-brand-600">Print</span></> : name}
      </span>
    </a>
  );
}
