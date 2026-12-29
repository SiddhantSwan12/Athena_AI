/** The ten domains a question can be routed to. Order and ids match the API. */
export const DOMAINS = {
  finance: { label: "Finance", color: "#6B5BFF", description: "Investing, tax, budgeting" },
  health: { label: "Health", color: "#1FAE73", description: "Medicine, fitness, nutrition" },
  education: { label: "Education", color: "#D08A2B", description: "Science, maths, concepts" },
  technology: { label: "Technology", color: "#0AA5C9", description: "Software, hardware, AI" },
  geopolitics: { label: "Geopolitics", color: "#E5484D", description: "Diplomacy, elections, conflict" },
  law: { label: "Law", color: "#A37B52", description: "Legislation, contracts, courts" },
  environment: { label: "Environment", color: "#3E9B4F", description: "Climate, energy, nature" },
  business: { label: "Business", color: "#3B82F6", description: "Strategy, startups, marketing" },
  sports: { label: "Sports", color: "#F0702E", description: "Games, athletes, results" },
  entertainment: { label: "Entertainment", color: "#E0439A", description: "Film, music, culture" },
};

export const domainLabel = (id) => DOMAINS[id]?.label || "General";
