export interface BrandLogoProps {
  className?: string;
  size?: number;
}

export function BrandLogo({ className, size }: BrandLogoProps) {
  return (
    <svg
      className={className ? `logo-svg ${className}` : 'logo-svg'}
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      aria-hidden="true"
    >
      <path
        className="logo-bracket-left"
        d="M15 15L6.5 24L15 33"
        stroke="currentColor"
        strokeWidth="3.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        className="logo-bracket-right"
        d="M33 15L41.5 24L33 33"
        stroke="currentColor"
        strokeWidth="3.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        className="logo-slash"
        d="M27.5 11.5L20.5 36.5"
        stroke="currentColor"
        strokeWidth="3.6"
        strokeLinecap="round"
      />
    </svg>
  );
}
