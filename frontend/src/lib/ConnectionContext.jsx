import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { CONNECTION_TROUBLE, healthApi } from "./api";

/*
 * One place that knows whether the API can be used, and why not:
 *   checking     first check, still quick
 *   waking       first check is slow: the host starts the API on demand
 *   ready        everything the app needs answers
 *   degraded     the API answers, but its database or its setup does not
 *   unreachable  nothing answers
 *   offline      this device has no network
 */
const WAKING_AFTER_MS = 2500;
const BROKEN = ["degraded", "unreachable", "offline"];
const RETRY_MS = [4000, 8000, 15000, 30000, 60000];

const ConnectionContext = createContext({ status: "ready", usable: true, features: {}, retry: () => {} });

export function ConnectionProvider({ children }) {
  const [state, setState] = useState({ status: "checking", problem: null, features: {} });
  const [checking, setChecking] = useState(false);
  const failures = useRef(0);
  const timer = useRef(null);
  const running = useRef(null);

  const check = useCallback(() => {
    if (running.current) return running.current;
    window.clearTimeout(timer.current);
    setChecking(true);
    const slow = window.setTimeout(
      () => setState((s) => (s.status === "checking" ? { ...s, status: "waking" } : s)),
      WAKING_AFTER_MS
    );
    running.current = healthApi
      .check()
      .then((health) => {
        if (health?.service !== "athena.ai") throw new Error("Not Athena's API");
        return {
          status: health.status === "ok" ? "ready" : "degraded",
          problem: health.problem || null,
          features: health.features || {},
        };
      })
      .catch(() => ({
        status: navigator.onLine === false ? "offline" : "unreachable",
        problem: null,
        features: {},
      }))
      .then((next) => {
        window.clearTimeout(slow);
        running.current = null;
        setChecking(false);
        setState(next);
        if (next.status === "ready") {
          failures.current = 0;
        } else {
          const wait = RETRY_MS[Math.min(failures.current, RETRY_MS.length - 1)];
          failures.current += 1;
          timer.current = window.setTimeout(check, wait);
        }
        return next.status;
      });
    return running.current;
  }, []);

  useEffect(() => {
    check();
    const now = () => {
      failures.current = 0;
      check();
    };
    const offline = () => setState((s) => ({ ...s, status: "offline" }));
    window.addEventListener("online", now);
    window.addEventListener("offline", offline);
    window.addEventListener(CONNECTION_TROUBLE, check);
    return () => {
      window.clearTimeout(timer.current);
      window.removeEventListener("online", now);
      window.removeEventListener("offline", offline);
      window.removeEventListener(CONNECTION_TROUBLE, check);
    };
  }, [check]);

  const value = useMemo(() => ({ ...state, usable: !BROKEN.includes(state.status), checking, retry: check }), [state, checking, check]);
  return <ConnectionContext.Provider value={value}>{children}</ConnectionContext.Provider>;
}

export const useConnection = () => useContext(ConnectionContext);
