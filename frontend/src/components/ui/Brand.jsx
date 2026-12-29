import { Link } from "react-router-dom";
import { Moon, Sun } from "lucide-react";
import { useTheme } from "../../lib/ThemeContext";
import { DOMAINS, domainLabel } from "../../lib/domains";

export function OwlMark({ size = 28 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" className="shrink-0">
      <rect width="32" height="32" rx="7" fill="#0e5a71" />
      <g fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round">
        <circle cx="10.8" cy="16" r="5" />
        <circle cx="21.2" cy="16" r="5" />
        <path d="M6 9.6l2.6 1.8M26 9.6l-2.6 1.8" />
      </g>
      <circle cx="10.8" cy="16" r="1.7" fill="#ffe27a" />
      <circle cx="21.2" cy="16" r="1.7" fill="#ffe27a" />
    </svg>
  );
}

export function Brand({ to = "/" }) {
  return (
    <Link to={to} className="inline-flex items-center gap-2.5" data-testid="brand-link">
      <OwlMark />
      <span className="text-lg font-bold tracking-tight text-primary">Athena</span>
    </Link>
  );
}

export function ThemeToggle() {
  const { theme, toggle } = useTheme();
  const label = theme === "dark" ? "Use light theme" : "Use dark theme";
  return (
    <button type="button" onClick={toggle} aria-label={label} title={label} className="icon-btn" data-testid="theme-toggle">
      {theme === "dark" ? <Sun className="h-[18px] w-[18px]" /> : <Moon className="h-[18px] w-[18px]" />}
    </button>
  );
}

export function DomainTag({ id, className = "" }) {
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap ${className}`}>
      <span aria-hidden className="h-2 w-2 rounded-full" style={{ background: DOMAINS[id]?.color || "currentColor" }} />
      {domainLabel(id)}
    </span>
  );
}
