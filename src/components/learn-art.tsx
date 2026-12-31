/**
 * رسومات «كينج بيو إديوكيشن» — SVG جوه الصفحة نفسها، مفيش صور خارجية،
 * فبتشتغل أوفلاين وبتاخد ألوان النظام.
 */
export function LearnArt({ kind, className = '' }: { kind: string; className?: string }) {
  return (
    <svg viewBox="0 0 320 180" className={className} role="img" aria-hidden="true" fill="none">
      <defs>
        <linearGradient id={`la-${kind}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="currentColor" stopOpacity="0.16" />
          <stop offset="100%" stopColor="currentColor" stopOpacity="0.02" />
        </linearGradient>
      </defs>
      <rect x="1" y="1" width="318" height="178" rx="18" fill={`url(#la-${kind})`} stroke="currentColor" strokeOpacity="0.18" />
      <g stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" strokeOpacity="0.85">
        {kind === 'shift' && (
          <>
            <rect x="96" y="96" width="128" height="52" rx="8" />
            <path d="M112 96V84h96v12" />
            <path d="M120 122h80" />
            <circle cx="222" cy="62" r="24" strokeOpacity="0.5" />
            <path d="M222 48v14l10 6" />
            <path d="M160 74v10" strokeOpacity="0.4" />
          </>
        )}
        {kind === 'product' && (
          <>
            <path d="M104 74l56-26 56 26-56 26-56-26z" />
            <path d="M104 74v44l56 26v-44" />
            <path d="M216 74v44l-56 26" />
            <path d="M188 52l-56 26" strokeOpacity="0.4" />
            <path d="M232 96l16 10-16 10" strokeOpacity="0.6" />
          </>
        )}
        {kind === 'barcode' && (
          <>
            <rect x="92" y="58" width="136" height="66" rx="8" />
            <path d="M108 70v42M118 70v42M126 70v42M140 70v42M150 70v42M158 70v42M172 70v42M182 70v42M196 70v42M208 70v42" strokeWidth="3" />
            <path d="M84 138h152" strokeOpacity="0.45" />
            <path d="M244 52v76" strokeOpacity="0.7" />
          </>
        )}
        {kind === 'invoice' && (
          <>
            <path d="M120 44h80v104l-16-10-16 10-16-10-16 10-16-10V44z" />
            <path d="M136 66h48M136 82h48M136 98h30" strokeOpacity="0.6" />
            <path d="M136 122h24" />
            <circle cx="216" cy="120" r="16" strokeOpacity="0.5" />
            <path d="M210 120l5 6 9-12" />
          </>
        )}
        {kind === 'return' && (
          <>
            <path d="M204 54h-56a28 28 0 0 0-28 28v6" />
            <path d="M132 74l-12 14-12-14" />
            <path d="M120 106v10a20 20 0 0 0 20 20h64" />
            <rect x="204" y="94" width="40" height="34" rx="6" strokeOpacity="0.6" />
            <path d="M214 106h20M214 116h12" strokeOpacity="0.5" />
          </>
        )}
        {kind === 'stock' && (
          <>
            <path d="M84 120h152" />
            <rect x="100" y="92" width="46" height="28" rx="4" />
            <rect x="152" y="92" width="46" height="28" rx="4" />
            <rect x="126" y="58" width="46" height="28" rx="4" />
            <path d="M100 106h46M152 106h46M126 72h46" strokeOpacity="0.45" />
            <path d="M84 136h152" strokeOpacity="0.35" />
          </>
        )}
        {kind === 'count' && (
          <>
            <rect x="112" y="46" width="96" height="112" rx="10" />
            <path d="M140 46v-8h40v8" />
            <path d="M128 82l6 6 10-12" />
            <path d="M128 110l6 6 10-12" />
            <path d="M128 138h8" />
            <path d="M158 84h34M158 112h34M158 138h20" strokeOpacity="0.55" />
          </>
        )}
        {kind === 'reports' && (
          <>
            <path d="M92 140h140" />
            <rect x="108" y="96" width="20" height="44" rx="4" />
            <rect x="140" y="74" width="20" height="66" rx="4" />
            <rect x="172" y="106" width="20" height="34" rx="4" />
            <rect x="204" y="60" width="20" height="80" rx="4" />
            <path d="M108 66l32-14 32 22 40-28" strokeOpacity="0.5" />
          </>
        )}
        {kind === 'kingpay' && (
          <>
            <rect x="88" y="66" width="112" height="68" rx="10" />
            <path d="M88 88h112" strokeOpacity="0.5" />
            <path d="M104 112h32" strokeOpacity="0.6" />
            <circle cx="216" cy="112" r="18" strokeOpacity="0.6" />
            <path d="M216 102v20M208 107h12a6 6 0 0 1 0 12h-12" strokeOpacity="0.7" />
            <path d="M96 58h60" strokeOpacity="0.35" />
          </>
        )}
        {kind === 'online' && (
          <>
            <rect x="120" y="46" width="80" height="112" rx="12" />
            <path d="M120 72h80" strokeOpacity="0.4" />
            <path d="M148 148h24" strokeOpacity="0.5" />
            <rect x="136" y="88" width="24" height="24" rx="3" strokeOpacity="0.7" />
            <path d="M144 88v24M136 96h24" strokeOpacity="0.45" />
            <path d="M172 100h16M172 112h16M172 124h10" strokeOpacity="0.5" />
            <circle cx="238" cy="70" r="18" strokeOpacity="0.4" />
            <path d="M220 70h36M238 52c8 10 8 26 0 36M238 52c-8 10-8 26 0 36" strokeOpacity="0.3" />
          </>
        )}
        {kind === 'backup' && (
          <>
            <path d="M112 108a24 24 0 0 1 4-47 30 30 0 0 1 56-6 22 22 0 0 1 20 24 20 20 0 0 1-8 29" strokeOpacity="0.6" />
            <path d="M160 92v46" />
            <path d="M144 122l16 18 16-18" />
            <path d="M132 148h56" strokeOpacity="0.5" />
          </>
        )}
      </g>
    </svg>
  )
}
