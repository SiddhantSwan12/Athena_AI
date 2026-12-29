import { createContext, useContext, useMemo, useState } from "react";

// The domain the reader picked for their questions; null lets Athena route each one.
const VerticalContext = createContext({ vertical: null, setVertical: () => {} });

export function VerticalProvider({ children }) {
  const [vertical, setVertical] = useState(null);
  const value = useMemo(() => ({ vertical, setVertical }), [vertical]);
  return <VerticalContext.Provider value={value}>{children}</VerticalContext.Provider>;
}

export const useVertical = () => useContext(VerticalContext);
