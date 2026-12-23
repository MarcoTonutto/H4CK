export function DataIcon() {
  return (
    <svg viewBox="0 0 32 32" width="28" height="28" aria-hidden="true">
      <rect x="4" y="6" width="24" height="20" rx="2" fill="#13202c" stroke="#6fd9a0" />
      <path d="M8 12h16M8 16h12M8 20h14" stroke="#6fd9a0" strokeWidth="1.6" />
    </svg>
  );
}

export function VirusIcon() {
  return (
    <svg viewBox="0 0 32 32" width="28" height="28" aria-hidden="true">
      <circle cx="16" cy="16" r="7" fill="#3a1020" stroke="#e04555" />
      <path
        d="M16 4v5M16 23v5M4 16h5M23 16h5M7 7l3.5 3.5M21.5 21.5 25 25M25 7l-3.5 3.5M7 25l3.5-3.5"
        stroke="#e04555"
        strokeWidth="1.8"
      />
    </svg>
  );
}

export function CamouflagedVirusIcon() {
  return (
    <svg viewBox="0 0 32 32" width="28" height="28" aria-hidden="true">
      <rect x="7" y="5" width="18" height="22" rx="2" fill="#1a2230" stroke="#d7b15a" />
      <circle cx="16" cy="16" r="5" fill="#3a1020" stroke="#e04555" />
      <path d="M16 9v2M16 21v2M11 16h2M19 16h2" stroke="#e04555" strokeWidth="1.4" />
    </svg>
  );
}
