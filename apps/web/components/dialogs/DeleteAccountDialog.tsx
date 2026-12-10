"use client";

import { useState, type FormEvent } from "react";
import { api, errorMessage } from "@/lib/api";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Spinner } from "@/components/ui/Spinner";
import { inputClass } from "@/components/ui/styles";

export function DeleteAccountDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [password, setPassword] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function close() {
    if (deleting) return;
    setPassword("");
    setError(null);
    onClose();
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setDeleting(true);
    setError(null);
    try {
      await api.deleteAccount(password);
      window.location.assign("/signup");
    } catch (err) {
      setError(errorMessage(err));
      setDeleting(false);
    }
  }

  return (
    <Dialog open={open} onClose={close} title="Delete your account?">
      <form onSubmit={submit}>
        <p>
          This permanently deletes your account, every document and version, all extracted text and summaries, and all
          conversations. It can&apos;t be undone.
        </p>
        <label htmlFor="delete-password" className="mt-4 mb-1.5 block text-[13px] font-medium text-zinc-700">
          Enter your password to confirm
        </label>
        <input
          id="delete-password"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          className={inputClass}
        />
        {error && <p className="mt-3 text-red-600">{error}</p>}
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={close} disabled={deleting}>
            Cancel
          </Button>
          <Button type="submit" variant="danger" disabled={deleting || !password}>
            {deleting && <Spinner />}
            Delete account
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
