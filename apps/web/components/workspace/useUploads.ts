"use client";

import { useCallback, useState } from "react";
import { api, duplicateDocumentId, errorMessage, type UploadOptions } from "@/lib/api";
import { rejectReason } from "@/lib/documents";

export type Upload = { key: number; name: string; progress: number; error: string | null };
export type DuplicatePrompt = { file: File; documentId: string };

let nextKey = 1;

export function useUploads(onUploaded: () => void) {
  const [uploads, setUploads] = useState<Upload[]>([]);
  const [duplicates, setDuplicates] = useState<DuplicatePrompt[]>([]);

  const update = useCallback((key: number, patch: Partial<Upload>) => {
    setUploads((current) => current.map((upload) => (upload.key === key ? { ...upload, ...patch } : upload)));
  }, []);

  const dismiss = useCallback((key: number) => {
    setUploads((current) => current.filter((upload) => upload.key !== key));
  }, []);

  const uploadOne = useCallback(
    async (file: File, options: UploadOptions = {}) => {
      const key = nextKey++;
      const rejected = rejectReason(file);
      setUploads((current) => [...current, { key, name: file.name, progress: 0, error: rejected }]);
      if (rejected) return;

      try {
        await api.uploadDocument(file, options, (progress) => update(key, { progress }));
        dismiss(key);
        onUploaded();
      } catch (error) {
        const documentId = duplicateDocumentId(error);
        if (documentId) {
          dismiss(key);
          setDuplicates((current) => [...current, { file, documentId }]);
          return;
        }
        update(key, { error: errorMessage(error) });
      }
    },
    [dismiss, onUploaded, update],
  );

  const uploadFiles = useCallback(
    (files: Iterable<File>, options?: UploadOptions) => {
      for (const file of files) void uploadOne(file, options);
    },
    [uploadOne],
  );

  const resolveDuplicate = useCallback(
    (choice: "version" | "separate" | "cancel") => {
      const [prompt] = duplicates;
      if (!prompt) return;
      setDuplicates((current) => current.slice(1));
      if (choice === "version") void uploadOne(prompt.file, { documentId: prompt.documentId });
      if (choice === "separate") void uploadOne(prompt.file, { asNew: true });
    },
    [duplicates, uploadOne],
  );

  return { uploads, uploadFiles, dismiss, duplicate: duplicates[0] ?? null, resolveDuplicate };
}
