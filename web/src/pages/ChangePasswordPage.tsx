import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { RiLockLine } from "@remixicon/react";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { api, ApiError } from "../lib/api";
import { Button, Input } from "../components/ui";
import { PosternMark } from "../components/PosternLogo";

export function ChangePasswordPage() {
  const { user, refresh } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (newPassword.length < 10) {
      toast.error("Password must be at least 10 characters");
      return;
    }
    if (newPassword !== confirm) {
      toast.error("Passwords do not match");
      return;
    }
    setSubmitting(true);
    try {
      await api.changePassword(currentPassword, newPassword);
      await refresh();
      navigate("/");
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Unable to change password");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-dvh items-center justify-center bg-background-secondary-default px-4 py-12">
      <form
        onSubmit={onSubmit}
        className="flex w-full max-w-sm flex-col gap-4 rounded-2xl border border-border-button-default bg-background-primary-default p-6"
      >
        <div className="flex flex-col items-center text-center">
          <div className="mb-3 flex size-12 items-center justify-center rounded-2xl bg-background-secondary-default text-text-primary ring-1 ring-border-button-default">
            <PosternMark className="size-7" />
          </div>
          <h1 className="text-title-3-semibold text-text-primary">Change password</h1>
          <p className="mt-1 text-body-2-regular text-text-secondary">
            {user?.mustChangePassword
              ? "You must set a new password before continuing."
              : "Update your password."}
          </p>
        </div>

        {!user?.mustChangePassword && (
          <label className="flex flex-col gap-1.5">
            <span className="text-body-medium text-text-primary">Current password</span>
            <Input type="password" required value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} />
          </label>
        )}
        <label className="flex flex-col gap-1.5">
          <span className="text-body-medium text-text-primary">New password</span>
          <Input type="password" required value={newPassword} onChange={(e) => setNewPassword(e.target.value)} />
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="text-body-medium text-text-primary">Confirm new password</span>
          <Input type="password" required value={confirm} onChange={(e) => setConfirm(e.target.value)} />
        </label>

        <Button type="submit" className="w-full" leadingIcon={RiLockLine} loading={submitting}>
          {submitting ? "Saving…" : "Save password"}
        </Button>
      </form>
    </div>
  );
}
