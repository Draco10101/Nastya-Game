import type { UpgradeId } from '../game/types';

export function TitleLockup() {
  return (
    <svg
      viewBox="0 0 420 118"
      className="w-full max-w-[390px] h-auto"
      role="img"
      aria-label="Frostbell Plow"
    >
      {/* Alpine enamel crest emblem */}
      <g transform="translate(4, 10)">
        <path
          d="M46 2 L84 18 L84 54 C84 74 66 88 46 95 C26 88 8 74 8 54 L8 18 Z"
          fill="#182732"
          stroke="#f7f3ea"
          strokeWidth="3.5"
          strokeLinejoin="round"
        />
        <path
          d="M46 9 L77 22 L77 52 C77 69 62 81 46 87 C30 81 15 69 15 52 L15 22 Z"
          fill="#264054"
        />
        {/* Distant snow-capped alpine peaks */}
        <path d="M18 60 L37 30 L52 52 L60 40 L74 60 Z" fill="#607e96" />
        <path d="M37 30 L44 40 L39 38 L35 42 L31 39 Z" fill="#f7f3ea" />
        <path d="M60 40 L65 48 L60 46 L56 48 Z" fill="#f7f3ea" />
        {/* Stylized bell tower silhouette */}
        <rect x="41" y="34" width="10" height="24" fill="#f7f3ea" stroke="#182732" strokeWidth="1.5" />
        <path d="M39 35 L46 20 L53 35 Z" fill="#d94126" stroke="#182732" strokeWidth="1.5" />
        <circle cx="46" cy="43" r="2.6" fill="#f0a500" />
        {/* Curved marigold snowplow blade sweeping across bottom */}
        <path
          d="M21 63 C32 58 60 58 71 63 L67 74 C56 70 36 70 25 74 Z"
          fill="#f0a500"
          stroke="#182732"
          strokeWidth="2.5"
          strokeLinejoin="round"
        />
        <path d="M26 72 C36 69 56 69 66 72" stroke="#fff3cf" strokeWidth="2" strokeLinecap="round" fill="none" />
      </g>

      {/* Solid enamel display typography (no CSS gradient fill) */}
      <text
        x="108"
        y="56"
        fontFamily="Bricolage Grotesque, system-ui, sans-serif"
        fontWeight="800"
        fontSize="47"
        letterSpacing="-1"
        fill="#f7f3ea"
        stroke="#13202a"
        strokeWidth="7"
        strokeLinejoin="round"
        paintOrder="stroke fill"
      >
        FROSTBELL
      </text>
      <text
        x="110"
        y="102"
        fontFamily="Bricolage Grotesque, system-ui, sans-serif"
        fontWeight="800"
        fontSize="42"
        letterSpacing="2.5"
        fill="#f0a500"
        stroke="#13202a"
        strokeWidth="7"
        strokeLinejoin="round"
        paintOrder="stroke fill"
      >
        PLOW
      </text>
      <rect x="242" y="84" width="112" height="5" rx="2.5" fill="#d94126" stroke="#13202a" strokeWidth="2" />
    </svg>
  );
}

export function CoinIcon({ className = 'w-5 h-5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <circle cx="12" cy="12" r="9.5" fill="#f0a500" stroke="#142029" strokeWidth="2" />
      <circle cx="12" cy="12" r="6.5" fill="#ffbe33" stroke="#9b6600" strokeWidth="1.2" />
      <path d="M9.2 8.2 A4.8 4.8 0 0 1 14.5 7.4" stroke="#fff4d1" strokeWidth="1.6" strokeLinecap="round" fill="none" />
      <path d="M12 8.2 V15.8 M10 10.2 H13.8 M10.2 13.8 H14" stroke="#6b4300" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

export function SnowflakeIcon({ className = 'w-5 h-5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <g stroke="#142029" strokeWidth="4.2" strokeLinecap="round">
        <line x1="12" y1="3" x2="12" y2="21" />
        <line x1="4.2" y1="7.5" x2="19.8" y2="16.5" />
        <line x1="19.8" y1="7.5" x2="4.2" y2="16.5" />
      </g>
      <g stroke="#e9f4ff" strokeWidth="2" strokeLinecap="round">
        <line x1="12" y1="3" x2="12" y2="21" />
        <line x1="4.2" y1="7.5" x2="19.8" y2="16.5" />
        <line x1="19.8" y1="7.5" x2="4.2" y2="16.5" />
      </g>
      <circle cx="12" cy="12" r="2.2" fill="#9bc7ef" stroke="#142029" strokeWidth="1.4" />
    </svg>
  );
}

export function GoldenStarIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <path
        d="M12 2.5 L14.9 8.7 L21.5 9.5 L16.6 14 L17.9 20.6 L12 17.3 L6.1 20.6 L7.4 14 L2.5 9.5 L9.1 8.7 Z"
        fill="#ffcf40"
        stroke="#142029"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <path d="M12 5.4 L13.4 8.6" stroke="#fff7d6" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  );
}

export function ClockIcon({ className = 'w-5 h-5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <circle cx="12" cy="12" r="9" fill="#f7f3ea" stroke="#142029" strokeWidth="2" />
      <path d="M12 7 V12 L15.5 14" stroke="#142029" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
      <circle cx="12" cy="12" r="1.4" fill="#d94126" />
    </svg>
  );
}

export function ShopIcon({ className = 'w-5 h-5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <path
        d="M3 10.5 L12 4 L21 10.5 V20 H3 Z"
        fill="#f0a500"
        stroke="#142029"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <rect x="7" y="12.5" width="10" height="7.5" fill="#182732" />
      <line x1="8.5" y1="15" x2="15.5" y2="15" stroke="#ffbe33" strokeWidth="1.5" />
      <line x1="8.5" y1="17.5" x2="15.5" y2="17.5" stroke="#ffbe33" strokeWidth="1.5" />
    </svg>
  );
}

export function SoundOnIcon({ className = 'w-5 h-5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true" fill="none">
      <path
        d="M4 9.5 H8 L13.5 5 V19 L8 14.5 H4 Z"
        fill="#f7f3ea"
        stroke="#142029"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <path d="M16.8 8.8 C18.2 10.2 18.2 13.8 16.8 15.2" stroke="#f7f3ea" strokeWidth="2.2" strokeLinecap="round" />
      <path d="M19.5 6.4 C22 9.2 22 14.8 19.5 17.6" stroke="#c7d9e8" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

export function SoundOffIcon({ className = 'w-5 h-5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true" fill="none">
      <path
        d="M4 9.5 H8 L13.5 5 V19 L8 14.5 H4 Z"
        fill="#9cb1c2"
        stroke="#142029"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <path d="M16.5 9 L21.5 15 M21.5 9 L16.5 15" stroke="#ff7a59" strokeWidth="2.3" strokeLinecap="round" />
    </svg>
  );
}

export function PauseIcon({ className = 'w-5 h-5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <rect x="6" y="4.5" width="4.5" height="15" rx="1.2" fill="#f7f3ea" stroke="#142029" strokeWidth="1.8" />
      <rect x="13.5" y="4.5" width="4.5" height="15" rx="1.2" fill="#f7f3ea" stroke="#142029" strokeWidth="1.8" />
    </svg>
  );
}

export function UpgradeIcon({ id, className = 'w-6 h-6' }: { id: UpgradeId; className?: string }) {
  if (id === 'blade') {
    return (
      <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
        <path
          d="M3 8 C8 6 16 6 21 8 L19 17 C14.5 15.2 9.5 15.2 5 17 Z"
          fill="#f0a500"
          stroke="#142029"
          strokeWidth="2"
          strokeLinejoin="round"
        />
        <path d="M6 15.5 C10 14.2 14 14.2 18 15.5" stroke="#fff3cf" strokeWidth="1.6" strokeLinecap="round" fill="none" />
        <rect x="10.2" y="15.5" width="3.6" height="4" fill="#6b7a87" stroke="#142029" strokeWidth="1.5" />
      </svg>
    );
  }
  if (id === 'engine') {
    return (
      <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
        <rect x="5" y="8" width="14" height="10" rx="2" fill="#d94126" stroke="#142029" strokeWidth="2" />
        <rect x="7.5" y="4.5" width="3" height="4" fill="#dbe4ec" stroke="#142029" strokeWidth="1.5" />
        <rect x="13.5" y="4.5" width="3" height="4" fill="#dbe4ec" stroke="#142029" strokeWidth="1.5" />
        <path d="M8.5 13 H15.5" stroke="#fff3cf" strokeWidth="2" strokeLinecap="round" />
      </svg>
    );
  }
  if (id === 'tires') {
    return (
      <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
        <circle cx="12" cy="12" r="8.5" fill="#252d34" stroke="#142029" strokeWidth="2" />
        <circle cx="12" cy="12" r="4" fill="#dbe4ec" stroke="#142029" strokeWidth="1.6" />
        <g stroke="#f0a500" strokeWidth="1.8" strokeLinecap="round">
          <line x1="12" y1="3.5" x2="12" y2="6" />
          <line x1="12" y1="18" x2="12" y2="20.5" />
          <line x1="3.5" y1="12" x2="6" y2="12" />
          <line x1="18" y1="12" x2="20.5" y2="12" />
        </g>
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <path
        d="M13 2.5 L6.5 12.5 H11.8 L10.5 21.5 L17.5 11 H12.2 Z"
        fill="#ffbe33"
        stroke="#142029"
        strokeWidth="2"
        strokeLinejoin="round"
      />
    </svg>
  );
}
