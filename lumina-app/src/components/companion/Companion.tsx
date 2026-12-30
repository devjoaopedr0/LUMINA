import { useId } from 'react';
import { COMPANION_AREAS, COMPANION_INFO, STAGE_LABEL, type CompanionLight, type Level } from '@/lib/companion';
import type { CompanionKind } from '@/lib/preferences';

const INK = '#1f2937';
const CREAM = '#fff8e1';
const LIGHT = 'var(--color-primary)';

function Face({ x, y }: { x: number; y: number }) {
  return (
    <g>
      <circle cx={x - 9} cy={y} r="3.6" fill={INK} />
      <circle cx={x + 9} cy={y} r="3.6" fill={INK} />
      <circle cx={x - 7.8} cy={y - 1.3} r="1.2" fill="#fff" />
      <circle cx={x + 10.2} cy={y - 1.3} r="1.2" fill="#fff" />
      <path d={`M${x - 5} ${y + 7} Q${x} ${y + 12} ${x + 5} ${y + 7}`} fill="none" stroke={INK} strokeWidth="2.4" strokeLinecap="round" />
      <ellipse cx={x - 16} cy={y + 6} rx="3.4" ry="2.2" fill="#fb7185" opacity="0.45" />
      <ellipse cx={x + 16} cy={y + 6} rx="3.4" ry="2.2" fill="#fb7185" opacity="0.45" />
    </g>
  );
}

function Body({ kind }: { kind: CompanionKind }) {
  if (kind === 'VAGALUME') return (
    <g>
      <ellipse cx="57" cy="76" rx="22" ry="13" fill="#dbeafe" opacity="0.9" transform="rotate(28 57 76)" />
      <ellipse cx="103" cy="76" rx="22" ry="13" fill="#dbeafe" opacity="0.9" transform="rotate(-28 103 76)" />
      <ellipse cx="80" cy="101" rx="21" ry="25" fill={LIGHT} />
      <path d="M61 96h38M60 107h40" stroke={INK} strokeOpacity="0.22" strokeWidth="3" />
      <path d="M71 47Q64 33 55 34M89 47Q96 33 105 34" fill="none" stroke="#475569" strokeWidth="3" strokeLinecap="round" />
      <circle cx="55" cy="34" r="4" fill={LIGHT} /><circle cx="105" cy="34" r="4" fill={LIGHT} />
      <circle cx="80" cy="68" r="26" fill={CREAM} />
      <Face x={80} y={66} />
    </g>
  );
  if (kind === 'COMETA') return (
    <g>
      <path d="M86 57Q48 42 22 58Q42 60 50 68Q30 70 18 86Q42 82 54 90Q42 98 38 112Q62 104 86 111Z" fill={LIGHT} opacity="0.55" />
      <path d="M88 63Q58 58 42 68Q58 74 62 82Q50 86 46 96Q66 96 88 103Z" fill={LIGHT} />
      <circle cx="92" cy="82" r="29" fill={CREAM} />
      <circle cx="104" cy="62" r="4" fill={LIGHT} opacity="0.6" /><circle cx="112" cy="97" r="3" fill={LIGHT} opacity="0.6" />
      <Face x={92} y={80} />
    </g>
  );
  if (kind === 'LUA') return (
    <g>
      <circle cx="80" cy="80" r="37" fill={CREAM} />
      <path d="M80 43a37 37 0 1 0 0 74a47 47 0 0 1 0-74Z" fill={LIGHT} opacity="0.6" />
      <circle cx="98" cy="57" r="5" fill={LIGHT} opacity="0.35" /><circle cx="102" cy="103" r="4" fill={LIGHT} opacity="0.35" />
      <Face x={84} y={78} />
    </g>
  );
  return (
    <g>
      <path d="M78 47L30 32V60ZM82 47L130 32V60Z" fill={LIGHT} opacity="0.5" />
      <path d="M62 60h36l8 60H54Z" fill={CREAM} />
      <path d="M58.2 94h43.6l1.8 13H56.4Z" fill="#f87171" />
      <rect x="64" y="38" width="32" height="20" rx="4" fill={LIGHT} />
      <path d="M60 39L80 25L100 39Z" fill="#475569" /><rect x="58" y="56" width="44" height="6" rx="3" fill="#475569" />
      <Face x={80} y={75} />
    </g>
  );
}

const STARS = [[24, 34], [138, 40], [20, 116], [142, 112], [80, 10]];

/** Personagem em SVG. As quatro luzes em volta são as áreas do ENEM. */
export function Companion({ kind, name, light, className }: { kind: CompanionKind; name?: string; light?: CompanionLight; className?: string }) {
  const id = useId();
  const stage: Level = light?.stage ?? 1;
  const label = `${name ?? COMPANION_INFO[kind].label}${light ? `, fase ${STAGE_LABEL[stage]}` : ''}`;
  // Sem as luzes em volta, o personagem ocupa o espaço todo.
  const scale = light ? 0.72 + stage * 0.06 : 1.15;
  return (
    <svg viewBox="0 0 160 160" role="img" aria-label={label} className={className}>
      <defs>
        <radialGradient id={id}><stop offset="0%" stopColor={LIGHT} stopOpacity={0.25 + stage * 0.14} /><stop offset="100%" stopColor={LIGHT} stopOpacity="0" /></radialGradient>
      </defs>
      <circle cx="80" cy="80" r={46 + stage * 8} fill={`url(#${id})`} />
      {stage >= 3 ? <circle cx="80" cy="80" r="62" fill="none" stroke={LIGHT} strokeOpacity="0.45" strokeWidth="1.5" strokeDasharray="3 6" /> : null}
      {stage === 4 ? STARS.map(([x, y]) => <path key={x} d={`M${x} ${y - 6}l1.7 4.3 4.3 1.7-4.3 1.7-1.7 4.3-1.7-4.3-4.3-1.7 4.3-1.7Z`} fill={LIGHT} />) : null}
      <g transform={`translate(80 80) scale(${scale}) translate(-80 -80)`}><Body kind={kind} /></g>
      {light ? COMPANION_AREAS.map(({ area, color }, index) => {
        const angle = ((index * 90 + 45) * Math.PI) / 180;
        const x = 80 + 66 * Math.cos(angle);
        const y = 80 + 66 * Math.sin(angle);
        const { level } = light.areas[area];
        return level === 0
          ? <circle key={area} cx={x} cy={y} r="4" fill="none" stroke={color} strokeOpacity="0.5" strokeWidth="1.5" />
          : <g key={area}><circle cx={x} cy={y} r={5 + level * 2} fill={color} opacity="0.25" /><circle cx={x} cy={y} r={3 + level} fill={color} /></g>;
      }) : null}
    </svg>
  );
}
