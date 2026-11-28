import { useEffect, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { Lock, LogOut, ShieldCheck, UserCircle } from "lucide-react";
import { getProfile, updateProfile } from "@/api/auth";
import {
  Button,
  Card,
  CardHeader,
  DetailGrid,
  Field,
  Input,
  Notice,
  PageHeader,
} from "@/components/ui";
import { useAuth } from "@/hooks/useAuth";
import { useToast } from "@/hooks/useToast";
import { errorMessage, getFieldErrors } from "@/utils/errors";
import { humanize } from "@/utils/format";
import type { AppUser } from "@/types";

export default function ProfilePage() {
  const { user, role, logout } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  const [profile, setProfile] = useState<AppUser | null>(user);
  const [loading, setLoading] = useState(false);
  const [fullName, setFullName] = useState(user?.full_name ?? "");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    getProfile()
      .then((data) => {
        if (!active) return;
        setProfile(data);
        setFullName(data.full_name);
      })
      .catch(() => undefined)
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const next: Record<string, string> = {};
    if (fullName.trim().length < 2) {
      next.full_name = "Full name must be at least 2 characters.";
    }
    if (newPassword) {
      if (newPassword.length < 6) {
        next.new_password = "New password must be at least 6 characters.";
      }
      if (newPassword !== confirmPassword) {
        next.confirm_password = "Passwords do not match.";
      }
      if (!currentPassword) {
        next.current_password = "Current password is required to change it.";
      }
    }
    setErrors(next);
    if (Object.keys(next).length > 0) return;

    setSaving(true);
    setFormError(null);
    try {
      const updated = await updateProfile({
        full_name: fullName.trim(),
        current_password: currentPassword || undefined,
        new_password: newPassword || undefined,
      });
      setProfile(updated);
      toast.success("Profile updated", "Your details were saved.");
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
    } catch (err) {
      const mapped = getFieldErrors(err);
      if (Object.keys(mapped).length > 0) setErrors(mapped);
      setFormError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const handleLogout = () => {
    logout();
    navigate("/login", { replace: true });
  };

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="Account"
        title="Profile"
        description="Your account details come from GET /api/auth/profile. Password changes require the current password."
      />

      <div className="grid gap-4 lg:grid-cols-[1fr_1.4fr]">
        <Card>
          <CardHeader title="Account details" subtitle="Read-only fields returned by the backend" />
          <div className="p-5">
            {loading ? (
              <p className="text-sm text-slate-500">Loading profile…</p>
            ) : profile ? (
              <DetailGrid
                items={[
                  { label: "Full name", value: profile.full_name },
                  { label: "Email", value: profile.email },
                  { label: "Role", value: humanize(profile.role) },
                  { label: "User ID", value: `#${profile.user_id}` },
                  { label: "Created", value: profile.created_at.slice(0, 10) },
                ]}
              />
            ) : (
              <p className="text-sm text-slate-500">No profile loaded.</p>
            )}
            <div className="mt-5 border-t border-slate-200 pt-4">
              <Button
                variant="danger"
                icon={<LogOut className="h-4 w-4" />}
                onClick={handleLogout}
              >
                Sign out
              </Button>
            </div>
          </div>
        </Card>

        <Card>
          <CardHeader
            title="Update your profile"
            subtitle="Change your display name or password"
          />
          <form className="space-y-4 p-5" onSubmit={onSubmit} noValidate>
            {formError ? <Notice tone="danger" title="Could not update profile">{formError}</Notice> : null}

            <Field label="Full name" htmlFor="profile_full_name" error={errors.full_name} required>
              <div className="relative">
                <UserCircle className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <Input
                  id="profile_full_name"
                  className="pl-9"
                  value={fullName}
                  invalid={Boolean(errors.full_name)}
                  onChange={(event) => setFullName(event.target.value)}
                />
              </div>
            </Field>

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
              <p className="mb-3 flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                <Lock className="h-3.5 w-3.5" /> Change password
              </p>
              <div className="space-y-3">
                <Field
                  label="Current password"
                  htmlFor="current_password"
                  error={errors.current_password}
                >
                  <Input
                    id="current_password"
                    type="password"
                    value={currentPassword}
                    invalid={Boolean(errors.current_password)}
                    onChange={(event) => setCurrentPassword(event.target.value)}
                  />
                </Field>
                <Field label="New password" htmlFor="new_password" error={errors.new_password}>
                  <Input
                    id="new_password"
                    type="password"
                    value={newPassword}
                    invalid={Boolean(errors.new_password)}
                    onChange={(event) => setNewPassword(event.target.value)}
                  />
                </Field>
                <Field
                  label="Confirm new password"
                  htmlFor="confirm_password"
                  error={errors.confirm_password}
                >
                  <Input
                    id="confirm_password"
                    type="password"
                    value={confirmPassword}
                    invalid={Boolean(errors.confirm_password)}
                    onChange={(event) => setConfirmPassword(event.target.value)}
                  />
                </Field>
              </div>
            </div>

            <div className="flex justify-end">
              <Button type="submit" loading={saving}>
                Save changes
              </Button>
            </div>
          </form>
        </Card>
      </div>

      <Card>
        <CardHeader title="Role and permissions" subtitle="Enforced by the backend" />
        <div className="p-5 text-sm text-slate-600">
          <p>
            Your current role is{" "}
            <span className="font-semibold text-slate-900">
              {role ? humanize(role) : "—"}
            </span>
            . Permission changes require an administrator through User Management.
          </p>
          <p className="mt-2 flex items-center gap-1.5 text-[11px] text-slate-500">
            <ShieldCheck className="h-3.5 w-3.5" /> The backend is the source of
            truth for every permission.
          </p>
        </div>
      </Card>
    </div>
  );
}
