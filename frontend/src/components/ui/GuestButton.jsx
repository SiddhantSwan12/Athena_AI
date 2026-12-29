import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";

import { useAuth } from "../../hooks/useAuth";
import { useConnection } from "../../lib/ConnectionContext";
import { errorMessage } from "../../lib/errors";

/** Opens the app with a temporary account. Hidden when the server has guests switched off. */
export default function GuestButton({ to = "/chat", className, children }) {
  const { guest } = useAuth();
  const { features } = useConnection();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  if (features.guest === false) return null;

  const enter = async () => {
    setBusy(true);
    try {
      await guest();
      navigate(to);
    } catch (error) {
      toast.error(errorMessage(error));
      setBusy(false);
    }
  };
  return (
    <button
      type="button"
      onClick={enter}
      disabled={busy}
      className={`${className} disabled:opacity-60`}
      data-testid="guest-btn"
    >
      {busy ? "opening…" : children}
    </button>
  );
}
