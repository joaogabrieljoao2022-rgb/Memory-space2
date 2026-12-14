import { EditorLayer } from '../types/spaceMemory';

export interface GeneratedSvgResult {
  svgCode: string;
  dataUrl: string;
  width: number;
  height: number;
  summary: string;
  layers: EditorLayer[];
}

const PT_COLORS: Record<string, string> = {
  laranja: '#f97316',
  preto: '#1f2937',
  preta: '#1f2937',
  branco: '#f8fafc',
  branca: '#f8fafc',
  castanho: '#92400e',
  castanha: '#92400e',
  cinzento: '#94a3b8',
  cinzenta: '#94a3b8',
  azul: '#38bdf8',
  verde: '#10b981',
  amarelo: '#facc15',
  amarela: '#facc15',
  vermelho: '#ef4444',
  vermelha: '#ef4444',
  roxo: '#a855f7',
  roxa: '#a855f7',
  rosa: '#f472b6',
  dourado: '#eab308',
  dourada: '#eab308',
};

const PT_NUMBERS: Record<string, number> = {
  um: 1,
  uma: 1,
  dois: 2,
  duas: 2,
  tres: 3,
  três: 3,
  quatro: 4,
  cinco: 5,
};

export function svgToDataUrl(svg: string): string {
  const encoded = encodeURIComponent(svg)
    .replace(/'/g, '%27')
    .replace(/"/g, '%22');
  return `data:image/svg+xml;charset=utf-8,${encoded}`;
}

function detectColorNear(prompt: string, keyword: string, fallback: string): string {
  const lower = prompt.toLowerCase();
  const idx = lower.indexOf(keyword);
  if (idx === -1) return fallback;
  const windowText = lower.slice(Math.max(0, idx - 25), idx + keyword.length + 28);
  for (const [ptName, hex] of Object.entries(PT_COLORS)) {
    if (new RegExp(`\\b${ptName}\\b`, 'i').test(windowText)) {
      return hex;
    }
  }
  return fallback;
}

function detectQuantityNear(prompt: string, keyword: string): number {
  const lower = prompt.toLowerCase();
  const regex = new RegExp(`(\\d+|um|uma|dois|duas|tr[êe]s|quatro|cinco)\\s+${keyword}s?`, 'i');
  const match = lower.match(regex);
  if (!match) return 1;
  const token = match[1].toLowerCase();
  if (/^\d+$/.test(token)) {
    return Math.min(5, Math.max(1, parseInt(token, 10)));
  }
  return PT_NUMBERS[token] ?? 1;
}

export type SceneBgType = 'space' | 'garden' | 'night' | 'beach' | 'city' | 'sunset' | 'day';

export function detectBackgroundType(lower: string): SceneBgType {
  if (/espa[çc]o|gal[áa]xia|astronauta|planeta|lua|foguete|foguet[ãa]o|estrelas/.test(lower)) return 'space';
  if (/noite|noturno|luar|escuro/.test(lower)) return 'night';
  if (/praia|mar|oceano|areia|ilha|barco|peixe/.test(lower)) return 'beach';
  if (/cidade|pr[ée]dios|rua|urbano|carro/.test(lower)) return 'city';
  if (/p[ôo]r do sol|entardecer|fim de tarde/.test(lower)) return 'sunset';
  if (/jardim|parque|floresta|relva|campo|flores|bosque/.test(lower)) return 'garden';
  return 'day';
}

export function renderBackgroundSvg(bg: SceneBgType, w: number, h: number): string {
  if (bg === 'space') {
    const stars = Array.from({ length: 52 }, (_, i) => {
      const x = ((i * 97 + 23) % (w - 20)) + 10;
      const y = ((i * 61 + 17) % (h - 110)) + 10;
      const r = (i % 3) * 0.8 + 0.9;
      const op = (0.45 + (i % 5) * 0.12).toFixed(2);
      return `<circle cx="${x}" cy="${y}" r="${r}" fill="#f8fafc" opacity="${op}"/>`;
    }).join('');
    return `
      <defs>
        <linearGradient id="bgGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#040714"/>
          <stop offset="55%" stop-color="#0f172a"/>
          <stop offset="100%" stop-color="#1e1b4b"/>
        </linearGradient>
        <radialGradient id="nebula" cx="30%" cy="30%" r="55%">
          <stop offset="0%" stop-color="#38bdf8" stop-opacity="0.22"/>
          <stop offset="100%" stop-color="#38bdf8" stop-opacity="0"/>
        </radialGradient>
        <linearGradient id="planetGrad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#38bdf8"/>
          <stop offset="100%" stop-color="#0284c7"/>
        </linearGradient>
      </defs>
      <rect width="${w}" height="${h}" fill="url(#bgGrad)"/>
      <rect width="${w}" height="${h}" fill="url(#nebula)"/>
      ${stars}
      <circle cx="${w - 86}" cy="84" r="38" fill="url(#planetGrad)"/>
      <ellipse cx="${w - 86}" cy="84" rx="62" ry="13" fill="none" stroke="#bae6fd" stroke-width="3.2" transform="rotate(-18 ${w - 86} 84)" opacity="0.78"/>
      <path d="M0 ${h - 95} Q ${w * 0.35} ${h - 130} ${w} ${h - 88} L ${w} ${h} L 0 ${h} Z" fill="#1e293b"/>
      <path d="M0 ${h - 70} Q ${w * 0.6} ${h - 96} ${w} ${h - 64} L ${w} ${h} L 0 ${h} Z" fill="#0f172a"/>
      <ellipse cx="110" cy="${h - 46}" rx="28" ry="8" fill="#020617" opacity="0.6"/>
      <ellipse cx="380" cy="${h - 32}" rx="34" ry="9" fill="#020617" opacity="0.6"/>
    `;
  }

  if (bg === 'night') {
    const stars = Array.from({ length: 34 }, (_, i) => {
      const x = ((i * 89 + 31) % (w - 20)) + 10;
      const y = ((i * 53 + 19) % 220) + 14;
      return `<circle cx="${x}" cy="${y}" r="${(i % 2) + 1.1}" fill="#fef08a" opacity="0.85"/>`;
    }).join('');
    return `
      <defs>
        <linearGradient id="bgGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#070b18"/>
          <stop offset="100%" stop-color="#1e293b"/>
        </linearGradient>
      </defs>
      <rect width="${w}" height="${h}" fill="url(#bgGrad)"/>
      ${stars}
      <circle cx="${w - 82}" cy="76" r="28" fill="#fef08a"/>
      <circle cx="${w - 70}" cy="70" r="24" fill="#0b1122"/>
      <path d="M0 ${h - 135} L 120 ${h - 210} L 245 ${h - 140} L 380 ${h - 220} L ${w} ${h - 130} L ${w} ${h} L 0 ${h} Z" fill="#0f172a"/>
      <path d="M0 ${h - 115} Q ${w * 0.5} ${h - 145} ${w} ${h - 110} L ${w} ${h} L 0 ${h} Z" fill="#064e3b"/>
    `;
  }

  if (bg === 'beach') {
    return `
      <defs>
        <linearGradient id="bgGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#0ea5e9"/>
          <stop offset="65%" stop-color="#7dd3fc"/>
          <stop offset="100%" stop-color="#e0f2fe"/>
        </linearGradient>
        <linearGradient id="seaGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#0284c7"/>
          <stop offset="100%" stop-color="#0369a1"/>
        </linearGradient>
      </defs>
      <rect width="${w}" height="${h}" fill="url(#bgGrad)"/>
      <circle cx="${w - 86}" cy="78" r="36" fill="#fde047"/>
      <rect x="0" y="${h - 170}" width="${w}" height="74" fill="url(#seaGrad)"/>
      <path d="M0 ${h - 118} Q ${w * 0.25} ${h - 130} ${w * 0.5} ${h - 118} T ${w} ${h - 118}" fill="none" stroke="#bae6fd" stroke-width="3" opacity="0.65"/>
      <path d="M0 ${h - 108} Q ${w * 0.4} ${h - 122} ${w} ${h - 104} L ${w} ${h} L 0 ${h} Z" fill="#fcd34d"/>
    `;
  }

  if (bg === 'city') {
    return `
      <defs>
        <linearGradient id="bgGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#0f172a"/>
          <stop offset="100%" stop-color="#1e293b"/>
        </linearGradient>
      </defs>
      <rect width="${w}" height="${h}" fill="url(#bgGrad)"/>
      <circle cx="${w - 72}" cy="66" r="24" fill="#fef08a" opacity="0.9"/>
      <rect x="24" y="148" width="76" height="240" rx="6" fill="#090d16"/>
      <rect x="114" y="108" width="92" height="280" rx="6" fill="#0f172a"/>
      <rect x="220" y="168" width="74" height="220" rx="6" fill="#090d16"/>
      <rect x="308" y="92" width="96" height="296" rx="6" fill="#0f172a"/>
      <rect x="418" y="148" width="70" height="240" rx="6" fill="#090d16"/>
      <rect x="42" y="170" width="14" height="18" rx="2" fill="#fde047" opacity="0.85"/>
      <rect x="68" y="170" width="14" height="18" rx="2" fill="#38bdf8" opacity="0.7"/>
      <rect x="134" y="132" width="16" height="20" rx="2" fill="#38bdf8" opacity="0.8"/>
      <rect x="168" y="132" width="16" height="20" rx="2" fill="#fde047" opacity="0.8"/>
      <rect x="328" y="122" width="16" height="22" rx="2" fill="#fde047" opacity="0.85"/>
      <rect x="364" y="122" width="16" height="22" rx="2" fill="#38bdf8" opacity="0.75"/>
      <rect x="0" y="${h - 116}" width="${w}" height="116" fill="#182232"/>
      <line x1="20" y1="${h - 54}" x2="${w - 20}" y2="${h - 54}" stroke="#cbd5e1" stroke-width="4" stroke-dasharray="22 18" opacity="0.65"/>
    `;
  }

  if (bg === 'sunset') {
    return `
      <defs>
        <linearGradient id="bgGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#312e81"/>
          <stop offset="50%" stop-color="#db2777"/>
          <stop offset="100%" stop-color="#fb923c"/>
        </linearGradient>
      </defs>
      <rect width="${w}" height="${h}" fill="url(#bgGrad)"/>
      <circle cx="${w / 2}" cy="${h - 140}" r="56" fill="#fde047" opacity="0.92"/>
      <path d="M0 ${h - 112} Q ${w * 0.4} ${h - 138} ${w} ${h - 108} L ${w} ${h} L 0 ${h} Z" fill="#111827"/>
    `;
  }

  const isGarden = bg === 'garden';
  return `
    <defs>
      <linearGradient id="bgGrad" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#0ea5e9"/>
        <stop offset="65%" stop-color="#7dd3fc"/>
        <stop offset="100%" stop-color="#e0f2fe"/>
      </linearGradient>
      <linearGradient id="hill1" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#10b981"/>
        <stop offset="100%" stop-color="#047857"/>
      </linearGradient>
    </defs>
    <rect width="${w}" height="${h}" fill="url(#bgGrad)"/>
    <circle cx="${w - 86}" cy="76" r="36" fill="#fde047"/>
    <circle cx="${w - 86}" cy="76" r="46" fill="#fde047" opacity="0.22"/>
    <g fill="#ffffff" opacity="0.92">
      <ellipse cx="120" cy="84" rx="40" ry="18"/>
      <ellipse cx="146" cy="76" rx="28" ry="18"/>
      <ellipse cx="94" cy="88" rx="26" ry="14"/>
      <ellipse cx="330" cy="108" rx="34" ry="15"/>
      <ellipse cx="356" cy="100" rx="22" ry="15"/>
    </g>
    <path d="M0 ${h - 125} Q ${w * 0.3} ${h - 156} ${w * 0.65} ${h - 125} T ${w} ${h - 120} L ${w} ${h} L 0 ${h} Z" fill="url(#hill1)"/>
    <path d="M0 ${h - 94} Q ${w * 0.5} ${h - 118} ${w} ${h - 90} L ${w} ${h} L 0 ${h} Z" fill="#059669"/>
    ${
      isGarden
        ? `
        <g>
          <circle cx="62" cy="${h - 122}" r="28" fill="#15803d"/>
          <circle cx="88" cy="${h - 130}" r="24" fill="#16a34a"/>
          <circle cx="${w - 64}" cy="${h - 122}" r="28" fill="#15803d"/>
          <circle cx="72" cy="${h - 112}" r="4.5" fill="#ef4444"/>
          <circle cx="96" cy="${h - 118}" r="4.5" fill="#facc15"/>
          <circle cx="${w - 64}" cy="${h - 114}" r="4.5" fill="#f472b6"/>
        </g>`
        : ''
    }
  `;
}

function renderCatSvg(x: number, y: number, color: string, isAstronaut: boolean, sleeping: boolean): string {
  const belly = color === '#f8fafc' ? '#e2e8f0' : '#fef3c7';
  return `
    <g transform="translate(${x}, ${y})">
      <ellipse cx="0" cy="64" rx="42" ry="10" fill="#000000" opacity="0.2"/>
      <path d="M 28 42 Q 62 24 54 -6" fill="none" stroke="${color}" stroke-width="11" stroke-linecap="round"/>
      <ellipse cx="0" cy="24" rx="30" ry="36" fill="${color}"/>
      <ellipse cx="0" cy="30" rx="16" ry="22" fill="${belly}" opacity="0.88"/>
      <ellipse cx="-14" cy="56" rx="9" ry="7" fill="${color}"/>
      <ellipse cx="14" cy="56" rx="9" ry="7" fill="${color}"/>
      <polygon points="-24,-22 -30,-52 -6,-32" fill="${color}"/>
      <polygon points="24,-22 30,-52 6,-32" fill="${color}"/>
      <polygon points="-21,-26 -26,-44 -10,-32" fill="#fda4af"/>
      <polygon points="21,-26 26,-44 10,-32" fill="#fda4af"/>
      <circle cx="0" cy="-14" r="27" fill="${color}"/>
      ${
        sleeping
          ? `<path d="M-15 -16 Q-10 -11 -5 -16" fill="none" stroke="#111827" stroke-width="2.5" stroke-linecap="round"/>
             <path d="M5 -16 Q10 -11 15 -16" fill="none" stroke="#111827" stroke-width="2.5" stroke-linecap="round"/>`
          : `<circle cx="-10" cy="-16" r="4" fill="#111827"/>
             <circle cx="10" cy="-16" r="4" fill="#111827"/>
             <circle cx="-11.5" cy="-17.5" r="1.4" fill="#ffffff"/>
             <circle cx="8.5" cy="-17.5" r="1.4" fill="#ffffff"/>`
      }
      <polygon points="-4,-9 4,-9 0,-4" fill="#fb7185"/>
      <path d="M-6 -2 Q0 3 6 -2" fill="none" stroke="#111827" stroke-width="2" stroke-linecap="round"/>
      <line x1="-18" y1="-10" x2="-36" y2="-13" stroke="#f8fafc" stroke-width="2" opacity="0.85"/>
      <line x1="-18" y1="-5" x2="-36" y2="-5" stroke="#f8fafc" stroke-width="2" opacity="0.85"/>
      <line x1="18" y1="-10" x2="36" y2="-13" stroke="#f8fafc" stroke-width="2" opacity="0.85"/>
      <line x1="18" y1="-5" x2="36" y2="-5" stroke="#f8fafc" stroke-width="2" opacity="0.85"/>
      ${
        isAstronaut
          ? `<rect x="-24" y="6" width="48" height="40" rx="14" fill="#e2e8f0" opacity="0.92"/>
             <rect x="-12" y="18" width="24" height="14" rx="4" fill="#38bdf8"/>
             <circle cx="0" cy="-15" r="38" fill="#bae6fd" fill-opacity="0.24" stroke="#e2e8f0" stroke-width="3.5"/>
             <path d="M-22 -36 Q-10 -44 4 -40" fill="none" stroke="#ffffff" stroke-width="3" stroke-linecap="round" opacity="0.7"/>`
          : ''
      }
    </g>
  `;
}

function renderDogSvg(x: number, y: number, color: string): string {
  return `
    <g transform="translate(${x}, ${y})">
      <ellipse cx="0" cy="64" rx="44" ry="10" fill="#000000" opacity="0.2"/>
      <path d="M 28 32 Q 56 12 48 -6" fill="none" stroke="${color}" stroke-width="10" stroke-linecap="round"/>
      <ellipse cx="0" cy="26" rx="32" ry="34" fill="${color}"/>
      <rect x="-20" y="2" width="40" height="8" rx="4" fill="#ef4444"/>
      <circle cx="0" cy="12" r="4" fill="#facc15"/>
      <ellipse cx="-15" cy="56" rx="10" ry="7" fill="${color}"/>
      <ellipse cx="15" cy="56" rx="10" ry="7" fill="${color}"/>
      <ellipse cx="-26" cy="-10" rx="10" ry="20" fill="#78350f" transform="rotate(14 -26 -10)"/>
      <ellipse cx="26" cy="-10" rx="10" ry="20" fill="#78350f" transform="rotate(-14 26 -10)"/>
      <circle cx="0" cy="-16" r="28" fill="${color}"/>
      <ellipse cx="0" cy="-6" rx="14" ry="10" fill="#fef3c7"/>
      <ellipse cx="0" cy="-10" rx="6" ry="4" fill="#111827"/>
      <path d="M-7 -2 Q0 5 7 -2" fill="none" stroke="#111827" stroke-width="2" stroke-linecap="round"/>
      <ellipse cx="0" cy="4" rx="4" ry="5" fill="#fb7185"/>
      <circle cx="-11" cy="-22" r="4" fill="#111827"/>
      <circle cx="11" cy="-22" r="4" fill="#111827"/>
      <circle cx="-12.5" cy="-23.5" r="1.4" fill="#ffffff"/>
      <circle cx="9.5" cy="-23.5" r="1.4" fill="#ffffff"/>
    </g>
  `;
}

function renderStickmanSvg(
  x: number,
  y: number,
  color: string,
  pose: 'wave' | 'run' | 'jump' | 'think' | 'idle',
  isAstronaut: boolean
): string {
  const stroke = color === '#1f2937' ? '#f8fafc' : color;
  let arms = '';
  let legs = '';
  let yOffset = 0;

  if (pose === 'run') {
    arms = `<path d="M 0 -10 L -24 4 L -32 -8" fill="none" stroke="${stroke}" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>
            <path d="M 0 -10 L 24 -4 L 34 10" fill="none" stroke="${stroke}" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>`;
    legs = `<path d="M 0 26 L -22 44 L -34 62" fill="none" stroke="${stroke}" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>
            <path d="M 0 26 L 22 40 L 14 62" fill="none" stroke="${stroke}" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>`;
  } else if (pose === 'jump') {
    yOffset = -26;
    arms = `<path d="M 0 -10 L -26 -30" fill="none" stroke="${stroke}" stroke-width="6" stroke-linecap="round"/>
            <path d="M 0 -10 L 26 -30" fill="none" stroke="${stroke}" stroke-width="6" stroke-linecap="round"/>`;
    legs = `<path d="M 0 26 L -18 44 L -8 58" fill="none" stroke="${stroke}" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>
            <path d="M 0 26 L 18 44 L 8 58" fill="none" stroke="${stroke}" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>`;
  } else if (pose === 'wave') {
    arms = `<path d="M 0 -10 L -22 14" fill="none" stroke="${stroke}" stroke-width="6" stroke-linecap="round"/>
            <path d="M 0 -10 L 24 -24 L 34 -40" fill="none" stroke="${stroke}" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>`;
    legs = `<path d="M 0 26 L -16 64" fill="none" stroke="${stroke}" stroke-width="6" stroke-linecap="round"/>
            <path d="M 0 26 L 16 64" fill="none" stroke="${stroke}" stroke-width="6" stroke-linecap="round"/>`;
  } else if (pose === 'think') {
    arms = `<path d="M 0 -10 L -18 14 L -6 22" fill="none" stroke="${stroke}" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>
            <path d="M 0 -10 L 20 -2 L 10 -18" fill="none" stroke="${stroke}" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>`;
    legs = `<path d="M 0 26 L -14 64" fill="none" stroke="${stroke}" stroke-width="6" stroke-linecap="round"/>
            <path d="M 0 26 L 14 64" fill="none" stroke="${stroke}" stroke-width="6" stroke-linecap="round"/>`;
  } else {
    arms = `<path d="M 0 -10 L -22 16" fill="none" stroke="${stroke}" stroke-width="6" stroke-linecap="round"/>
            <path d="M 0 -10 L 22 16" fill="none" stroke="${stroke}" stroke-width="6" stroke-linecap="round"/>`;
    legs = `<path d="M 0 26 L -16 64" fill="none" stroke="${stroke}" stroke-width="6" stroke-linecap="round"/>
            <path d="M 0 26 L 16 64" fill="none" stroke="${stroke}" stroke-width="6" stroke-linecap="round"/>`;
  }

  return `
    <g transform="translate(${x}, ${y + yOffset})">
      <ellipse cx="0" cy="${68 - yOffset}" rx="28" ry="8" fill="#000000" opacity="0.22"/>
      <line x1="0" y1="-14" x2="0" y2="26" stroke="${stroke}" stroke-width="6" stroke-linecap="round"/>
      ${arms}
      ${legs}
      <circle cx="0" cy="-34" r="18" fill="#0f172a" stroke="${stroke}" stroke-width="5"/>
      <circle cx="-6" cy="-36" r="2.3" fill="${stroke}"/>
      <circle cx="6" cy="-36" r="2.3" fill="${stroke}"/>
      <path d="M-6 -28 Q0 -23 6 -28" fill="none" stroke="${stroke}" stroke-width="2.2" stroke-linecap="round"/>
      ${
        isAstronaut
          ? `<circle cx="0" cy="-34" r="28" fill="#bae6fd" fill-opacity="0.22" stroke="#e2e8f0" stroke-width="3"/>`
          : ''
      }
    </g>
  `;
}

function renderCarSvg(x: number, y: number, color: string): string {
  return `
    <g transform="translate(${x}, ${y})">
      <ellipse cx="0" cy="54" rx="64" ry="10" fill="#000000" opacity="0.24"/>
      <path d="M-56 26 L-44 0 L-16 -22 L24 -22 L46 2 L58 26 Z" fill="${color}"/>
      <rect x="-60" y="18" width="120" height="24" rx="10" fill="${color}"/>
      <polygon points="-34,2 -14,-16 20,-16 36,2" fill="#bae6fd"/>
      <circle cx="54" cy="24" r="5" fill="#fde047"/>
      <circle cx="-54" cy="24" r="4" fill="#ef4444"/>
      <circle cx="-34" cy="44" r="14" fill="#0f172a" stroke="#94a3b8" stroke-width="4"/>
      <circle cx="34" cy="44" r="14" fill="#0f172a" stroke="#94a3b8" stroke-width="4"/>
    </g>
  `;
}

function renderBoatSvg(x: number, y: number, color: string): string {
  return `
    <g transform="translate(${x}, ${y})">
      <polygon points="-58,24 58,24 40,52 -40,52" fill="${color}"/>
      <rect x="-4" y="-56" width="6" height="80" fill="#78350f"/>
      <polygon points="2,-52 46,16 2,16" fill="#f8fafc"/>
      <polygon points="-4,-42 -36,16 -4,16" fill="#bae6fd"/>
    </g>
  `;
}

function renderFishSvg(x: number, y: number, color: string): string {
  return `
    <g transform="translate(${x}, ${y})">
      <polygon points="-34,0 -58,-20 -58,20" fill="${color}"/>
      <ellipse cx="0" cy="0" rx="38" ry="24" fill="${color}"/>
      <circle cx="18" cy="-6" r="5" fill="#ffffff"/>
      <circle cx="20" cy="-6" r="2.5" fill="#0f172a"/>
      <path d="M 10 8 Q 22 14 30 6" fill="none" stroke="#0f172a" stroke-width="2" stroke-linecap="round"/>
    </g>
  `;
}

function renderBirdSvg(x: number, y: number, color: string): string {
  return `
    <g transform="translate(${x}, ${y})">
      <ellipse cx="0" cy="10" rx="26" ry="20" fill="${color}"/>
      <circle cx="18" cy="-8" r="14" fill="${color}"/>
      <polygon points="30,-10 44,-5 30,-1" fill="#f59e0b"/>
      <path d="M -22 4 Q -4 -18 14 6" fill="${color}" stroke="#ffffff" stroke-width="2" opacity="0.85"/>
      <circle cx="22" cy="-11" r="2.5" fill="#0f172a"/>
      <line x1="-4" y1="30" x2="-6" y2="46" stroke="#f59e0b" stroke-width="3"/>
      <line x1="8" y1="30" x2="10" y2="46" stroke="#f59e0b" stroke-width="3"/>
    </g>
  `;
}

function renderFlowerSvg(x: number, y: number, color: string): string {
  return `
    <g transform="translate(${x}, ${y})">
      <line x1="0" y1="0" x2="0" y2="56" stroke="#16a34a" stroke-width="6" stroke-linecap="round"/>
      <ellipse cx="-14" cy="30" rx="14" ry="7" fill="#22c55e" transform="rotate(-25 -14 30)"/>
      <circle cx="0" cy="-22" r="14" fill="${color}"/>
      <circle cx="20" cy="-8" r="14" fill="${color}"/>
      <circle cx="13" cy="16" r="14" fill="${color}"/>
      <circle cx="-13" cy="16" r="14" fill="${color}"/>
      <circle cx="-20" cy="-8" r="14" fill="${color}"/>
      <circle cx="0" cy="0" r="12" fill="#fde047"/>
    </g>
  `;
}

function renderHouseSvg(x: number, y: number, color: string): string {
  return `
    <g transform="translate(${x}, ${y})">
      <rect x="-48" y="-12" width="96" height="72" rx="4" fill="${color}"/>
      <polygon points="-58,-12 0,-60 58,-12" fill="#dc2626"/>
      <rect x="-14" y="20" width="28" height="40" rx="3" fill="#78350f"/>
      <rect x="-38" y="4" width="18" height="18" rx="2" fill="#bae6fd"/>
      <rect x="20" y="4" width="18" height="18" rx="2" fill="#bae6fd"/>
    </g>
  `;
}

function renderRocketSvg(x: number, y: number, color: string): string {
  return `
    <g transform="translate(${x}, ${y})">
      <polygon points="0,-64 -24,-16 24,-16" fill="#ef4444"/>
      <rect x="-24" y="-16" width="48" height="68" rx="8" fill="${color}"/>
      <circle cx="0" cy="8" r="13" fill="#38bdf8" stroke="#e2e8f0" stroke-width="4"/>
      <polygon points="-24,26 -42,56 -24,48" fill="#ef4444"/>
      <polygon points="24,26 42,56 24,48" fill="#ef4444"/>
      <polygon points="-14,52 0,84 14,52" fill="#f97316"/>
      <polygon points="-8,52 0,72 8,52" fill="#fde047"/>
    </g>
  `;
}

function renderRobotSvg(x: number, y: number, color: string): string {
  return `
    <g transform="translate(${x}, ${y})">
      <line x1="0" y1="-44" x2="0" y2="-62" stroke="#94a3b8" stroke-width="4"/>
      <circle cx="0" cy="-65" r="5" fill="#10b981"/>
      <rect x="-26" y="-44" width="52" height="38" rx="10" fill="${color}"/>
      <circle cx="-10" cy="-26" r="5" fill="#38bdf8"/>
      <circle cx="10" cy="-26" r="5" fill="#38bdf8"/>
      <rect x="-12" y="-15" width="24" height="5" rx="2" fill="#0f172a"/>
      <rect x="-30" y="-2" width="60" height="52" rx="10" fill="${color}"/>
      <rect x="-16" y="10" width="32" height="22" rx="4" fill="#0f172a"/>
      <circle cx="-6" cy="21" r="4" fill="#10b981"/>
      <circle cx="6" cy="21" r="4" fill="#facc15"/>
      <rect x="-18" y="50" width="12" height="16" rx="3" fill="#64748b"/>
      <rect x="6" y="50" width="12" height="16" rx="3" fill="#64748b"/>
    </g>
  `;
}

function renderTreeSvg(x: number, y: number): string {
  return `
    <g transform="translate(${x}, ${y})">
      <rect x="-10" y="0" width="20" height="62" rx="4" fill="#78350f"/>
      <circle cx="0" cy="-20" r="36" fill="#15803d"/>
      <circle cx="-24" cy="-6" r="24" fill="#16a34a"/>
      <circle cx="24" cy="-6" r="24" fill="#16a34a"/>
      <circle cx="0" cy="-42" r="24" fill="#22c55e"/>
    </g>
  `;
}

function renderHeartSvg(x: number, y: number, color: string): string {
  return `
    <g transform="translate(${x}, ${y})">
      <path d="M 0 32 C -45 0 -48 -36 -22 -42 C -8 -45 0 -30 0 -24 C 0 -30 8 -45 22 -42 C 48 -36 45 0 0 32 Z" fill="${color}"/>
    </g>
  `;
}

/**
 * Cria um objeto SVG individual pronto a ser adicionado como nova camada no Editor.
 */
export function createSingleObjectDataUrl(prompt: string): { label: string; dataUrl: string } {
  const lower = prompt.toLowerCase();
  const isAstronaut = /astronauta|espacial|capacete/.test(lower);
  const sleeping = /dormir/.test(lower);

  let stickPose: 'wave' | 'run' | 'jump' | 'think' | 'idle' = 'wave';
  if (/correr/.test(lower)) stickPose = 'run';
  else if (/saltar|pular/.test(lower)) stickPose = 'jump';
  else if (/pensar/.test(lower)) stickPose = 'think';

  let inner = '';
  let label = 'Objeto';

  if (/gato|gata|gatinho/.test(lower)) {
    label = 'Gato';
    inner = renderCatSvg(96, 96, detectColorNear(prompt, 'gato', '#f97316'), isAstronaut, sleeping);
  } else if (/c[ãa]o|cachorro/.test(lower)) {
    label = 'Cão';
    inner = renderDogSvg(96, 96, detectColorNear(prompt, 'c[ãa]o', '#d97706'));
  } else if (/carro|autom[óo]vel/.test(lower)) {
    label = 'Carro';
    inner = renderCarSvg(96, 96, detectColorNear(prompt, 'carro', '#ef4444'));
  } else if (/barco|navio/.test(lower)) {
    label = 'Barco';
    inner = renderBoatSvg(96, 96, detectColorNear(prompt, 'barco', '#d97706'));
  } else if (/peixe/.test(lower)) {
    label = 'Peixe';
    inner = renderFishSvg(96, 96, detectColorNear(prompt, 'peixe', '#38bdf8'));
  } else if (/p[áa]ssaro|ave/.test(lower)) {
    label = 'Pássaro';
    inner = renderBirdSvg(96, 96, detectColorNear(prompt, 'p[áa]ssaro', '#38bdf8'));
  } else if (/flor/.test(lower)) {
    label = 'Flor';
    inner = renderFlowerSvg(96, 96, detectColorNear(prompt, 'flor', '#f472b6'));
  } else if (/rob[ôo]/.test(lower)) {
    label = 'Robô';
    inner = renderRobotSvg(96, 96, detectColorNear(prompt, 'rob', '#64748b'));
  } else if (/foguet[ãa]o|foguete|nave/.test(lower)) {
    label = 'Foguetão';
    inner = renderRocketSvg(96, 96, detectColorNear(prompt, 'foguet', '#f8fafc'));
  } else if (/casa/.test(lower)) {
    label = 'Casa';
    inner = renderHouseSvg(96, 96, detectColorNear(prompt, 'casa', '#fef3c7'));
  } else if (/árvore|arvore/.test(lower)) {
    label = 'Árvore';
    inner = renderTreeSvg(96, 96);
  } else if (/cora[çc][ãa]o/.test(lower)) {
    label = 'Coração';
    inner = renderHeartSvg(96, 96, detectColorNear(prompt, 'cora', '#ef4444'));
  } else {
    label = 'Stickman';
    inner = renderStickmanSvg(96, 96, detectColorNear(prompt, 'stickman', '#10b981'), stickPose, isAstronaut);
  }

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 192 192" width="192" height="192">${inner}</svg>`;
  return { label, dataUrl: svgToDataUrl(svg) };
}

export function generateProgrammaticSvg(prompt: string): GeneratedSvgResult {
  const width = 512;
  const height = 512;
  const lower = prompt.toLowerCase();

  const bgType = detectBackgroundType(lower);
  const bgSvgContent = renderBackgroundSvg(bgType, width, height);

  const isAstronaut = /astronauta|espacial|capacete/.test(lower);
  const sleeping = /dormir|a dormir|soneca/.test(lower);

  let stickPose: 'wave' | 'run' | 'jump' | 'think' | 'idle' = 'wave';
  if (/correr|a correr|corrida/.test(lower)) stickPose = 'run';
  else if (/saltar|a saltar|pular|salto/.test(lower)) stickPose = 'jump';
  else if (/pensar|a pensar|ideia/.test(lower)) stickPose = 'think';
  else if (/parado/.test(lower)) stickPose = 'idle';

  const elements: { svg: string; label: string }[] = [];

  if (/gato|gata|gatinho/.test(lower)) {
    const qty = detectQuantityNear(prompt, 'gato');
    const color = detectColorNear(prompt, 'gato', '#f97316');
    for (let i = 0; i < qty; i++) {
      elements.push({ label: 'Gato', svg: renderCatSvg(0, 0, color, isAstronaut, sleeping) });
    }
  }

  if (/c[ãa]o|cachorro|cadela/.test(lower)) {
    const qty = detectQuantityNear(prompt, 'c[ãa]o');
    const color = detectColorNear(prompt, 'c[ãa]o', '#d97706');
    for (let i = 0; i < qty; i++) {
      elements.push({ label: 'Cão', svg: renderDogSvg(0, 0, color) });
    }
  }

  if (/stickman|boneco|palito|pessoa|rapaz|rapariga|menino|menina/.test(lower)) {
    const qty = detectQuantityNear(prompt, 'stickman');
    const color = detectColorNear(prompt, 'stickman', '#10b981');
    for (let i = 0; i < qty; i++) {
      elements.push({
        label: 'Stickman',
        svg: renderStickmanSvg(0, 0, color, stickPose, isAstronaut),
      });
    }
  }

  if (/carro|autom[óo]vel/.test(lower)) {
    const qty = detectQuantityNear(prompt, 'carro');
    const color = detectColorNear(prompt, 'carro', '#ef4444');
    for (let i = 0; i < qty; i++) {
      elements.push({ label: 'Carro', svg: renderCarSvg(0, 0, color) });
    }
  }
  if (/barco|navio/.test(lower)) {
    const qty = detectQuantityNear(prompt, 'barco');
    const color = detectColorNear(prompt, 'barco', '#d97706');
    for (let i = 0; i < qty; i++) {
      elements.push({ label: 'Barco', svg: renderBoatSvg(0, 0, color) });
    }
  }
  if (/peixe/.test(lower)) {
    const qty = detectQuantityNear(prompt, 'peixe');
    const color = detectColorNear(prompt, 'peixe', '#38bdf8');
    for (let i = 0; i < qty; i++) {
      elements.push({ label: 'Peixe', svg: renderFishSvg(0, 0, color) });
    }
  }
  if (/p[áa]ssaro|ave/.test(lower)) {
    const qty = detectQuantityNear(prompt, 'p[áa]ssaro');
    const color = detectColorNear(prompt, 'p[áa]ssaro', '#38bdf8');
    for (let i = 0; i < qty; i++) {
      elements.push({ label: 'Pássaro', svg: renderBirdSvg(0, 0, color) });
    }
  }
  if (/flor|jardim/.test(lower)) {
    const qty = detectQuantityNear(prompt, 'flor');
    const color = detectColorNear(prompt, 'flor', '#f472b6');
    for (let i = 0; i < qty; i++) {
      elements.push({ label: 'Flor', svg: renderFlowerSvg(0, 0, color) });
    }
  }
  if (/rob[ôo]|robot/.test(lower)) {
    const qty = detectQuantityNear(prompt, 'rob');
    const color = detectColorNear(prompt, 'rob', '#64748b');
    for (let i = 0; i < qty; i++) {
      elements.push({ label: 'Robô', svg: renderRobotSvg(0, 0, color) });
    }
  }
  if (/foguet[ãa]o|foguete|nave/.test(lower)) {
    const qty = detectQuantityNear(prompt, 'foguet');
    const color = detectColorNear(prompt, 'foguet', '#f8fafc');
    for (let i = 0; i < qty; i++) {
      elements.push({ label: 'Foguetão', svg: renderRocketSvg(0, 0, color) });
    }
  }
  if (/casa|cabana/.test(lower)) {
    const qty = detectQuantityNear(prompt, 'casa');
    const color = detectColorNear(prompt, 'casa', '#fef3c7');
    for (let i = 0; i < qty; i++) {
      elements.push({ label: 'Casa', svg: renderHouseSvg(0, 0, color) });
    }
  }
  if (/árvore|arvore|floresta/.test(lower)) {
    const qty = detectQuantityNear(prompt, '[áa]rvore');
    for (let i = 0; i < qty; i++) {
      elements.push({ label: 'Árvore', svg: renderTreeSvg(0, 0) });
    }
  }
  if (/cora[çc][ãa]o/.test(lower)) {
    const qty = detectQuantityNear(prompt, 'cora');
    const color = detectColorNear(prompt, 'cora', '#ef4444');
    for (let i = 0; i < qty; i++) {
      elements.push({ label: 'Coração', svg: renderHeartSvg(0, 0, color) });
    }
  }

  if (elements.length === 0) {
    elements.push({
      label: 'Stickman',
      svg: renderStickmanSvg(0, 0, '#10b981', stickPose, isAstronaut),
    });
  }

  const count = elements.length;
  const stamp = Date.now();

  const positionedItems = elements.map((el, idx) => {
    const x =
      count === 1
        ? width / 2
        : Math.round(96 + ((width - 192) * idx) / (count - 1));
    const y = height - 156;
    const sameLabelCount = elements.filter((other) => other.label === el.label).length;
    const occurrence =
      sameLabelCount > 1
        ? ` ${elements.slice(0, idx + 1).filter((other) => other.label === el.label).length}`
        : '';
    return {
      ...el,
      displayName: `${el.label}${occurrence}`,
      x,
      y,
      idx,
    };
  });

  const positionedSvgs = positionedItems
    .map(
      (el) =>
        `<g id="layer-obj-${el.idx + 1}" data-layer="${el.displayName}" transform="translate(${el.x}, ${el.y})">${el.svg}</g>`
    )
    .join('\n');

  const textMatch = prompt.match(/(?:escrito|com texto|texto)\s+["“']([^"”']+)["”']/i);
  const customText = textMatch ? textMatch[1] : '';

  const textLayerSvg = customText
    ? `<text x="${width / 2}" y="58" text-anchor="middle" font-family="Plus Jakarta Sans, sans-serif" font-size="28" font-weight="700" fill="#ffffff" stroke="#0f172a" stroke-width="5" paint-order="stroke">${customText.replace(/[<>&]/g, '')}</text>`
    : '';

  const svgCode = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">
  <g id="layer-bg" data-layer="Fundo e Cenário">${bgSvgContent}</g>
  ${positionedSvgs}
  ${textLayerSvg ? `<g id="layer-text" data-layer="Texto">${textLayerSvg}</g>` : ''}
</svg>`;

  const bgOnlySvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">${bgSvgContent}</svg>`;

  const objectLayers: EditorLayer[] = positionedItems.map((el) => {
    const singleSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 192 192" width="192" height="192"><g transform="translate(96, 96)">${el.svg}</g></svg>`;
    return {
      id: `layer_obj_${stamp}_${el.idx}`,
      name: `Objeto: ${el.displayName}`,
      type: 'object',
      visible: true,
      opacity: 1,
      blendMode: 'source-over',
      dataUrl: svgToDataUrl(singleSvg),
      x: el.x,
      y: el.y,
      width: 192,
      height: 192,
      scale: 1,
      rotation: 0,
      brightness: 0,
      contrast: 0,
      saturation: 0,
      hueRotate: 0,
      blur: 0,
      sourcePrompt: el.label,
    };
  });

  const layers: EditorLayer[] = [
    {
      id: `layer_bg_${stamp}`,
      name: 'Fundo e Cenário',
      type: 'image',
      visible: true,
      opacity: 1,
      blendMode: 'source-over',
      dataUrl: svgToDataUrl(bgOnlySvg),
      x: 256,
      y: 256,
      width: 512,
      height: 512,
      scale: 1,
      rotation: 0,
      brightness: 0,
      contrast: 0,
      saturation: 0,
      hueRotate: 0,
      blur: 0,
    },
    ...objectLayers,
  ];

  if (customText) {
    layers.push({
      id: `layer_txt_${stamp + 99}`,
      name: 'Texto',
      type: 'text',
      visible: true,
      opacity: 1,
      blendMode: 'source-over',
      text: customText,
      x: 256,
      y: 58,
      fontSize: 28,
      color: '#ffffff',
      rotation: 0,
    });
  }

  return {
    svgCode,
    dataUrl: svgToDataUrl(svgCode),
    width,
    height,
    summary: `Desenho por código (${elements.map((e) => e.label).join(', ')} · ${objectLayers.length} camadas separadas · fundo ${bgType})`,
    layers,
  };
}

export interface VectorizedSvgResult {
  svgCode: string;
  dataUrl: string;
  colorCount: number;
  layers: EditorLayer[];
}

interface ColorBucket {
  rSum: number;
  gSum: number;
  bSum: number;
  count: number;
  rMin: number;
  rMax: number;
  gMin: number;
  gMax: number;
  bMin: number;
  bMax: number;
}

interface PaletteColor {
  r: number;
  g: number;
  b: number;
  hex: string;
  pixelCount: number;
  paths: string[];
}

function rgbToHex(r: number, g: number, b: number): string {
  return `#${[r, g, b].map((c) => Math.max(0, Math.min(255, c)).toString(16).padStart(2, '0')).join('')}`;
}

function buildMedianCutPalette(data: Uint8ClampedArray, maxColors = 40): PaletteColor[] {
  const fineMap = new Map<number, { rSum: number; gSum: number; bSum: number; count: number; r: number; g: number; b: number }>();

  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 24) continue;
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    // Agrupamento inicial de alta precisão (5 bits/canal -> 32 níveis) mantendo somas exatas
    const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
    const existing = fineMap.get(key);
    if (existing) {
      existing.rSum += r;
      existing.gSum += g;
      existing.bSum += b;
      existing.count += 1;
    } else {
      fineMap.set(key, {
        rSum: r,
        gSum: g,
        bSum: b,
        count: 1,
        r: r >> 3,
        g: g >> 3,
        b: b >> 3,
      });
    }
  }

  const entries = Array.from(fineMap.values());
  if (entries.length === 0) return [];

  const makeBucket = (list: typeof entries): ColorBucket => {
    let rSum = 0;
    let gSum = 0;
    let bSum = 0;
    let count = 0;
    let rMin = 255;
    let rMax = 0;
    let gMin = 255;
    let gMax = 0;
    let bMin = 255;
    let bMax = 0;
    for (const item of list) {
      rSum += item.rSum;
      gSum += item.gSum;
      bSum += item.bSum;
      count += item.count;
      const ar = item.rSum / item.count;
      const ag = item.gSum / item.count;
      const ab = item.bSum / item.count;
      if (ar < rMin) rMin = ar;
      if (ar > rMax) rMax = ar;
      if (ag < gMin) gMin = ag;
      if (ag > gMax) gMax = ag;
      if (ab < bMin) bMin = ab;
      if (ab > bMax) bMax = ab;
    }
    return { rSum, gSum, bSum, count, rMin, rMax, gMin, gMax, bMin, bMax };
  };

  interface SplitNode {
    items: typeof entries;
    bucket: ColorBucket;
  }

  const nodes: SplitNode[] = [{ items: entries, bucket: makeBucket(entries) }];

  while (nodes.length < maxColors) {
    let bestIdx = -1;
    let bestSpan = -1;
    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i];
      if (n.items.length < 2) continue;
      const span = Math.max(
        n.bucket.rMax - n.bucket.rMin,
        n.bucket.gMax - n.bucket.gMin,
        n.bucket.bMax - n.bucket.bMin
      );
      if (span > bestSpan) {
        bestSpan = span;
        bestIdx = i;
      }
    }

    if (bestIdx === -1 || bestSpan < 6) break;

    const target = nodes.splice(bestIdx, 1)[0];
    const b = target.bucket;
    const rSpan = b.rMax - b.rMin;
    const gSpan = b.gMax - b.gMin;
    const bSpan = b.bMax - b.bMin;

    const channel: 'rSum' | 'gSum' | 'bSum' =
      rSpan >= gSpan && rSpan >= bSpan ? 'rSum' : gSpan >= bSpan ? 'gSum' : 'bSum';

    target.items.sort((a, c) => a[channel] / a.count - c[channel] / c.count);

    const halfCount = b.count / 2;
    let acc = 0;
    let splitAt = 1;
    for (let i = 0; i < target.items.length - 1; i++) {
      acc += target.items[i].count;
      if (acc >= halfCount) {
        splitAt = Math.max(1, i + 1);
        break;
      }
    }

    const left = target.items.slice(0, splitAt);
    const right = target.items.slice(splitAt);
    nodes.push({ items: left, bucket: makeBucket(left) });
    nodes.push({ items: right, bucket: makeBucket(right) });
  }

  return nodes.map((n) => {
    const r = Math.round(n.bucket.rSum / n.bucket.count);
    const g = Math.round(n.bucket.gSum / n.bucket.count);
    const b = Math.round(n.bucket.bSum / n.bucket.count);
    return {
      r,
      g,
      b,
      hex: rgbToHex(r, g, b),
      pixelCount: 0,
      paths: [],
    };
  });
}

/**
 * Converte qualquer imagem raster/canvas num SVG vetorial completo com paleta exata (median-cut)
 * e camadas vetoriais separadas e editáveis guardadas na galeria.
 */
export function vectorizeCanvasToFullSvg(
  sourceCanvas: HTMLCanvasElement,
  detailGrid = 128,
  extraLayers: EditorLayer[] = []
): VectorizedSvgResult {
  const cols = detailGrid;
  const rows = Math.max(1, Math.round((sourceCanvas.height / sourceCanvas.width) * cols));

  const sample = document.createElement('canvas');
  sample.width = cols;
  sample.height = rows;
  const sctx = sample.getContext('2d')!;
  sctx.imageSmoothingEnabled = true;
  sctx.imageSmoothingQuality = 'high';
  sctx.drawImage(sourceCanvas, 0, 0, cols, rows);

  const { data } = sctx.getImageData(0, 0, cols, rows);
  const palette = buildMedianCutPalette(data, 40);

  if (palette.length === 0) {
    const emptySvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${sourceCanvas.width} ${sourceCanvas.height}" width="${sourceCanvas.width}" height="${sourceCanvas.height}"></svg>`;
    return {
      svgCode: emptySvg,
      dataUrl: svgToDataUrl(emptySvg),
      colorCount: 0,
      layers: [],
    };
  }

  // Mapeia cada pixel à cor exata mais próxima da paleta calculada
  const nearestCache = new Map<number, number>();
  const findNearestColor = (r: number, g: number, b: number): number => {
    const cacheKey = ((r >> 2) << 12) | ((g >> 2) << 6) | (b >> 2);
    const cached = nearestCache.get(cacheKey);
    if (cached !== undefined) return cached;

    let bestIdx = 0;
    let bestDist = Infinity;
    for (let p = 0; p < palette.length; p++) {
      const c = palette[p];
      const dr = r - c.r;
      const dg = g - c.g;
      const db = b - c.b;
      const dist = dr * dr * 2 + dg * dg * 4 + db * db * 3;
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = p;
      }
    }
    nearestCache.set(cacheKey, bestIdx);
    return bestIdx;
  };

  const cellW = sourceCanvas.width / cols;
  const cellH = sourceCanvas.height / rows;

  for (let y = 0; y < rows; y++) {
    let runStart = 0;
    let prevPaletteIdx = -1;

    for (let x = 0; x <= cols; x++) {
      let paletteIdx = -1;
      if (x < cols) {
        const idx = (y * cols + x) * 4;
        if (data[idx + 3] >= 24) {
          paletteIdx = findNearestColor(data[idx], data[idx + 1], data[idx + 2]);
        }
      }

      if (x === 0) {
        prevPaletteIdx = paletteIdx;
        runStart = 0;
      } else if (paletteIdx !== prevPaletteIdx || x === cols) {
        if (prevPaletteIdx !== -1) {
          const span = x - runStart;
          const rx = (runStart * cellW).toFixed(2);
          const ry = (y * cellH).toFixed(2);
          const rw = (span * cellW + 0.28).toFixed(2);
          const rh = (cellH + 0.28).toFixed(2);
          palette[prevPaletteIdx].paths.push(`M${rx} ${ry}h${rw}v${rh}h-${rw}z`);
          palette[prevPaletteIdx].pixelCount += span;
        }
        prevPaletteIdx = paletteIdx;
        runStart = x;
      }
    }
  }

  // Ordena cores da maior área (fundo) para menor (detalhes/realces)
  const activeColors = palette
    .filter((c) => c.paths.length > 0)
    .sort((a, b) => b.pixelCount - a.pixelCount);

  const totalPixels = Math.max(
    1,
    activeColors.reduce((sum, c) => sum + c.pixelCount, 0)
  );

  // Separa em camadas vetoriais editáveis para o editor (cores principais individuais + detalhes)
  const baseStamp = Date.now();
  const vectorLayers: EditorLayer[] = [];

  const majorCount = Math.min(5, activeColors.length);
  const majorColors = activeColors.slice(0, majorCount);
  const midColors = activeColors.slice(majorCount, Math.min(18, activeColors.length));
  const detailColors = activeColors.slice(Math.min(18, activeColors.length));

  const renderPathsGroup = (items: PaletteColor[]) =>
    items.map((c) => `<path fill="${c.hex}" d="${c.paths.join('')}"/>`).join('\n');

  const wrapLayerSvg = (content: string) =>
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${sourceCanvas.width} ${sourceCanvas.height}" width="${sourceCanvas.width}" height="${sourceCanvas.height}" shape-rendering="crispEdges">${content}</svg>`;

  majorColors.forEach((col, i) => {
    const pct = Math.max(1, Math.round((col.pixelCount / totalPixels) * 100));
    const singleSvg = wrapLayerSvg(`<path fill="${col.hex}" d="${col.paths.join('')}"/>`);
    vectorLayers.push({
      id: `svg_col_${baseStamp}_${i}`,
      name: i === 0 ? `Fundo ${col.hex} (${pct}%)` : `Cor ${col.hex} (${pct}%)`,
      type: 'image',
      visible: true,
      opacity: 1,
      blendMode: 'source-over',
      dataUrl: svgToDataUrl(singleSvg),
    });
  });

  if (midColors.length > 0) {
    vectorLayers.push({
      id: `svg_mid_${baseStamp}`,
      name: `Tons principais (${midColors.length} cores)`,
      type: 'image',
      visible: true,
      opacity: 1,
      blendMode: 'source-over',
      dataUrl: svgToDataUrl(wrapLayerSvg(renderPathsGroup(midColors))),
    });
  }

  if (detailColors.length > 0) {
    vectorLayers.push({
      id: `svg_det_${baseStamp}`,
      name: `Detalhes e realces (${detailColors.length} cores)`,
      type: 'image',
      visible: true,
      opacity: 1,
      blendMode: 'source-over',
      dataUrl: svgToDataUrl(wrapLayerSvg(renderPathsGroup(detailColors))),
    });
  }

  // Preserva camadas vetoriais adicionais (objetos e textos do editor) por cima
  const preservedOverlayLayers = extraLayers
    .filter((l) => l.visible && (l.type === 'object' || l.type === 'text' || l.type === 'paint'))
    .map((l, idx) => ({
      ...l,
      id: `${l.id}_svg_${idx}`,
    }));

  const overlaySvgNodes = preservedOverlayLayers
    .map((l) => {
      if (l.type === 'text' && l.text) {
        const size = l.fontSize ?? 32;
        const safeText = l.text.replace(/[<>&]/g, '');
        const tx = l.x ?? 256;
        const ty = l.y ?? 90;
        const rot = l.rotation ? ` transform="rotate(${l.rotation} ${tx} ${ty})"` : '';
        return `<text x="${tx}" y="${ty}"${rot} text-anchor="middle" dominant-baseline="central" font-family="Plus Jakarta Sans, sans-serif" font-size="${size}" font-weight="700" fill="${l.color || '#ffffff'}" stroke="rgba(0,0,0,0.78)" stroke-width="${Math.max(3, Math.round(size * 0.14))}" paint-order="stroke">${safeText}</text>`;
      }
      if (l.type === 'object' && l.dataUrl) {
        const ow = (l.width ?? 180) * (l.scale ?? 1);
        const oh = (l.height ?? 180) * (l.scale ?? 1);
        const cx = l.x ?? 256;
        const cy = l.y ?? 256;
        const ox = cx - ow / 2;
        const oy = cy - oh / 2;
        const rot = l.rotation ? ` transform="rotate(${l.rotation} ${cx} ${cy})"` : '';
        return `<image href="${l.dataUrl}" x="${ox}" y="${oy}" width="${ow}" height="${oh}" opacity="${l.opacity}"${rot}/>`;
      }
      if (l.type === 'paint' && l.dataUrl) {
        return `<image href="${l.dataUrl}" x="0" y="0" width="${sourceCanvas.width}" height="${sourceCanvas.height}" opacity="${l.opacity}"/>`;
      }
      return '';
    })
    .filter(Boolean)
    .join('\n');

  const svgGroups: string[] = [];
  if (majorColors.length > 0) {
    svgGroups.push(`<g id="layer-base-colors">\n${renderPathsGroup(majorColors)}\n</g>`);
  }
  if (midColors.length > 0) {
    svgGroups.push(`<g id="layer-mid-tones">\n${renderPathsGroup(midColors)}\n</g>`);
  }
  if (detailColors.length > 0) {
    svgGroups.push(`<g id="layer-details">\n${renderPathsGroup(detailColors)}\n</g>`);
  }
  if (overlaySvgNodes) {
    svgGroups.push(`<g id="layer-overlays">\n${overlaySvgNodes}\n</g>`);
  }

  const svgCode = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${sourceCanvas.width} ${sourceCanvas.height}" width="${sourceCanvas.width}" height="${sourceCanvas.height}" shape-rendering="crispEdges">
${svgGroups.join('\n')}
</svg>`;

  return {
    svgCode,
    dataUrl: svgToDataUrl(svgCode),
    colorCount: activeColors.length,
    layers: [...vectorLayers, ...preservedOverlayLayers],
  };
}

/**
 * Decompõe uma imagem real (PNG/JPG/Canvas) em camadas raster independentes e editáveis:
 * - 'subject-bg': separa Fundo da Foto + Sujeito Principal (com preenchimento suave atrás do sujeito).
 * - 'color-regions': separa a foto em 5 regiões por cor dominante para editar/recolorir detalhes isolados.
 */
export function decomposeCanvasIntoRealLayers(
  sourceCanvas: HTMLCanvasElement,
  mode: 'subject-bg' | 'color-regions',
  sensitivity = 46
): EditorLayer[] {
  const w = sourceCanvas.width;
  const h = sourceCanvas.height;
  const sctx = sourceCanvas.getContext('2d')!;
  const srcData = sctx.getImageData(0, 0, w, h);
  const px = srcData.data;
  const stamp = Date.now();

  if (mode === 'subject-bg') {
    // Amostra cores das bordas para identificar o fundo com flood-fill conectado + distância
    const borderSamples: Array<[number, number, number]> = [];
    const step = 16;
    for (let x = 0; x < w; x += step) {
      const top = x * 4;
      const bot = ((h - 1) * w + x) * 4;
      if (px[top + 3] > 24) borderSamples.push([px[top], px[top + 1], px[top + 2]]);
      if (px[bot + 3] > 24) borderSamples.push([px[bot], px[bot + 1], px[bot + 2]]);
    }
    for (let y = 0; y < h; y += step) {
      const left = y * w * 4;
      const right = (y * w + (w - 1)) * 4;
      if (px[left + 3] > 24) borderSamples.push([px[left], px[left + 1], px[left + 2]]);
      if (px[right + 3] > 24) borderSamples.push([px[right], px[right + 1], px[right + 2]]);
    }

    const tolSq = sensitivity * sensitivity * 3;
    const isBgPixel = new Uint8Array(w * h);

    // Flood-fill BFS pelas bordas para separar fundo contínuo do sujeito central
    const visited = new Uint8Array(w * h);
    const queue = new Int32Array(w * h);
    let qHead = 0;
    let qTail = 0;

    const matchesBorder = (idx: number): boolean => {
      const p = idx * 4;
      if (px[p + 3] < 24) return true;
      const r = px[p];
      const g = px[p + 1];
      const b = px[p + 2];
      for (let s = 0; s < borderSamples.length; s++) {
        const [sr, sg, sb] = borderSamples[s];
        const d = (r - sr) ** 2 + (g - sg) ** 2 + (b - sb) ** 2;
        if (d <= tolSq) return true;
      }
      return false;
    };

    for (let x = 0; x < w; x++) {
      const top = x;
      const bot = (h - 1) * w + x;
      if (!visited[top] && matchesBorder(top)) {
        visited[top] = 1;
        queue[qTail++] = top;
      }
      if (!visited[bot] && matchesBorder(bot)) {
        visited[bot] = 1;
        queue[qTail++] = bot;
      }
    }
    for (let y = 1; y < h - 1; y++) {
      const left = y * w;
      const right = y * w + (w - 1);
      if (!visited[left] && matchesBorder(left)) {
        visited[left] = 1;
        queue[qTail++] = left;
      }
      if (!visited[right] && matchesBorder(right)) {
        visited[right] = 1;
        queue[qTail++] = right;
      }
    }

    while (qHead < qTail) {
      const curr = queue[qHead++];
      isBgPixel[curr] = 1;
      const cx = curr % w;
      const cy = (curr - cx) / w;
      const cp = curr * 4;

      const neighbors: number[] = [];
      if (cx > 0) neighbors.push(curr - 1);
      if (cx < w - 1) neighbors.push(curr + 1);
      if (cy > 0) neighbors.push(curr - w);
      if (cy < h - 1) neighbors.push(curr + w);

      for (const nb of neighbors) {
        if (visited[nb]) continue;
        const np = nb * 4;
        const localDist =
          (px[np] - px[cp]) ** 2 + (px[np + 1] - px[cp + 1]) ** 2 + (px[np + 2] - px[cp + 2]) ** 2;
        if (localDist <= tolSq * 0.45 || matchesBorder(nb)) {
          visited[nb] = 1;
          queue[qTail++] = nb;
        }
      }
    }

    // Se o flood-fill cobriu menos de 5% ou mais de 96%, usa distância global às bordas + elipse central
    let bgCount = 0;
    for (let i = 0; i < w * h; i++) if (isBgPixel[i]) bgCount++;
    if (bgCount < w * h * 0.05 || bgCount > w * h * 0.96) {
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const i = y * w + x;
          const dx = (x - w / 2) / (w * 0.34);
          const dy = (y - h / 2) / (h * 0.38);
          const insideCenter = dx * dx + dy * dy < 1;
          isBgPixel[i] = insideCenter && !matchesBorder(i) ? 0 : matchesBorder(i) ? 1 : 0;
        }
      }
    }

    const bgCanvas = document.createElement('canvas');
    bgCanvas.width = w;
    bgCanvas.height = h;
    const bgCtx = bgCanvas.getContext('2d')!;
    const bgImg = bgCtx.createImageData(w, h);

    const fgCanvas = document.createElement('canvas');
    fgCanvas.width = w;
    fgCanvas.height = h;
    const fgCtx = fgCanvas.getContext('2d')!;
    const fgImg = fgCtx.createImageData(w, h);

    for (let i = 0; i < w * h; i++) {
      const p = i * 4;
      if (isBgPixel[i]) {
        bgImg.data[p] = px[p];
        bgImg.data[p + 1] = px[p + 1];
        bgImg.data[p + 2] = px[p + 2];
        bgImg.data[p + 3] = px[p + 3];
      } else {
        fgImg.data[p] = px[p];
        fgImg.data[p + 1] = px[p + 1];
        fgImg.data[p + 2] = px[p + 2];
        fgImg.data[p + 3] = px[p + 3];
        // Deixa o fundo por trás suavemente preenchido com transparência limpa para permitir desfocar/trocar
        bgImg.data[p] = px[p];
        bgImg.data[p + 1] = px[p + 1];
        bgImg.data[p + 2] = px[p + 2];
        bgImg.data[p + 3] = 28;
      }
    }

    bgCtx.putImageData(bgImg, 0, 0);
    fgCtx.putImageData(fgImg, 0, 0);

    return [
      {
        id: `real_bg_${stamp}`,
        name: 'Fundo da foto',
        type: 'image',
        visible: true,
        opacity: 1,
        blendMode: 'source-over',
        dataUrl: bgCanvas.toDataURL('image/png'),
        x: 256,
        y: 256,
        scale: 1,
        brightness: 0,
        contrast: 0,
        saturation: 0,
        hueRotate: 0,
        blur: 0,
      },
      {
        id: `real_fg_${stamp}`,
        name: 'Sujeito principal (frente)',
        type: 'image',
        visible: true,
        opacity: 1,
        blendMode: 'source-over',
        dataUrl: fgCanvas.toDataURL('image/png'),
        x: 256,
        y: 256,
        scale: 1,
        brightness: 0,
        contrast: 0,
        saturation: 0,
        hueRotate: 0,
        blur: 0,
      },
    ];
  }

  // Modo 'color-regions': separa em 5 regiões de cor dominante reais e editáveis
  const palette = buildMedianCutPalette(px, 5);
  if (palette.length === 0) return [];

  const regionCanvases = palette.map(() => {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d')!;
    return { canvas: c, ctx, img: ctx.createImageData(w, h), count: 0 };
  });

  const nearestCache = new Map<number, number>();
  for (let i = 0; i < w * h; i++) {
    const p = i * 4;
    if (px[p + 3] < 24) continue;
    const r = px[p];
    const g = px[p + 1];
    const b = px[p + 2];
    const key = ((r >> 2) << 12) | ((g >> 2) << 6) | (b >> 2);
    let best = nearestCache.get(key);
    if (best === undefined) {
      let bestDist = Infinity;
      best = 0;
      for (let k = 0; k < palette.length; k++) {
        const c = palette[k];
        const dr = r - c.r;
        const dg = g - c.g;
        const db = b - c.b;
        const d = dr * dr * 2 + dg * dg * 4 + db * db * 3;
        if (d < bestDist) {
          bestDist = d;
          best = k;
        }
      }
      nearestCache.set(key, best);
    }

    const reg = regionCanvases[best];
    reg.img.data[p] = r;
    reg.img.data[p + 1] = g;
    reg.img.data[p + 2] = b;
    reg.img.data[p + 3] = px[p + 3];
    reg.count += 1;
  }

  const total = Math.max(1, regionCanvases.reduce((s, r) => s + r.count, 0));
  return regionCanvases
    .map((reg, idx) => ({ reg, pal: palette[idx], idx }))
    .filter((entry) => entry.reg.count > 0)
    .sort((a, b) => b.reg.count - a.reg.count)
    .map((entry, idx) => {
      entry.reg.ctx.putImageData(entry.reg.img, 0, 0);
      const pct = Math.max(1, Math.round((entry.reg.count / total) * 100));
      return {
        id: `real_reg_${stamp}_${idx}`,
        name: `Região ${entry.pal.hex} (${pct}%)`,
        type: 'image' as const,
        visible: true,
        opacity: 1,
        blendMode: 'source-over' as const,
        dataUrl: entry.reg.canvas.toDataURL('image/png'),
        x: 256,
        y: 256,
        scale: 1,
        brightness: 0,
        contrast: 0,
        saturation: 0,
        hueRotate: 0,
        blur: 0,
      };
    });
}

/**
 * Converte um ficheiro .SVG importado em camadas editáveis separadas por grupo (<g>).
 */
export function parseImportedSvgToLayers(svgText: string): {
  dataUrl: string;
  layers: EditorLayer[];
} {
  const dataUrl = svgToDataUrl(svgText);
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(svgText, 'image/svg+xml');
    const svgEl = doc.querySelector('svg');
    if (!svgEl) return { dataUrl, layers: [] };

    const viewBox = svgEl.getAttribute('viewBox') || '0 0 512 512';
    const defs = Array.from(svgEl.querySelectorAll(':scope > defs'))
      .map((d) => d.outerHTML)
      .join('');
    const groups = Array.from(svgEl.querySelectorAll(':scope > g'));
    if (groups.length === 0) return { dataUrl, layers: [] };

    const stamp = Date.now();
    const layers: EditorLayer[] = groups.slice(0, 12).map((g, idx) => {
      const label =
        g.getAttribute('data-layer') ||
        g.getAttribute('id') ||
        `Camada SVG ${idx + 1}`;
      const wrapped = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" width="512" height="512">${defs}${g.outerHTML}</svg>`;
      return {
        id: `imp_svg_${stamp}_${idx}`,
        name: label,
        type: 'image',
        visible: true,
        opacity: 1,
        blendMode: 'source-over',
        dataUrl: svgToDataUrl(wrapped),
      };
    });

    return { dataUrl, layers };
  } catch {
    return { dataUrl, layers: [] };
  }
}

function describeRgbColorPt(r: number, g: number, b: number): string {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const lum = (r + g + b) / 3;
  const sat = max === 0 ? 0 : (max - min) / max;

  if (sat < 0.16) {
    if (lum < 65) return 'Escuro';
    if (lum > 195) return 'Claro';
    return 'Neutro';
  }
  if (r >= g && r >= b) {
    if (g > 155 && b < 110) return 'Amarelo';
    if (g > 95 && b < 100) return 'Laranja';
    if (b > 135) return 'Rosa/Roxo';
    return 'Vermelho';
  }
  if (g >= r && g >= b) {
    if (b > 160 && r < 110) return 'Ciano';
    return 'Verde';
  }
  if (r > 130 && g < 110) return 'Roxo';
  return 'Azul';
}

function describePositionPt(cx: number, cy: number, w: number, h: number): string {
  const horiz = cx < w * 0.36 ? 'Esq.' : cx > w * 0.64 ? 'Dir.' : 'Centro';
  const vert = cy < h * 0.34 ? 'Topo' : cy > h * 0.68 ? 'Base' : '';
  return vert && horiz === 'Centro' ? vert : vert ? `${vert} ${horiz}` : horiz;
}

export interface DetectedObjectsResult {
  layers: EditorLayer[];
  objectCount: number;
  summary: string;
}

/**
 * Deteção e extração de objetos estilo Nano Banana 3:
 * Identifica sujeitos/objetos distintos na foto, extrai cada um para a sua própria
 * camada móvel e editável (com dimensões reais) e preenche suavemente o fundo atrás deles.
 */
export function detectObjectsFromCanvas(
  sourceCanvas: HTMLCanvasElement,
  sensitivity = 46
): DetectedObjectsResult {
  const w = sourceCanvas.width;
  const h = sourceCanvas.height;
  const gw = 256;
  const gh = 256;

  // 1. Trabalha numa grelha 256x256 para deteção rápida em telemóvel
  const gridCanvas = document.createElement('canvas');
  gridCanvas.width = gw;
  gridCanvas.height = gh;
  const gctx = gridCanvas.getContext('2d')!;
  gctx.drawImage(sourceCanvas, 0, 0, gw, gh);
  const gpx = gctx.getImageData(0, 0, gw, gh).data;

  // Verifica se a imagem já tem transparência relevante
  let transparentCount = 0;
  for (let i = 0; i < gw * gh; i++) {
    if (gpx[i * 4 + 3] < 32) transparentCount++;
  }
  const hasTransparency = transparentCount > gw * gh * 0.06;

  const fgMask = new Uint8Array(gw * gh);

  if (hasTransparency) {
    for (let i = 0; i < gw * gh; i++) {
      fgMask[i] = gpx[i * 4 + 3] >= 36 ? 1 : 0;
    }
  } else {
    // Amostragem das bordas + flood-fill BFS para isolar o fundo dos objetos
    const borderSamples: Array<[number, number, number]> = [];
    const step = 8;
    for (let x = 0; x < gw; x += step) {
      const t = x * 4;
      const b = ((gh - 1) * gw + x) * 4;
      borderSamples.push([gpx[t], gpx[t + 1], gpx[t + 2]]);
      borderSamples.push([gpx[b], gpx[b + 1], gpx[b + 2]]);
    }
    for (let y = 0; y < gh; y += step) {
      const l = y * gw * 4;
      const r = (y * gw + (gw - 1)) * 4;
      borderSamples.push([gpx[l], gpx[l + 1], gpx[l + 2]]);
      borderSamples.push([gpx[r], gpx[r + 1], gpx[r + 2]]);
    }

    const tolSq = sensitivity * sensitivity * 3;
    const isBg = new Uint8Array(gw * gh);
    const visited = new Uint8Array(gw * gh);
    const queue = new Int32Array(gw * gh);
    let qHead = 0;
    let qTail = 0;

    const matchesBorder = (idx: number): boolean => {
      const p = idx * 4;
      const r = gpx[p];
      const g = gpx[p + 1];
      const b = gpx[p + 2];
      for (let s = 0; s < borderSamples.length; s++) {
        const [sr, sg, sb] = borderSamples[s];
        const d = (r - sr) ** 2 + (g - sg) ** 2 + (b - sb) ** 2;
        if (d <= tolSq) return true;
      }
      return false;
    };

    for (let x = 0; x < gw; x++) {
      const top = x;
      const bot = (gh - 1) * gw + x;
      if (!visited[top] && matchesBorder(top)) {
        visited[top] = 1;
        queue[qTail++] = top;
      }
      if (!visited[bot] && matchesBorder(bot)) {
        visited[bot] = 1;
        queue[qTail++] = bot;
      }
    }
    for (let y = 1; y < gh - 1; y++) {
      const left = y * gw;
      const right = y * gw + (gw - 1);
      if (!visited[left] && matchesBorder(left)) {
        visited[left] = 1;
        queue[qTail++] = left;
      }
      if (!visited[right] && matchesBorder(right)) {
        visited[right] = 1;
        queue[qTail++] = right;
      }
    }

    while (qHead < qTail) {
      const curr = queue[qHead++];
      isBg[curr] = 1;
      const cx = curr % gw;
      const cy = (curr - cx) / gw;
      const cp = curr * 4;

      const nbs: number[] = [];
      if (cx > 0) nbs.push(curr - 1);
      if (cx < gw - 1) nbs.push(curr + 1);
      if (cy > 0) nbs.push(curr - gw);
      if (cy < gh - 1) nbs.push(curr + gw);

      for (const nb of nbs) {
        if (visited[nb]) continue;
        const np = nb * 4;
        const localDist =
          (gpx[np] - gpx[cp]) ** 2 +
          (gpx[np + 1] - gpx[cp + 1]) ** 2 +
          (gpx[np + 2] - gpx[cp + 2]) ** 2;
        if (localDist <= tolSq * 0.42 || matchesBorder(nb)) {
          visited[nb] = 1;
          queue[qTail++] = nb;
        }
      }
    }

    let bgCount = 0;
    for (let i = 0; i < gw * gh; i++) if (isBg[i]) bgCount++;

    // Fallback por contraste cromático quando o fundo é complexo nas margens
    if (bgCount < gw * gh * 0.06 || bgCount > gw * gh * 0.94) {
      const avgR = borderSamples.reduce((a, c) => a + c[0], 0) / Math.max(1, borderSamples.length);
      const avgG = borderSamples.reduce((a, c) => a + c[1], 0) / Math.max(1, borderSamples.length);
      const avgB = borderSamples.reduce((a, c) => a + c[2], 0) / Math.max(1, borderSamples.length);
      const strictSq = Math.max(600, sensitivity * sensitivity * 1.8);

      for (let y = 0; y < gh; y++) {
        for (let x = 0; x < gw; x++) {
          const i = y * gw + x;
          const p = i * 4;
          const dist =
            (gpx[p] - avgR) ** 2 + (gpx[p + 1] - avgG) ** 2 + (gpx[p + 2] - avgB) ** 2;
          const nearEdge = x < 10 || x > gw - 11 || y < 10 || y > gh - 11;
          fgMask[i] = !nearEdge && dist > strictSq ? 1 : 0;
        }
      }
    } else {
      for (let i = 0; i < gw * gh; i++) {
        fgMask[i] = isBg[i] ? 0 : 1;
      }
    }
  }

  // 2. Fecho morfológico ligeiro (dilate + erode) para unir partes do mesmo objeto
  const dilate = (src: Uint8Array): Uint8Array => {
    const out = new Uint8Array(gw * gh);
    for (let y = 1; y < gh - 1; y++) {
      for (let x = 1; x < gw - 1; x++) {
        const i = y * gw + x;
        if (
          src[i] ||
          src[i - 1] ||
          src[i + 1] ||
          src[i - gw] ||
          src[i + gw]
        ) {
          out[i] = 1;
        }
      }
    }
    return out;
  };
  const erode = (src: Uint8Array): Uint8Array => {
    const out = new Uint8Array(gw * gh);
    for (let y = 1; y < gh - 1; y++) {
      for (let x = 1; x < gw - 1; x++) {
        const i = y * gw + x;
        if (src[i] && src[i - 1] && src[i + 1] && src[i - gw] && src[i + gw]) {
          out[i] = 1;
        }
      }
    }
    return out;
  };

  const closedMask = erode(dilate(dilate(fgMask)));

  // 3. Rotulagem de componentes ligados (8-conectividade)
  const labels = new Int32Array(gw * gh);
  const compQueue = new Int32Array(gw * gh);
  interface DetectedComp {
    id: number;
    count: number;
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
    rSum: number;
    gSum: number;
    bSum: number;
  }
  const components: DetectedComp[] = [];
  let nextLabel = 1;

  for (let i = 0; i < gw * gh; i++) {
    if (closedMask[i] !== 1 || labels[i] !== 0) continue;
    const labelId = nextLabel++;
    let head = 0;
    let tail = 0;
    compQueue[tail++] = i;
    labels[i] = labelId;

    const comp: DetectedComp = {
      id: labelId,
      count: 0,
      minX: gw,
      maxX: 0,
      minY: gh,
      maxY: 0,
      rSum: 0,
      gSum: 0,
      bSum: 0,
    };

    while (head < tail) {
      const curr = compQueue[head++];
      const x = curr % gw;
      const y = (curr - x) / gw;
      const p = curr * 4;

      comp.count++;
      if (x < comp.minX) comp.minX = x;
      if (x > comp.maxX) comp.maxX = x;
      if (y < comp.minY) comp.minY = y;
      if (y > comp.maxY) comp.maxY = y;
      comp.rSum += gpx[p];
      comp.gSum += gpx[p + 1];
      comp.bSum += gpx[p + 2];

      for (let dy = -1; dy <= 1; dy++) {
        const ny = y + dy;
        if (ny < 0 || ny >= gh) continue;
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;
          const nx = x + dx;
          if (nx < 0 || nx >= gw) continue;
          const nb = ny * gw + nx;
          if (closedMask[nb] === 1 && labels[nb] === 0) {
            labels[nb] = labelId;
            compQueue[tail++] = nb;
          }
        }
      }
    }
    components.push(comp);
  }

  let kept = components
    .filter((c) => c.count >= Math.round(gw * gh * 0.008))
    .sort((a, b) => b.count - a.count)
    .slice(0, 8);

  if (kept.length === 0) {
    kept = components
      .filter((c) => c.count >= 80)
      .sort((a, b) => b.count - a.count)
      .slice(0, 6);
  }

  // Fallback para sujeito único caso toda a grelha tenha falhado
  if (kept.length === 0) {
    const basic = decomposeCanvasIntoRealLayers(sourceCanvas, 'subject-bg', sensitivity);
    return {
      layers: basic,
      objectCount: Math.max(0, basic.length - 1),
      summary:
        basic.length > 1
          ? 'Separação base concluída (Fundo + Sujeito principal).'
          : 'Não foi possível isolar objetos separados nesta imagem.',
    };
  }

  // Ordena da esquerda para a direita para numeração intuitiva
  kept.sort((a, b) => (a.minX + a.maxX) / 2 - (b.minX + b.maxX) / 2);

  const keptIds = new Set(kept.map((c) => c.id));
  const sctx = sourceCanvas.getContext('2d')!;
  const fullData = sctx.getImageData(0, 0, w, h);
  const fullPx = fullData.data;

  // 4. Constrói fundo limpo com inpainting rápido onde estavam os objetos
  const bgCanvas = document.createElement('canvas');
  bgCanvas.width = w;
  bgCanvas.height = h;
  const bgCtx = bgCanvas.getContext('2d')!;
  const bgImg = bgCtx.createImageData(w, h);
  const bgPx = bgImg.data;
  bgPx.set(fullPx);

  const inpaintMask = new Uint8Array(w * h);
  const scaleX = gw / w;
  const scaleY = gh / h;

  for (let y = 0; y < h; y++) {
    const gy = Math.min(gh - 1, Math.floor(y * scaleY));
    for (let x = 0; x < w; x++) {
      const gx = Math.min(gw - 1, Math.floor(x * scaleX));
      const lbl = labels[gy * gw + gx];
      if (keptIds.has(lbl)) {
        inpaintMask[y * w + x] = 1;
      }
    }
  }

  // Dilata 2px a máscara de inpainting para não deixar halo colorido no fundo
  const expandedMask = new Uint8Array(inpaintMask);
  for (let pass = 0; pass < 2; pass++) {
    const prev = new Uint8Array(expandedMask);
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const i = y * w + x;
        if (prev[i - 1] || prev[i + 1] || prev[i - w] || prev[i + w]) {
          expandedMask[i] = 1;
        }
      }
    }
  }

  if (!hasTransparency) {
    for (let pass = 0; pass < 34; pass++) {
      let remaining = 0;
      const updates: Array<[number, number, number, number]> = [];
      for (let y = 1; y < h - 1; y++) {
        for (let x = 1; x < w - 1; x++) {
          const idx = y * w + x;
          if (expandedMask[idx] !== 1) continue;
          let sr = 0;
          let sg = 0;
          let sb = 0;
          let n = 0;
          const nbs = [idx - 1, idx + 1, idx - w, idx + w];
          for (const nb of nbs) {
            if (expandedMask[nb] === 0) {
              const p = nb * 4;
              sr += bgPx[p];
              sg += bgPx[p + 1];
              sb += bgPx[p + 2];
              n++;
            }
          }
          if (n > 0) {
            updates.push([
              idx,
              Math.round(sr / n),
              Math.round(sg / n),
              Math.round(sb / n),
            ]);
          } else {
            remaining++;
          }
        }
      }
      for (const [idx, r, g, b] of updates) {
        const p = idx * 4;
        bgPx[p] = r;
        bgPx[p + 1] = g;
        bgPx[p + 2] = b;
        bgPx[p + 3] = 255;
        expandedMask[idx] = 0;
      }
      if (remaining === 0) break;
    }

    // Suavização final para zonas muito amplas que ainda tenham pixels por preencher
    for (let i = 0; i < w * h; i++) {
      if (expandedMask[i] === 1) {
        bgPx[i * 4 + 3] = 90;
      }
    }
  } else {
    for (let i = 0; i < w * h; i++) {
      if (expandedMask[i] === 1) {
        bgPx[i * 4 + 3] = 0;
      }
    }
  }

  bgCtx.putImageData(bgImg, 0, 0);

  const stamp = Date.now();
  const bgLayer: EditorLayer = {
    id: `nano_bg_${stamp}`,
    name: 'Fundo limpo (sem objetos)',
    type: 'image',
    visible: true,
    opacity: 1,
    blendMode: 'source-over',
    dataUrl: bgCanvas.toDataURL('image/png'),
    x: Math.round(w / 2),
    y: Math.round(h / 2),
    width: w,
    height: h,
    scale: 1,
    rotation: 0,
    brightness: 0,
    contrast: 0,
    saturation: 0,
    hueRotate: 0,
    blur: 0,
  };

  // 5. Extrai cada objeto para a sua própria camada recortada com coordenadas reais
  const objectLayers: EditorLayer[] = kept.map((comp, idx) => {
    const pad = 6;
    const minX = Math.max(0, Math.floor((comp.minX / gw) * w) - pad);
    const maxX = Math.min(w - 1, Math.ceil(((comp.maxX + 1) / gw) * w) + pad);
    const minY = Math.max(0, Math.floor((comp.minY / gh) * h) - pad);
    const maxY = Math.min(h - 1, Math.ceil(((comp.maxY + 1) / gh) * h) + pad);

    const cropW = Math.max(16, maxX - minX + 1);
    const cropH = Math.max(16, maxY - minY + 1);
    const cx = Math.round(minX + cropW / 2);
    const cy = Math.round(minY + cropH / 2);

    const objCanvas = document.createElement('canvas');
    objCanvas.width = cropW;
    objCanvas.height = cropH;
    const objCtx = objCanvas.getContext('2d')!;
    const objImg = objCtx.createImageData(cropW, cropH);
    const objPx = objImg.data;

    for (let ly = 0; ly < cropH; ly++) {
      const sy = minY + ly;
      const gy = Math.min(gh - 1, Math.floor(sy * scaleY));
      for (let lx = 0; lx < cropW; lx++) {
        const sx = minX + lx;
        const gx = Math.min(gw - 1, Math.floor(sx * scaleX));
        const dp = (ly * cropW + lx) * 4;
        if (labels[gy * gw + gx] === comp.id) {
          const sp = (sy * w + sx) * 4;
          objPx[dp] = fullPx[sp];
          objPx[dp + 1] = fullPx[sp + 1];
          objPx[dp + 2] = fullPx[sp + 2];
          objPx[dp + 3] = fullPx[sp + 3];
        } else {
          objPx[dp + 3] = 0;
        }
      }
    }

    objCtx.putImageData(objImg, 0, 0);

    const avgR = Math.round(comp.rSum / comp.count);
    const avgG = Math.round(comp.gSum / comp.count);
    const avgB = Math.round(comp.bSum / comp.count);
    const colorName = describeRgbColorPt(avgR, avgG, avgB);
    const posName = describePositionPt(cx, cy, w, h);
    const labelName = `Objeto ${idx + 1} · ${colorName} (${posName})`;

    return {
      id: `nano_obj_${stamp}_${idx}`,
      name: labelName,
      type: 'object',
      visible: true,
      opacity: 1,
      blendMode: 'source-over',
      dataUrl: objCanvas.toDataURL('image/png'),
      x: cx,
      y: cy,
      width: cropW,
      height: cropH,
      scale: 1,
      rotation: 0,
      brightness: 0,
      contrast: 0,
      saturation: 0,
      hueRotate: 0,
      blur: 0,
      sourcePrompt: labelName,
    };
  });

  return {
    layers: [bgLayer, ...objectLayers],
    objectCount: objectLayers.length,
    summary: `${objectLayers.length} ${objectLayers.length === 1 ? 'objeto detetado' : 'objetos detetados'} em camadas móveis e editáveis (com fundo limpo).`,
  };
}

