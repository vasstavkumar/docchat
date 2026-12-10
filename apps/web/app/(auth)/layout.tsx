import type { ReactNode } from "react";
import { Logo } from "@/components/Logo";

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-zinc-50 px-4 py-12">
      <div className="mb-8">
        <Logo />
      </div>
      <div className="w-full max-w-sm rounded-xl border border-zinc-200 bg-white p-7 shadow-sm">{children}</div>
      <p className="mt-6 max-w-sm text-center text-xs leading-5 text-zinc-500">
        Answers come only from your documents, with a source for every sentence. Your files are visible to you alone.
      </p>
    </main>
  );
}
