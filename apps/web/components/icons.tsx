/** Значок турника: две стойки и перекладина — как на плашке прототипа. */
export function PullUpBarIcon({ size = 20 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M3 21V5h18v16" />
      <path d="M8 5v3" />
      <path d="M16 5v3" />
    </svg>
  );
}

/** Значок местоположения: прицел. */
export function LocateIcon({ size = 22 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="6.5" />
      <path d="M12 1.5v3" />
      <path d="M12 19.5v3" />
      <path d="M1.5 12h3" />
      <path d="M19.5 12h3" />
    </svg>
  );
}

/** Значок фильтров: ползунки. */
export function SlidersIcon({ size = 22 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M20 5h-9" />
      <path d="M6 5H4" />
      <path d="M20 12h-3" />
      <path d="M11 12H4" />
      <path d="M20 19h-7" />
      <path d="M7 19H4" />
      <circle cx="8" cy="5" r="2" />
      <circle cx="15" cy="12" r="2" />
      <circle cx="10" cy="19" r="2" />
    </svg>
  );
}

/** Значок адреса: булавка на карте. */
export function MapPinIcon({ size = 14 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M20 10c0 5.5-8 12-8 12s-8-6.5-8-12a8 8 0 0 1 16 0Z" />
      <circle cx="12" cy="10" r="3" />
    </svg>
  );
}
