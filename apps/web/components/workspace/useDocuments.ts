"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { hasPendingWork, isInFlight } from "@/lib/documents";
import type { Document } from "@/lib/types";
import { useToast } from "@/components/ui/Toast";

const POLL_MS = 2000;

function inFlightVersionIds(documents: Document[]): Map<string, string> {
  const watched = new Map<string, string>();
  for (const document of documents) {
    const version = isInFlight(document.pending) ? document.pending : isInFlight(document.current) ? document.current : null;
    if (version) watched.set(document.id, version.id);
  }
  return watched;
}

export function useDocuments() {
  const toast = useToast();
  const [documents, setDocuments] = useState<Document[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const watched = useRef(new Map<string, string>());

  const refresh = useCallback(async () => {
    try {
      const { documents: next } = await api.listDocuments();
      for (const document of next) {
        const current = document.current;
        if (current?.status === "ready" && watched.current.get(document.id) === current.id) {
          toast(current.version > 1 ? `Now answering from v${current.version} of ${document.title}` : `${document.title} is ready`);
        }
      }
      watched.current = inFlightVersionIds(next);
      setDocuments(next);
      setError(null);
    } catch {
      setError("Couldn't load your documents. Retrying…");
    }
  }, [toast]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const polling = error !== null || (documents?.some(hasPendingWork) ?? false);

  useEffect(() => {
    if (!polling) return;
    const timer = setTimeout(() => void refresh(), POLL_MS);
    return () => clearTimeout(timer);
  }, [polling, documents, error, refresh]);

  return { documents, error, refresh };
}
