"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent, type ReactNode } from "react";
import { api, errorMessage } from "@/lib/api";
import { Button } from "@/components/ui/Button";
import { Spinner } from "@/components/ui/Spinner";
import { inputClass } from "@/components/ui/styles";

const MIN_PASSWORD = 10;

type Mode = "login" | "signup";

const copy = {
  login: {
    title: "Sign in",
    subtitle: "Welcome back.",
    submit: "Sign in",
    switchText: "New to DocChat?",
    switchLink: "Create an account",
    switchHref: "/signup",
  },
  signup: {
    title: "Create your account",
    subtitle: "Upload documents and ask questions about them.",
    submit: "Create account",
    switchText: "Already have an account?",
    switchLink: "Sign in",
    switchHref: "/login",
  },
};

export function AuthForm({ mode }: { mode: Mode }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const text = copy[mode];

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (mode === "signup" && password.length < MIN_PASSWORD) {
      setError(`Use at least ${MIN_PASSWORD} characters for your password.`);
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      await (mode === "signup" ? api.signup(email, password) : api.login(email, password));
      router.replace("/app");
    } catch (err) {
      setError(errorMessage(err));
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={onSubmit} noValidate>
      <h1 className="text-lg font-semibold tracking-tight">{text.title}</h1>
      <p className="mt-1 text-sm text-zinc-500">{text.subtitle}</p>

      <div className="mt-6 space-y-4">
        <Field label="Email" htmlFor="email">
          <input
            id="email"
            type="email"
            autoComplete="email"
            required
            autoFocus
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            className={inputClass}
          />
        </Field>
        <Field
          label="Password"
          htmlFor="password"
          hint={mode === "signup" ? `At least ${MIN_PASSWORD} characters.` : undefined}
        >
          <input
            id="password"
            type="password"
            autoComplete={mode === "signup" ? "new-password" : "current-password"}
            required
            minLength={mode === "signup" ? MIN_PASSWORD : undefined}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            className={inputClass}
          />
        </Field>
      </div>

      {error && (
        <p role="alert" className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </p>
      )}

      <Button type="submit" variant="primary" className="mt-6 w-full" disabled={submitting || !email || !password}>
        {submitting && <Spinner />}
        {text.submit}
      </Button>

      <p className="mt-5 text-center text-sm text-zinc-500">
        {text.switchText}{" "}
        <Link href={text.switchHref} className="font-medium text-accent-600 hover:text-accent-700">
          {text.switchLink}
        </Link>
      </p>
    </form>
  );
}

function Field({
  label,
  htmlFor,
  hint,
  children,
}: {
  label: string;
  htmlFor: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <div>
      <label htmlFor={htmlFor} className="mb-1.5 block text-[13px] font-medium text-zinc-700">
        {label}
      </label>
      {children}
      {hint && <p className="mt-1.5 text-xs text-zinc-500">{hint}</p>}
    </div>
  );
}
