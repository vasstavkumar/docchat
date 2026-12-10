"use client";

import { useEffect, useState } from "react";
import { Spinner } from "@/components/ui/Spinner";

const STAGES = ["Searching your documents…", "Checking every sentence against the source…"];
const STAGE_DELAY_MS = 1500;

export function PendingAnswer() {
  const [stage, setStage] = useState(0);

  useEffect(() => {
    const timer = setTimeout(() => setStage(1), STAGE_DELAY_MS);
    return () => clearTimeout(timer);
  }, []);

  return (
    <p role="status" className="flex items-center gap-2.5 text-sm text-zinc-500">
      <Spinner className="size-4 text-accent-500" />
      {STAGES[stage]}
    </p>
  );
}
