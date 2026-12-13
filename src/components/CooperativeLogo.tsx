export function CooperativeLogo({ className = 'w-9 h-9' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 48 48"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <rect width="48" height="48" rx="10" fill="#0B4F3B" />
      <circle cx="24" cy="24" r="16" stroke="#D1FAE5" strokeWidth="1.5" strokeOpacity="0.45" />
      <path
        d="M24 10V36M14 19H34M16 19L12.5 27C12.5 28.8 14.2 30 16 30C17.8 30 19.5 28.8 19.5 27L16 19ZM32 19L28.5 27C28.5 28.8 30.2 30 32 30C33.8 30 35.5 28.8 35.5 27L32 19Z"
        stroke="#FFFFFF"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M19 36H29"
        stroke="#FCD34D"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      <circle cx="24" cy="12" r="2.2" fill="#FCD34D" />
    </svg>
  );
}
