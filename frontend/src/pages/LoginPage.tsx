import { useEffect, useState, type FormEvent } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { Anchor, ArrowRight, Eye, EyeOff, Lock, Mail, Ship } from "lucide-react";
import { Button, Field, Input, Notice } from "@/components/ui";
import { useAuth } from "@/hooks/useAuth";

interface LocationState {
  from?: string;
}

export default function LoginPage() {
  const { login, isAuthenticated, error, clearError } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const state = location.state as LocationState | null;
  const search = new URLSearchParams(location.search);
  const expired = search.get("expired") === "1";

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    clearError();
  }, [clearError]);

  if (isAuthenticated) {
    return <Navigate to={state?.from ?? "/"} replace />;
  }

  const validate = (): boolean => {
    const errors: Record<string, string> = {};
    if (!email.trim()) errors.email = "Email is required.";
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      errors.email = "Enter a valid email address.";
    }
    if (!password) errors.password = "Password is required.";
    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!validate()) return;
    setSubmitting(true);
    try {
      await login({ email: email.trim(), password });
      navigate(state?.from ?? "/", { replace: true });
    } catch {
      // The store exposes the human-readable message below the form.
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="grid min-h-screen lg:grid-cols-[1.1fr_1fr]">
      <div className="relative hidden flex-col justify-between overflow-hidden bg-navy-950 p-12 text-white lg:flex">
        <div
          className="pointer-events-none absolute inset-0 opacity-[0.07]"
          style={{
            backgroundImage:
              "linear-gradient(#67e8f9 1px, transparent 1px), linear-gradient(90deg, #67e8f9 1px, transparent 1px)",
            backgroundSize: "48px 48px",
          }}
          aria-hidden
        />
        <div className="relative">
          <span className="inline-flex items-center gap-2.5">
            <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-accent-600 shadow-lg shadow-accent-900/40">
              <Anchor className="h-6 w-6" />
            </span>
            <span>
              <span className="block text-lg font-bold tracking-wide">PortSync</span>
              <span className="block text-[10px] uppercase tracking-[0.22em] text-slate-400">
                Digital Twin of a Port
              </span>
            </span>
          </span>

          <h1 className="mt-16 max-w-lg text-4xl font-semibold leading-tight tracking-tight">
            One port, one live picture — from{" "}
            <span className="text-accent-400">ship arrival</span> to{" "}
            <span className="text-accent-400">road dispatch</span>.
          </h1>
          <p className="mt-5 max-w-md text-sm leading-relaxed text-slate-400">
            Berth allocation, crane and vehicle assignment, warehouse capacity and
            dispatch — updated live over a native WebSocket as the port operates.
          </p>

          <div className="mt-10 grid max-w-lg gap-3 sm:grid-cols-2">
            {[
              ["Live dashboard", "KPI and chart data straight from the backend"],
              ["Digital twin", "Illustrative map that updates as operations happen"],
              ["Recommendation engine", "Ranked resources with explicit approve-to-apply"],
              ["What-if simulation", "Crane, vehicle and dock failure scenarios"],
            ].map(([title, text]) => (
              <div
                key={title}
                className="rounded-xl border border-white/10 bg-white/5 p-3.5 backdrop-blur"
              >
                <p className="flex items-center gap-1.5 text-xs font-semibold text-white">
                  <Ship className="h-3.5 w-3.5 text-accent-400" />
                  {title}
                </p>
                <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
                  {text}
                </p>
              </div>
            ))}
          </div>
        </div>

        <p className="relative text-[11px] text-slate-500">
          PortSync · FastAPI backend · PostgreSQL · React + TypeScript frontend
        </p>
      </div>

      <div className="flex items-center justify-center bg-slate-100 px-4 py-10 sm:px-8">
        <div className="w-full max-w-md">
          <div className="mb-6 flex items-center gap-2.5 lg:hidden">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-navy-900 text-accent-400">
              <Anchor className="h-5 w-5" />
            </span>
            <div>
              <p className="text-base font-bold text-navy-900">PortSync</p>
              <p className="text-[10px] uppercase tracking-[0.18em] text-slate-500">
                Digital Twin of a Port
              </p>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-panel sm:p-8">
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-accent-700">
              Secure sign in
            </p>
            <h2 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">
              Welcome back
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Sign in with your PortSync account to open the control room.
            </p>

            {expired ? (
              <Notice tone="warning" title="Session expired" className="mt-4">
                Your session ended. Sign in again to continue.
              </Notice>
            ) : null}

            {error ? (
              <Notice tone="danger" title="Sign in failed" className="mt-4">
                {error}
              </Notice>
            ) : null}

            <form className="mt-6 space-y-4" onSubmit={onSubmit} noValidate>
              <Field label="Email" htmlFor="email" error={fieldErrors.email} required>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <Input
                    id="email"
                    type="email"
                    autoComplete="email"
                    placeholder="you@portsync.local"
                    className="pl-9"
                    value={email}
                    invalid={Boolean(fieldErrors.email)}
                    onChange={(event) => {
                      setEmail(event.target.value);
                      setFieldErrors((prev) => ({ ...prev, email: "" }));
                    }}
                  />
                </div>
              </Field>

              <Field
                label="Password"
                htmlFor="password"
                error={fieldErrors.password}
                required
              >
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <Input
                    id="password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    placeholder="••••••••"
                    className="pl-9 pr-10"
                    value={password}
                    invalid={Boolean(fieldErrors.password)}
                    onChange={(event) => {
                      setPassword(event.target.value);
                      setFieldErrors((prev) => ({ ...prev, password: "" }));
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((value) => !value)}
                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-600"
                    aria-label={showPassword ? "Hide password" : "Show password"}
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </Field>

              <Button
                type="submit"
                className="w-full"
                loading={submitting}
                icon={<ArrowRight className="h-4 w-4" />}
              >
                Sign in
              </Button>
            </form>

            <p className="mt-5 text-center text-xs text-slate-500">
              Need an account?{" "}
              <Link
                to="/register"
                className="font-semibold text-accent-700 hover:underline"
              >
                Register as an operator
              </Link>
            </p>
          </div>

          <div className="mt-4 rounded-xl border border-slate-200 bg-white/70 px-4 py-3 text-[11px] leading-relaxed text-slate-500">
            <p className="font-semibold text-slate-600">Seeded development accounts</p>
            <p className="mt-0.5">
              admin@portsync.local / Admin@12345 · manager@portsync.local /
              Manager@12345
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
