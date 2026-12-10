"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import type { Document, Overview } from "@/lib/types";

const OVERVIEW_POLL_MS = 3000;
const OVERVIEW_POLL_LIMIT = 40;

type Detail = { overview: Overview | null; loading: boolean; error: string | null; waitingForOverview: boolean };

export function useDocumentDetail(document: Document): Detail {
  const [overview, setOverview] = useState<Overview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [polling, setPolling] = useState(false);
  const documentId = document.id;
  const readyVersionId = document.current?.status === "ready" ? document.current.id : null;

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let attempts = 0;
    setOverview(null);
    setLoading(true);
    setError(null);

    async function load() {
      try {
        const result = await api.getDocument(documentId);
        if (cancelled) return;
        setOverview(result.overview);
        setLoading(false);
        const keepPolling = result.overview === null && readyVersionId !== null && ++attempts < OVERVIEW_POLL_LIMIT;
        setPolling(keepPolling);
        if (keepPolling) timer = setTimeout(load, OVERVIEW_POLL_MS);
      } catch {
        if (cancelled) return;
        setError("Couldn't load this document's details.");
        setLoading(false);
        setPolling(false);
      }
    }

    void load();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [documentId, readyVersionId]);

  return { overview, loading, error, waitingForOverview: polling };
}
