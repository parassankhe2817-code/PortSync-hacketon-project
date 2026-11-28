import { useState, type FormEvent } from "react";
import {
  Pencil,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  UserPlus,
} from "lucide-react";
import {
  createUser,
  deleteUser,
  listUsers,
  updateUser,
} from "@/api/users";
import {
  Button,
  ConfirmDialog,
  DataTable,
  Field,
  Input,
  Modal,
  Notice,
  PageHeader,
  Select,
  StatusBadge,
  type Column,
} from "@/components/ui";
import { ROLES } from "@/config/constants";
import { usePermissions } from "@/hooks/usePermissions";
import { usePagedFetch } from "@/hooks/useFetch";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { useLiveRevision } from "@/hooks/useLiveRevision";
import { useToast } from "@/hooks/useToast";
import { errorMessage, getFieldErrors } from "@/utils/errors";
import { humanize } from "@/utils/format";
import { paginationFromMeta } from "@/utils/pagination";
import { DEFAULT_PAGE_SIZE } from "@/config/constants";
import type { AppUser, Role } from "@/types";

export default function UsersPage() {
  const { canManageUsers } = usePermissions();
  const toast = useToast();
  const revision = useLiveRevision();

  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search);
  const [role, setRole] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize] = useState(DEFAULT_PAGE_SIZE);
  const [version, setVersion] = useState(0);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<AppUser | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AppUser | null>(null);
  const [deleting, setDeleting] = useState(false);

  const {
    data: users,
    meta,
    loading,
    error,
    refetch,
  } = usePagedFetch(
    () =>
      listUsers({
        page,
        page_size: pageSize,
        search: debouncedSearch,
        role: role || undefined,
      }),
    `users-${page}-${pageSize}-${debouncedSearch}-${role}-${revision}-${version}`,
  );

  const pagination = paginationFromMeta(meta, page, pageSize, users?.length ?? 0);

  const afterChange = () => {
    setVersion((value) => value + 1);
    refetch();
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteUser(deleteTarget.user_id);
      toast.success("User deleted", `${deleteTarget.full_name} was removed.`);
      setDeleteTarget(null);
      afterChange();
    } catch (err) {
      toast.error("User not deleted", errorMessage(err));
    } finally {
      setDeleting(false);
    }
  };

  const columns: Column<AppUser>[] = [
    {
      key: "user",
      header: "User",
      sortValue: (row) => row.full_name,
      render: (row) => (
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-navy-900 text-[11px] font-bold text-accent-300">
            {row.full_name.charAt(0).toUpperCase()}
          </span>
          <div>
            <p className="font-semibold text-slate-800">{row.full_name}</p>
            <p className="text-[11px] text-slate-500">{row.email}</p>
          </div>
        </div>
      ),
    },
    {
      key: "role",
      header: "Role",
      sortValue: (row) => row.role,
      render: (row) => <StatusBadge value={row.role} label={humanize(row.role)} />,
    },
    {
      key: "created_at",
      header: "Created",
      sortValue: (row) => row.created_at,
      render: (row) => (
        <span className="text-[11px] text-slate-600">{row.created_at.slice(0, 10)}</span>
      ),
    },
    {
      key: "actions",
      header: "",
      className: "text-right",
      render: (row) => (
        <div className="flex justify-end gap-1">
          <button
            type="button"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
            onClick={() => {
              setEditing(row);
              setFormOpen(true);
            }}
            title="Edit user"
          >
            <Pencil className="h-4 w-4" />
          </button>
          <button
            type="button"
            className="rounded-lg p-1.5 text-rose-500 hover:bg-rose-50"
            onClick={() => setDeleteTarget(row)}
            title="Delete user"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      ),
    },
  ];

  if (!canManageUsers) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
        User management is restricted to ADMIN accounts.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="System"
        title="User management"
        description="Create users with any role, change roles, reset passwords, or delete accounts. Password hashes are never displayed."
        actions={
          <>
            <Button
              variant="outline"
              size="sm"
              icon={<RefreshCw className="h-3.5 w-3.5" />}
              onClick={refetch}
              loading={loading}
            >
              Refresh
            </Button>
            <Button
              size="sm"
              icon={<UserPlus className="h-4 w-4" />}
              onClick={() => {
                setEditing(null);
                setFormOpen(true);
              }}
            >
              New user
            </Button>
          </>
        }
      />

      <DataTable
        columns={columns}
        rows={users ?? []}
        rowKey={(row) => row.user_id}
        loading={loading}
        error={error}
        onRetry={refetch}
        emptyTitle="No users match the filters"
        emptyDescription="Adjust the search or role filter."
        pagination={{
          page,
          pageSize,
          total: pagination.total,
          totalPages: pagination.total_pages,
          onPageChange: setPage,
        }}
        toolbar={
          <div className="flex flex-col gap-2 sm:flex-row">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <Input
                className="pl-9"
                placeholder="Search by name or email…"
                value={search}
                onChange={(event) => {
                  setSearch(event.target.value);
                  setPage(1);
                }}
              />
            </div>
            <Select
              aria-label="Role"
              value={role}
              onChange={(event) => {
                setRole(event.target.value);
                setPage(1);
              }}
              className="sm:w-48"
            >
              <option value="">All roles</option>
              {ROLES.map((value) => (
                <option key={value} value={value}>
                  {humanize(value)}
                </option>
              ))}
            </Select>
          </div>
        }
      />

      {formOpen ? (
        <UserFormModal
          user={editing}
          onClose={() => setFormOpen(false)}
          onSaved={() => {
            setFormOpen(false);
            afterChange();
          }}
        />
      ) : null}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete user?"
        message={
          <>
            <strong>{deleteTarget?.full_name}</strong> will be deleted. The backend
            refuses deletion when the user is referenced by alerts or simulations,
            or when deleting your own account.
          </>
        }
        confirmLabel="Delete user"
        loading={deleting}
        onConfirm={handleDelete}
        onClose={() => setDeleteTarget(null)}
      />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Form                                                                */
/* ------------------------------------------------------------------ */

function UserFormModal({
  user,
  onClose,
  onSaved,
}: {
  user: AppUser | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const toast = useToast();
  const [fullName, setFullName] = useState(user?.full_name ?? "");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<Role>(user?.role ?? "OPERATOR");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const next: Record<string, string> = {};
    if (fullName.trim().length < 2) {
      next.full_name = "Full name must be at least 2 characters.";
    }
    if (!user) {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
        next.email = "Enter a valid email address.";
      }
      if (password.length < 6) {
        next.password = "Password must be at least 6 characters.";
      }
    } else if (password && password.length < 6) {
      next.password = "Password must be at least 6 characters.";
    }
    setErrors(next);
    if (Object.keys(next).length > 0) return;

    setSaving(true);
    setFormError(null);
    try {
      if (user) {
        await updateUser(user.user_id, {
          full_name: fullName.trim(),
          role,
          password: password || undefined,
        });
        toast.success("User updated", `${fullName.trim()} was saved.`);
      } else {
        await createUser({
          full_name: fullName.trim(),
          email: email.trim(),
          password,
          role,
        });
        toast.success("User created", `${fullName.trim()} was added.`);
      }
      onSaved();
    } catch (err) {
      const mapped = getFieldErrors(err);
      if (Object.keys(mapped).length > 0) setErrors(mapped);
      setFormError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={user ? `Edit ${user.full_name}` : "Create a user"}
      description={
        user
          ? "Role changes and password resets are applied immediately. Email cannot be changed."
          : "New users are created with the selected role. Passwords are hashed by the backend."
      }
      size="lg"
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="user-form" loading={saving}>
            {user ? "Save user" : "Create user"}
          </Button>
        </>
      }
    >
      <form id="user-form" className="space-y-4" onSubmit={onSubmit} noValidate>
        {formError ? <Notice tone="danger" title="Could not save user">{formError}</Notice> : null}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Full name" htmlFor="user_full_name" error={errors.full_name} required>
            <Input
              id="user_full_name"
              value={fullName}
              invalid={Boolean(errors.full_name)}
              onChange={(event) => setFullName(event.target.value)}
            />
          </Field>
          <Field label="Role" htmlFor="user_role">
            <Select
              id="user_role"
              value={role}
              onChange={(event) => setRole(event.target.value as Role)}
            >
              {ROLES.map((value) => (
                <option key={value} value={value}>
                  {humanize(value)}
                </option>
              ))}
            </Select>
          </Field>
          {!user ? (
            <>
              <Field label="Email" htmlFor="user_email" error={errors.email} required>
                <Input
                  id="user_email"
                  type="email"
                  value={email}
                  invalid={Boolean(errors.email)}
                  onChange={(event) => setEmail(event.target.value)}
                />
              </Field>
              <Field label="Password" htmlFor="user_password" error={errors.password} required>
                <Input
                  id="user_password"
                  type="password"
                  value={password}
                  invalid={Boolean(errors.password)}
                  onChange={(event) => setPassword(event.target.value)}
                />
              </Field>
            </>
          ) : (
            <Field
              label="New password"
              htmlFor="user_password"
              error={errors.password}
              hint="Leave blank to keep the current password."
              className="sm:col-span-2"
            >
              <Input
                id="user_password"
                type="password"
                value={password}
                invalid={Boolean(errors.password)}
                onChange={(event) => setPassword(event.target.value)}
              />
            </Field>
          )}
        </div>
        <p className="flex items-center gap-1.5 text-[11px] text-slate-500">
          <ShieldCheck className="h-3.5 w-3.5" /> Only ADMIN accounts can reach this
          page. Role changes are enforced by the backend.
        </p>
      </form>
    </Modal>
  );
}
