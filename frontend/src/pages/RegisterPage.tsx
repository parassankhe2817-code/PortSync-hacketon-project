import { useState, type FormEvent } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { Anchor, ArrowLeft, ArrowRight, Lock, Mail, User } from "lucide-react";
import { Button, Field, Input, Notice } from "@/components/ui";
import { useAuth } from "@/hooks/useAuth";

export default function RegisterPage() {
  const { register, isAuthenticated, error } = useAuth();
  const navigate = useNavigate();

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);

  if (isAuthenticated) return <Navigate to="/" replace />;

  const validate = (): boolean => {
    const errors: Record<string, string> = {};
    if (fullName.trim().length < 2) {
      errors.full_name = "Full name must be at least 2 characters.";
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      errors.email = "Enter a valid email address.";
    }
    if (password.length < 6) {
      errors.password = "Password must be at least 6 characters.";
    }
    if (password !== confirm) {
      errors.confirm_password = "Passwords do not match.";
    }
    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!validate()) return;
    setSubmitting(true);
    try {
      await register({
        full_name: fullName.trim(),
        email: email.trim(),
        password,
      });
      navigate("/", { replace: true });
    } catch {
      // Store surfaces the backend message.
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-navy-950 px-4 py-10">
      <div
        className="pointer-events-none absolute inset-0 opacity-[0.05]"
        style={{
          backgroundImage:
            "linear-gradient(#67e8f9 1px, transparent 1px), linear-gradient(90deg, #67e8f9 1px, transparent 1px)",
          backgroundSize: "56px 56px",
        }}
        aria-hidden
      />
      <div className="relative w-full max-w-md">
        <div className="mb-6 flex items-center gap-2.5 text-white">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent-600">
            <Anchor className="h-5 w-5" />
          </span>
          <div>
            <p className="text-base font-bold">PortSync</p>
            <p className="text-[10px] uppercase tracking-[0.18em] text-slate-400">
              Digital Twin of a Port
            </p>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-panel sm:p-8">
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-accent-700">
            New account
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">
            Register as an operator
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Public registration always creates an OPERATOR account. An administrator
            can upgrade your role later.
          </p>

          {error ? (
            <Notice tone="danger" title="Registration failed" className="mt-4">
              {error}
            </Notice>
          ) : null}

          <form className="mt-5 space-y-4" onSubmit={onSubmit} noValidate>
            <Field label="Full name" htmlFor="full_name" error={fieldErrors.full_name} required>
              <div className="relative">
                <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <Input
                  id="full_name"
                  className="pl-9"
                  autoComplete="name"
                  value={fullName}
                  invalid={Boolean(fieldErrors.full_name)}
                  onChange={(event) => setFullName(event.target.value)}
                />
              </div>
            </Field>

            <Field label="Email" htmlFor="email" error={fieldErrors.email} required>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <Input
                  id="email"
                  type="email"
                  className="pl-9"
                  autoComplete="email"
                  value={email}
                  invalid={Boolean(fieldErrors.email)}
                  onChange={(event) => setEmail(event.target.value)}
                />
              </div>
            </Field>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Password" htmlFor="password" error={fieldErrors.password} required>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <Input
                    id="password"
                    type="password"
                    className="pl-9"
                    autoComplete="new-password"
                    value={password}
                    invalid={Boolean(fieldErrors.password)}
                    onChange={(event) => setPassword(event.target.value)}
                  />
                </div>
              </Field>

              <Field
                label="Confirm"
                htmlFor="confirm_password"
                error={fieldErrors.confirm_password}
                required
              >
                <Input
                  id="confirm_password"
                  type="password"
                  autoComplete="new-password"
                  value={confirm}
                  invalid={Boolean(fieldErrors.confirm_password)}
                  onChange={(event) => setConfirm(event.target.value)}
                />
              </Field>
            </div>

            <Button
              type="submit"
              className="w-full"
              loading={submitting}
              icon={<ArrowRight className="h-4 w-4" />}
            >
              Create account
            </Button>
          </form>

          <Link
            to="/login"
            className="mt-5 flex items-center justify-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-accent-700"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back to sign in
          </Link>
        </div>
      </div>
    </div>
  );
}
