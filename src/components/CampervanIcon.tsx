interface CampervanIconProps {
  className?: string;
}

/**
 * Icône SVG de camping-car (capucine + cabine avant + cellule habitable, sans attelage).
 */
export function CampervanIcon({ className = 'h-6 w-6' }: CampervanIconProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 32 32"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      {/* Cellule habitable + capucine au-dessus de la cabine + nez moteur */}
      <path
        d="M3 22V10.5C3 8.8 4.3 7.5 6 7.5H20.5C22.4 7.5 23.8 8.6 24.4 10.2L26.2 14.5H27.8C28.9 14.5 29.8 15.4 29.8 16.5V20.5C29.8 21.3 29.1 22 28.3 22H26.2A3.4 3.4 0 0 0 19.6 22H12.4A3.4 3.4 0 0 0 5.8 22H3Z"
        fill="currentColor"
      />
      {/* Fenêtre arrière cellule */}
      <rect x="5.5" y="10.5" width="5.2" height="4.6" rx="1" fill="#235347" />
      {/* Fenêtre centrale cellule */}
      <rect x="12.2" y="10.5" width="5.2" height="4.6" rx="1" fill="#235347" />
      {/* Pare-brise cabine avant */}
      <path d="M19.2 10.5H22.2L24.1 15.1H19.2V10.5Z" fill="#235347" />
      {/* Bande décorative terracotta */}
      <rect x="3" y="16.8" width="26.5" height="2" rx="0.8" fill="#C85A32" />
      {/* Roues */}
      <circle cx="9.1" cy="22.3" r="2.7" fill="#1A2024" stroke="currentColor" strokeWidth="1" />
      <circle cx="22.9" cy="22.3" r="2.7" fill="#1A2024" stroke="currentColor" strokeWidth="1" />
    </svg>
  );
}
