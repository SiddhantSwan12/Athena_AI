import { AlertTriangle, BadgeCheck, CircleHelp, FileSearch, Sparkles, XCircle } from "lucide-react";

/** Outcome names from the API. The colours are defined per theme in index.css. */
export const OUTCOMES = {
  claims_supported: { label: "Claims supported", color: "var(--good)", icon: BadgeCheck },
  claims_contradicted: { label: "Claims contradicted", color: "var(--bad)", icon: XCircle },
  mixed_or_misleading: { label: "Mixed or misleading", color: "var(--warn)", icon: AlertTriangle },
  likely_authentic: { label: "Likely authentic", color: "var(--good)", icon: BadgeCheck },
  likely_ai_generated: { label: "Likely AI-generated", color: "var(--made)", icon: Sparkles },
  possibly_manipulated: { label: "Possibly manipulated", color: "var(--warn)", icon: AlertTriangle },
  insufficient_evidence: { label: "Insufficient evidence", color: "var(--unsure)", icon: CircleHelp },
  informational: { label: "Investigation summary", color: "var(--info)", icon: FileSearch },
};

export const VERDICTS = {
  supported: { label: "Supported", color: "var(--good)", icon: BadgeCheck },
  contradicted: { label: "Contradicted", color: "var(--bad)", icon: XCircle },
  misleading: { label: "Misleading", color: "var(--warn)", icon: AlertTriangle },
  unverified: { label: "Unverified", color: "var(--unsure)", icon: CircleHelp },
};

export const outcomeOf = (label) => OUTCOMES[label] || OUTCOMES.informational;
export const verdictOf = (label) => VERDICTS[label] || VERDICTS.unverified;
export const tint = (color, percent) => `color-mix(in srgb, ${color} ${percent}%, transparent)`;
export const percentOf = (value) => Math.round(Math.max(0, Math.min(1, value || 0)) * 100);
