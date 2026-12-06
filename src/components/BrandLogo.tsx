interface BrandLogoProps {
  className?: string;
}

export function BrandLogo({ className = 'h-8 w-8' }: BrandLogoProps) {
  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <rect width="64" height="64" rx="14" className="fill-[#0F172A] dark:fill-[#1E293B]" />
      <path
        d="M18 14C18 11.7909 19.7909 10 22 10H36.3431C37.404 10 38.4214 10.4214 39.1716 11.1716L46.8284 18.8284C47.5786 19.5786 48 20.596 48 21.6569V46C48 48.2091 46.2091 50 44 50H22C19.7909 50 18 48.2091 18 46V14Z"
        fill="#FFFFFF"
      />
      <path
        d="M36 10V18C36 19.6569 37.3431 21 39 21H47"
        stroke="#CBD5E1"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <rect x="24" y="23" width="14" height="3" rx="1.5" fill="#0F172A" />
      <rect x="24" y="30" width="16" height="3" rx="1.5" fill="#64748B" />
      <rect x="24" y="37" width="10" height="3" rx="1.5" fill="#94A3B8" />
      <circle
        cx="45"
        cy="45"
        r="12"
        fill="#0F766E"
        className="stroke-[#0F172A] dark:stroke-[#1E293B]"
        strokeWidth="3"
      />
      <path
        d="M40 45L43.5 48.5L50.5 41"
        stroke="#FFFFFF"
        strokeWidth="2.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M51 11L52.4 14.2L55.6 15.6L52.4 17L51 20.2L49.6 17L46.4 15.6L49.6 14.2L51 11Z"
        fill="#14B8A6"
      />
    </svg>
  );
}
