import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

const ThemeCtx = createContext({ theme: "light", brand: "#0e5a71", toggle: () => {} });
const KEY = "athena_theme";
const TRANSITION_MS = 340;
// For code that needs a real colour value, such as exported diagrams.
const BRAND = { light: "#0e5a71", dark: "#74c8de" };

const systemQuery = () => window.matchMedia?.("(prefers-color-scheme: dark)");

function stored() {
  try {
    const value = localStorage.getItem(KEY);
    return value === "light" || value === "dark" ? value : null;
  } catch {
    return null;
  }
}

export function ThemeProvider({ children }) {
  const [choice, setChoice] = useState(stored);
  const [system, setSystem] = useState(() => (systemQuery()?.matches ? "dark" : "light"));
  const theme = choice || system;

  // Follow the device until the reader picks a theme.
  useEffect(() => {
    const query = systemQuery();
    const onChange = (event) => setSystem(event.matches ? "dark" : "light");
    query?.addEventListener?.("change", onChange);
    return () => query?.removeEventListener?.("change", onChange);
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
  }, [theme]);

  const toggle = useCallback(() => {
    const root = document.documentElement;
    const next = theme === "dark" ? "light" : "dark";
    root.classList.add("theme-transitioning");
    window.setTimeout(() => root.classList.remove("theme-transitioning"), TRANSITION_MS);
    setChoice(next);
    try {
      localStorage.setItem(KEY, next);
    } catch {
      // Private browsing: the choice lasts until the page is closed.
    }
  }, [theme]);

  const value = useMemo(() => ({ theme, brand: BRAND[theme], toggle }), [theme, toggle]);
  return <ThemeCtx.Provider value={value}>{children}</ThemeCtx.Provider>;
}

export const useTheme = () => useContext(ThemeCtx);
