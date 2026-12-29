import { useEffect, useState } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { Eye, EyeOff, Loader2 } from "lucide-react";

import { Brand, ThemeToggle } from "../components/ui/Brand";
import ConnectionNotice from "../components/ui/ConnectionNotice";
import GuestButton from "../components/ui/GuestButton";
import { useAuth } from "../hooks/useAuth";
import { errorMessage } from "../lib/errors";

function Field({ label, hint, testid, ...input }) {
  return (
    <label className="block text-sm font-medium">
      {label}
      <input className="field mt-1.5 font-normal" data-testid={testid} required {...input} />
      {hint && <span className="mt-1.5 block font-normal text-tertiary">{hint}</span>}
    </label>
  );
}

function PasswordField({ hint, ...props }) {
  const [visible, setVisible] = useState(false);
  const label = visible ? "Hide password" : "Show password";
  return (
    <div className="relative">
      <Field label="Password" type={visible ? "text" : "password"} hint={hint} {...props} style={{ paddingRight: "2.75rem" }} />
      <button
        type="button"
        onClick={() => setVisible((v) => !v)}
        aria-label={label}
        title={label}
        className="absolute right-0 top-[1.6rem] flex h-[2.9rem] w-11 items-center justify-center text-tertiary hover:text-primary sm:h-[2.65rem]"
      >
        {visible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
      </button>
    </div>
  );
}

export default function AuthPage({ mode = "login" }) {
  const isLogin = mode === "login";
  const { user, login, signup } = useAuth();
  const navigate = useNavigate();
  const { state } = useLocation();
  const from = state?.from ? `${state.from.pathname}${state.from.search || ""}` : "/chat";
  const [form, setForm] = useState({ name: "", email: "", password: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    setError("");
    document.title = `${isLogin ? "Sign in" : "Create an account"} · Athena`;
  }, [isLogin]);

  // A guest may still come here to get an account of their own.
  if (user && !user.guest && !busy) return <Navigate to={from} replace />;

  const set = (name) => (event) => setForm((f) => ({ ...f, [name]: event.target.value }));
  const submit = async (event) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      if (isLogin) await login({ email: form.email.trim(), password: form.password });
      else await signup({ name: form.name.trim(), email: form.email.trim(), password: form.password });
      navigate(from, { replace: true });
    } catch (problem) {
      setError(errorMessage(problem));
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-[100dvh] flex-col">
      <header className="flex items-center justify-between px-4 py-3 sm:px-8">
        <Brand />
        <ThemeToggle />
      </header>
      <ConnectionNotice className="border-y" />
      <main className="mx-auto w-full max-w-sm flex-1 px-4 py-10 sm:py-16">
        <h1 className="text-3xl font-bold tracking-tight">{isLogin ? "Sign in" : "Create an account"}</h1>
        <p className="mt-2 text-secondary">
          {isLogin ? "Your documents and chats are where you left them." : "Your documents stay private to you."}
        </p>
        <form onSubmit={submit} className="mt-8 space-y-4" data-testid={`${mode}-form`}>
          {!isLogin && (
            <Field label="Name" value={form.name} onChange={set("name")} autoComplete="name" maxLength={80} testid="signup-name" />
          )}
          <Field label="Email" type="email" value={form.email} onChange={set("email")} autoComplete="email" testid={`${mode}-email`} />
          <PasswordField
            value={form.password}
            onChange={set("password")}
            testid={`${mode}-password`}
            hint={isLogin ? undefined : "At least 10 characters"}
            minLength={isLogin ? undefined : 10}
            autoComplete={isLogin ? "current-password" : "new-password"}
          />
          {error && <p role="alert" className="text-sm" style={{ color: "var(--bad)" }} data-testid="auth-error">{error}</p>}
          <button type="submit" disabled={busy} className="btn btn-primary w-full" data-testid={`${mode}-submit-btn`}>
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
            {isLogin ? "Sign in" : "Create account"}
          </button>
        </form>
        <p className="mt-6 text-sm text-secondary">
          {isLogin ? "New here? " : "Already have an account? "}
          <Link to={isLogin ? "/signup" : "/login"} state={state} className="link" data-testid="auth-switch-link">
            {isLogin ? "Create an account" : "Sign in"}
          </Link>
        </p>
        {!user && (
          <div className="mt-8 border-t border-border pt-6">
            <p className="text-sm text-secondary">Just looking? A guest session needs no details and is deleted after 24 hours.</p>
            <GuestButton to={from} className="btn btn-quiet mt-3 w-full" />
          </div>
        )}
      </main>
    </div>
  );
}
