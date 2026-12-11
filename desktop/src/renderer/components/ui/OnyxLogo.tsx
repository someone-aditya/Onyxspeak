interface OnyxLogoProps {
  size?: number;
  accentColor?: string;
}

export function OnyxLogo({ size = 20, accentColor = "#38BDF8" }: OnyxLogoProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <polygon
        points="12,2 20.66,7 20.66,17 12,22 3.34,17 3.34,7"
        stroke="#E2E8F0"
        strokeOpacity="0.9"
        strokeWidth="1.5"
        fill="#0F1014"
      />
      <polygon
        points="12,6.2 17.02,9.1 17.02,14.9 12,17.8 6.98,14.9 6.98,9.1"
        stroke={accentColor}
        strokeWidth="1.4"
        fill="none"
      />
      <circle cx="12" cy="12" r="2" fill={accentColor} />
    </svg>
  );
}
