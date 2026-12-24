import React, { useId } from 'react';

export interface TablePenSpec {
  id: string;
  label: string;
  color: string;
  tiltClass: string;
  nudgeClass?: string;
  functionLabel?: string;
  kind?: 'pen' | 'brush';
}

export const STUDIO_TABLE_PENS_LEFT: TablePenSpec[] = [
  {
    id: 'black',
    label: 'Classic Black',
    color: '#1B1A17',
    tiltClass: 'rotate-[16deg]',
    nudgeClass: 'translate-x-0.5',
    functionLabel: 'Sketch & outline ink',
    kind: 'pen',
  },
  {
    id: 'navy',
    label: 'Fountain Navy',
    color: '#1E3A8A',
    tiltClass: 'rotate-[7deg]',
    nudgeClass: '-translate-x-0.5',
    functionLabel: 'Sketch & outline ink',
    kind: 'pen',
  },
  {
    id: 'cobalt',
    label: 'Cobalt Blue',
    color: '#2563EB',
    tiltClass: '-rotate-[5deg]',
    nudgeClass: 'translate-x-1',
    functionLabel: 'Sketch & outline ink',
    kind: 'pen',
  },
  {
    id: 'brush-vermilion',
    label: 'Vermilion Brush',
    color: '#DC2626',
    tiltClass: '-rotate-[14deg]',
    nudgeClass: '-translate-x-0.5',
    functionLabel: 'Paint with artist brush',
    kind: 'brush',
  },
  {
    id: 'brush-ultramarine',
    label: 'Ultramarine Brush',
    color: '#1D4ED8',
    tiltClass: 'rotate-[11deg]',
    nudgeClass: 'translate-x-0.5',
    functionLabel: 'Paint with artist brush',
    kind: 'brush',
  },
];

export const STUDIO_TABLE_PENS_RIGHT: TablePenSpec[] = [
  {
    id: 'brush-viridian',
    label: 'Viridian Brush',
    color: '#059669',
    tiltClass: '-rotate-[14deg]',
    nudgeClass: '-translate-x-0.5',
    functionLabel: 'Paint with artist brush',
    kind: 'brush',
  },
  {
    id: 'brush-ochre',
    label: 'Cadmium Ochre Brush',
    color: '#EA580C',
    tiltClass: '-rotate-[6deg]',
    nudgeClass: 'translate-x-0.5',
    functionLabel: 'Paint with artist brush',
    kind: 'brush',
  },
  {
    id: 'forest',
    label: 'Forest Green',
    color: '#166534',
    tiltClass: 'rotate-[6deg]',
    nudgeClass: '-translate-x-0.5',
    functionLabel: 'Sketch & outline ink',
    kind: 'pen',
  },
  {
    id: 'sepia',
    label: 'Sepia Brown',
    color: '#78350F',
    tiltClass: '-rotate-[8deg]',
    nudgeClass: 'translate-x-0.5',
    functionLabel: 'Sketch & outline ink',
    kind: 'pen',
  },
  {
    id: 'plum',
    label: 'Plum Violet',
    color: '#6D28D9',
    tiltClass: 'rotate-[16deg]',
    nudgeClass: 'translate-x-0',
    functionLabel: 'Sketch & outline ink',
    kind: 'pen',
  },
];

const DeskPenSvg: React.FC<{
  color: string;
  orientation?: 'vertical' | 'horizontal';
  active?: boolean;
}> = ({ color, orientation = 'vertical', active = false }) => {
  const isLight =
    color.toLowerCase() === '#ffffff' ||
    color.toLowerCase() === '#facc15' ||
    color.toLowerCase() === '#f3f4f6';

  if (orientation === 'horizontal') {
    return (
      <svg
        viewBox="0 0 68 18"
        fill="none"
        aria-hidden="true"
        className={`w-10 h-3 transition-transform duration-150 ${
          active ? 'studio-pen-shadow-active' : 'studio-pen-shadow'
        }`}
      >
        <rect
          x="2"
          y="4"
          width="42"
          height="10"
          rx="4"
          fill={color}
          stroke={isLight ? '#94A3B8' : 'rgba(15,23,42,0.3)'}
          strokeWidth="0.9"
        />
        <rect x="6" y="5.5" width="34" height="2" rx="1" fill="rgba(255,255,255,0.34)" />
        <rect x="8" y="2.5" width="16" height="2.2" rx="1.1" fill="#E2E8F0" />
        <rect x="42" y="3.5" width="4" height="11" rx="1" fill="#CBD5E1" />
        <path
          d="M46 4.2L57 6.8V11.2L46 13.8V4.2Z"
          fill="#27272A"
          stroke="rgba(255,255,255,0.16)"
          strokeWidth="0.6"
        />
        <path
          d="M57 7.1L65.5 9L57 10.9V7.1Z"
          fill={color}
          stroke={isLight ? '#64748B' : 'rgba(15,23,42,0.35)'}
          strokeWidth="0.6"
        />
      </svg>
    );
  }

  return (
    <svg
      viewBox="0 0 22 76"
      fill="none"
      aria-hidden="true"
      className={`w-5 h-[50px] lg:w-6 lg:h-[60px] transition-transform duration-150 ${
        active ? 'studio-pen-shadow-active' : 'studio-pen-shadow'
      }`}
    >
      <rect
        x="5"
        y="4"
        width="12"
        height="46"
        rx="4.5"
        fill={color}
        stroke={isLight ? '#94A3B8' : 'rgba(15,23,42,0.32)'}
        strokeWidth="1"
      />
      <rect x="7" y="8" width="2.4" height="38" rx="1.2" fill="rgba(255,255,255,0.34)" />
      <rect
        x="15.2"
        y="9"
        width="2.6"
        height="18"
        rx="1.3"
        fill="#E2E8F0"
        stroke="rgba(15,23,42,0.22)"
        strokeWidth="0.6"
      />
      <rect x="4.5" y="48" width="13" height="4.2" rx="1.2" fill="#CBD5E1" />
      <rect x="4.5" y="49.2" width="13" height="1.2" fill="#F8FAFC" opacity="0.6" />
      <path
        d="M5.5 52.2H16.5L13.6 64H8.4L5.5 52.2Z"
        fill="#27272A"
        stroke="rgba(255,255,255,0.16)"
        strokeWidth="0.7"
      />
      <path
        d="M8.8 64H13.2L11 73.2L8.8 64Z"
        fill={color}
        stroke={isLight ? '#64748B' : 'rgba(15,23,42,0.4)'}
        strokeWidth="0.7"
      />
    </svg>
  );
};

const DeskBrushSvg: React.FC<{
  color: string;
  orientation?: 'vertical' | 'horizontal';
  active?: boolean;
}> = ({ color, orientation = 'vertical', active = false }) => {
  const uid = useId().replace(/:/g, '');
  const woodGradId = `brush-wood-${uid}`;
  const ferruleGradId = `brush-ferrule-${uid}`;
  const bristleGradId = `brush-bristle-${uid}`;
  const isLight =
    color.toLowerCase() === '#ffffff' ||
    color.toLowerCase() === '#facc15' ||
    color.toLowerCase() === '#f3f4f6';

  if (orientation === 'horizontal') {
    return (
      <svg
        viewBox="0 0 80 20"
        fill="none"
        aria-hidden="true"
        className={`w-11 h-3.5 transition-transform duration-150 ${
          active ? 'studio-pen-shadow-active' : 'studio-pen-shadow'
        }`}
      >
        <defs>
          <linearGradient id={woodGradId} x1="0" y1="6" x2="0" y2="14" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#D79450" />
            <stop offset="45%" stopColor="#A96228" />
            <stop offset="100%" stopColor="#723E14" />
          </linearGradient>
          <linearGradient id={ferruleGradId} x1="0" y1="6" x2="0" y2="14" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#F8FAFC" />
            <stop offset="50%" stopColor="#CBD5E1" />
            <stop offset="100%" stopColor="#94A3B8" />
          </linearGradient>
          <linearGradient id={bristleGradId} x1="56" y1="10" x2="78" y2="10" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#4A3526" />
            <stop offset="42%" stopColor="#5C4432" />
            <stop offset="58%" stopColor={color} />
            <stop offset="100%" stopColor={color} />
          </linearGradient>
        </defs>
        {/* Lacquered wooden brush handle */}
        <path
          d="M3.5 8.8 C2.2 9.4 2.2 10.6 3.5 11.2 L38 13.6 C40.5 13.9 42.5 13.4 44 13 V7 C42.5 6.6 40.5 6.1 38 6.4 Z"
          fill={`url(#${woodGradId})`}
          stroke="rgba(52, 26, 8, 0.45)"
          strokeWidth="0.7"
        />
        {/* Paint color band near tail */}
        <rect x="9.5" y="7.8" width="3.5" height="4.4" rx="0.8" fill={color} />
        <path d="M15 8.1 L39 7.6" stroke="rgba(255, 240, 214, 0.42)" strokeWidth="1" strokeLinecap="round" />
        {/* Silver ferrule */}
        <rect
          x="44"
          y="6.7"
          width="13"
          height="6.6"
          rx="1"
          fill={`url(#${ferruleGradId})`}
          stroke="rgba(51, 65, 85, 0.4)"
          strokeWidth="0.6"
        />
        <line x1="47.5" y1="6.9" x2="47.5" y2="13.1" stroke="rgba(71, 85, 105, 0.45)" strokeWidth="0.7" />
        <line x1="53.5" y1="6.9" x2="53.5" y2="13.1" stroke="rgba(71, 85, 105, 0.45)" strokeWidth="0.7" />
        {/* Tapered paint-dipped bristles */}
        <path
          d="M57 6.8 C62.5 5.8 68.5 6.5 77.5 10 C68.5 13.5 62.5 14.2 57 13.2 Z"
          fill={`url(#${bristleGradId})`}
          stroke={isLight ? '#64748B' : 'rgba(30, 20, 12, 0.45)'}
          strokeWidth="0.65"
        />
        <path d="M59 8.7 C64 8.2 69 8.8 73.5 9.6" stroke="rgba(255,255,255,0.28)" strokeWidth="0.8" strokeLinecap="round" />
      </svg>
    );
  }

  return (
    <svg
      viewBox="0 0 24 88"
      fill="none"
      aria-hidden="true"
      className={`w-5 h-[58px] lg:w-6 lg:h-[70px] transition-transform duration-150 ${
        active ? 'studio-pen-shadow-active' : 'studio-pen-shadow'
      }`}
    >
      <defs>
        <linearGradient id={woodGradId} x1="7" y1="0" x2="17" y2="0" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#DFA05B" />
          <stop offset="45%" stopColor="#AE672A" />
          <stop offset="100%" stopColor="#723E14" />
        </linearGradient>
        <linearGradient id={ferruleGradId} x1="8" y1="0" x2="16" y2="0" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#F8FAFC" />
          <stop offset="45%" stopColor="#E2E8F0" />
          <stop offset="100%" stopColor="#94A3B8" />
        </linearGradient>
        <linearGradient id={bristleGradId} x1="12" y1="62" x2="12" y2="85" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#4A3526" />
          <stop offset="38%" stopColor="#5C4432" />
          <stop offset="56%" stopColor={color} />
          <stop offset="100%" stopColor={color} />
        </linearGradient>
      </defs>

      {/* Tapered wooden handle */}
      <path
        d="M10.7 3.8 C11.3 2.2 12.7 2.2 13.3 3.8 L15.5 41.5 C15.8 44.2 15.3 46.4 14.8 48.2 H9.2 C8.7 46.4 8.2 44.2 8.5 41.5 Z"
        fill={`url(#${woodGradId})`}
        stroke="rgba(52, 26, 8, 0.44)"
        strokeWidth="0.85"
      />
      {/* Color-coded handle band */}
      <rect
        x="9.8"
        y="11"
        width="4.4"
        height="3.8"
        rx="0.9"
        fill={color}
        stroke={isLight ? '#94A3B8' : 'rgba(15,23,42,0.28)'}
        strokeWidth="0.6"
      />
      {/* Glossy wood highlight */}
      <path
        d="M10.4 17.5 L9.8 44.5"
        stroke="rgba(255, 240, 214, 0.44)"
        strokeWidth="1.2"
        strokeLinecap="round"
      />

      {/* Crimped silver ferrule */}
      <rect
        x="8.6"
        y="48.2"
        width="6.8"
        height="14.6"
        rx="1.2"
        fill={`url(#${ferruleGradId})`}
        stroke="rgba(51, 65, 85, 0.42)"
        strokeWidth="0.75"
      />
      <line x1="8.8" y1="52.4" x2="15.2" y2="52.4" stroke="rgba(71, 85, 105, 0.45)" strokeWidth="0.85" />
      <line x1="8.8" y1="58.6" x2="15.2" y2="58.6" stroke="rgba(71, 85, 105, 0.45)" strokeWidth="0.85" />
      <line x1="10.2" y1="49.4" x2="10.2" y2="61.6" stroke="rgba(255, 255, 255, 0.65)" strokeWidth="1" />

      {/* Natural tapered artist bristles dipped in paint */}
      <path
        d="M8.8 62.8 H15.2 C16.3 68.5 15.6 74.6 12 85.4 C8.4 74.6 7.7 68.5 8.8 62.8 Z"
        fill={`url(#${bristleGradId})`}
        stroke={isLight ? '#64748B' : 'rgba(30, 20, 12, 0.46)'}
        strokeWidth="0.75"
      />
      <path
        d="M10.5 64.5 C10.2 70 10.6 74.5 11.4 80.5"
        stroke="rgba(255,255,255,0.28)"
        strokeWidth="0.9"
        strokeLinecap="round"
      />
    </svg>
  );
};

interface TablePensOverlayProps {
  leftPens: TablePenSpec[];
  rightPens: TablePenSpec[];
  activeColor?: string;
  activeKind?: 'pen' | 'brush';
  onSelectPen: (pen: TablePenSpec) => void;
  actionHint?: string;
  activeActionHint?: string;
  brushActionHint?: string;
  activeBrushActionHint?: string;
}

export const TablePensOverlay: React.FC<TablePensOverlayProps> = ({
  leftPens,
  rightPens,
  activeColor,
  activeKind,
  onSelectPen,
  actionHint = 'Set pen color',
  activeActionHint = 'Active pen color',
  brushActionHint,
  activeBrushActionHint,
}) => {
  const normalizedActive = activeColor?.toLowerCase() || '';
  const allPens = [...leftPens, ...rightPens];

  const renderPenButton = (
    pen: TablePenSpec,
    side: 'left' | 'right' | 'bottom',
    index: number,
    totalInGroup: number
  ) => {
    const kind = pen.kind || 'pen';
    const colorMatches = normalizedActive === pen.color.toLowerCase();
    const kindMatches = !activeKind || activeKind === kind;
    const isActive = colorMatches && kindMatches;
    const orientation = side === 'bottom' ? 'horizontal' : 'vertical';
    const defaultHint =
      kind === 'brush'
        ? brushActionHint || pen.functionLabel || actionHint
        : pen.functionLabel || actionHint;
    const activeHint =
      kind === 'brush'
        ? activeBrushActionHint || activeActionHint
        : activeActionHint;
    const functionText = isActive ? activeHint : defaultHint;
    const tooltipId = `desk-pen-tooltip-${side}-${pen.id}`;

    const tooltipPositionClass =
      side === 'left'
        ? 'left-full ml-2.5 top-1/2 -translate-y-1/2 origin-left'
        : side === 'right'
        ? 'right-full mr-2.5 top-1/2 -translate-y-1/2 origin-right'
        : index <= 2
        ? 'bottom-full mb-2 left-0 origin-bottom-left'
        : index >= totalInGroup - 3
        ? 'bottom-full mb-2 right-0 origin-bottom-right'
        : 'bottom-full mb-2 left-1/2 -translate-x-1/2 origin-bottom';

    return (
      <div key={pen.id} className="relative group hover:z-30 focus-within:z-30">
        <button
          type="button"
          onClick={() => onSelectPen(pen)}
          aria-pressed={isActive}
          aria-label={`${pen.label} — ${functionText}`}
          aria-describedby={tooltipId}
          className={`relative flex items-center justify-center rounded-xl transition-transform duration-150 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${
            orientation === 'vertical' ? 'p-0.5 lg:p-1' : 'px-1 py-1'
          } ${
            isActive
              ? 'scale-110 -translate-y-1 bg-white/28 ring-2 ring-white/85'
              : 'hover:scale-110 hover:-translate-y-0.5 hover:bg-white/15'
          }`}
        >
          <span
            className={`inline-flex items-center justify-center ${
              orientation === 'vertical'
                ? `${pen.tiltClass} ${pen.nudgeClass || ''}`
                : ''
            }`}
          >
            {kind === 'brush' ? (
              <DeskBrushSvg color={pen.color} orientation={orientation} active={isActive} />
            ) : (
              <DeskPenSvg color={pen.color} orientation={orientation} active={isActive} />
            )}
          </span>
        </button>

        {/* Upright Hover / Focus Tooltip */}
        <div
          id={tooltipId}
          role="tooltip"
          className={`pointer-events-none absolute z-30 w-max max-w-[210px] rounded-lg bg-[#1A1916]/95 text-[#FAF8F3] border border-white/15 px-2.5 py-1.5 shadow-lg opacity-0 scale-95 group-hover:opacity-100 group-hover:scale-100 group-focus-visible:opacity-100 group-focus-visible:scale-100 transition-all duration-150 ease-out ${tooltipPositionClass}`}
        >
          <div className="flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className="w-2.5 h-2.5 rounded-full border border-white/40 shrink-0"
              style={{ backgroundColor: pen.color }}
            />
            <span className="text-[11px] font-semibold leading-tight whitespace-nowrap">
              {pen.label}
            </span>
            {isActive && (
              <span className="text-[10px] font-medium text-[#93C5FD] whitespace-nowrap">
                · Active
              </span>
            )}
          </div>
          <p className="text-[10px] text-[#D6D0C4] leading-snug mt-0.5 whitespace-nowrap">
            {functionText}
          </p>
        </div>
      </div>
    );
  };

  return (
    <>
      {/* Left table margin pens & paint brushes (tablet & desktop) */}
      <div
        className="hidden sm:flex flex-col items-center justify-center gap-1.5 lg:gap-2.5 absolute left-1 sm:left-2 lg:left-2.5 top-2 bottom-2 z-20 hover:z-30 focus-within:z-30 pointer-events-none"
        role="group"
        aria-label="Colored pens and paint brushes on left side of table"
      >
        <div className="flex flex-col items-center gap-1.5 lg:gap-2.5 pointer-events-auto">
          {leftPens.map((pen, idx) => renderPenButton(pen, 'left', idx, leftPens.length))}
        </div>
      </div>

      {/* Right table margin pens & paint brushes (tablet & desktop) */}
      <div
        className="hidden sm:flex flex-col items-center justify-center gap-1.5 lg:gap-2.5 absolute right-1 sm:right-2 lg:right-2.5 top-2 bottom-2 z-20 hover:z-30 focus-within:z-30 pointer-events-none"
        role="group"
        aria-label="Colored pens and paint brushes on right side of table"
      >
        <div className="flex flex-col items-center gap-1.5 lg:gap-2.5 pointer-events-auto">
          {rightPens.map((pen, idx) => renderPenButton(pen, 'right', idx, rightPens.length))}
        </div>
      </div>

      {/* Bottom table ledge pens & paint brushes (mobile) */}
      <div
        className="flex sm:hidden flex-wrap items-center justify-center gap-1 absolute left-2 right-2 bottom-1.5 z-20 hover:z-30 focus-within:z-30 px-1 py-0.5"
        role="group"
        aria-label="Colored pens and paint brushes on table"
      >
        {allPens.map((pen, idx) => renderPenButton(pen, 'bottom', idx, allPens.length))}
      </div>
    </>
  );
};
