import type {
  Conversation,
  DeleteResult,
  Document,
  Message,
  Overview,
  Page,
  User,
} from "./types";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly body: unknown = null,
  ) {
    super(message);
  }
}

type RequestOptions = {
  method?: string;
  json?: unknown;
  redirectOnUnauthorized?: boolean;
};

function toApiError(status: number, body: unknown): ApiError {
  const error = (body as { error?: { code?: unknown; message?: unknown } } | null)?.error;
  const code = typeof error?.code === "string" ? error.code : status >= 500 ? "internal" : "unknown";
  const message = typeof error?.message === "string" ? error.message : "Something went wrong. Please try again.";
  return new ApiError(status, code, message, body);
}

function redirectToLogin() {
  if (typeof window !== "undefined" && !window.location.pathname.startsWith("/login")) {
    window.location.assign("/login");
  }
}

function parseBody(text: string): unknown {
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = "GET", json, redirectOnUnauthorized = true } = options;
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      credentials: "include",
      headers: json === undefined ? undefined : { "Content-Type": "application/json" },
      body: json === undefined ? undefined : JSON.stringify(json),
    });
  } catch {
    throw new ApiError(0, "network", "Can't reach DocChat. Check your connection and try again.");
  }

  const body = parseBody(await response.text());
  if (response.ok) return body as T;
  if (response.status === 401 && redirectOnUnauthorized) redirectToLogin();
  throw toApiError(response.status, body);
}

export type UploadOptions = { documentId?: string; asNew?: boolean };

function uploadDocument(
  file: File,
  options: UploadOptions = {},
  onProgress?: (fraction: number) => void,
): Promise<{ document: Document }> {
  const form = new FormData();
  form.append("file", file);
  if (options.documentId) form.append("documentId", options.documentId);
  if (options.asNew) form.append("asNew", "true");

  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/api/documents");
    xhr.withCredentials = true;
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress?.(event.loaded / event.total);
    };
    xhr.onerror = () => reject(new ApiError(0, "network", "The upload was interrupted. Please try again."));
    xhr.onload = () => {
      const body = parseBody(xhr.responseText);
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(body as { document: Document });
        return;
      }
      if (xhr.status === 401) redirectToLogin();
      reject(toApiError(xhr.status, body));
    };
    xhr.send(form);
  });
}

export const api = {
  signup: (email: string, password: string) =>
    request<{ user: User }>("/auth/signup", {
      method: "POST",
      json: { email, password },
      redirectOnUnauthorized: false,
    }),
  login: (email: string, password: string) =>
    request<{ user: User }>("/auth/login", {
      method: "POST",
      json: { email, password },
      redirectOnUnauthorized: false,
    }),
  logout: () => request<null>("/auth/logout", { method: "POST", redirectOnUnauthorized: false }),
  me: (redirectOnUnauthorized = true) => request<{ user: User }>("/auth/me", { redirectOnUnauthorized }),
  deleteAccount: (password: string) =>
    request<null>("/account", { method: "DELETE", json: { password }, redirectOnUnauthorized: false }),

  listDocuments: () => request<{ documents: Document[] }>("/documents"),
  getDocument: (id: string) => request<{ document: Document; overview: Overview | null }>(`/documents/${id}`),
  getPage: (id: string, page: number) =>
    request<{ page: Page; versionId: string }>(`/documents/${id}/pages/${page}`),
  retryDocument: (id: string) => request<{ document: Document }>(`/documents/${id}/retry`, { method: "POST" }),
  deleteDocument: (id: string) =>
    request<{ deleted: DeleteResult }>(`/documents/${id}`, { method: "DELETE" }),
  uploadDocument,
  fileUrl: (id: string) => `/api/documents/${id}/file`,

  listConversations: () => request<{ conversations: Conversation[] }>("/conversations"),
  createConversation: (documentIds: string[] | null) =>
    request<{ conversation: Conversation }>("/conversations", { method: "POST", json: { documentIds } }),
  updateConversation: (id: string, patch: { title?: string; documentIds?: string[] | null }) =>
    request<{ conversation: Conversation }>(`/conversations/${id}`, { method: "PATCH", json: patch }),
  deleteConversation: (id: string) => request<null>(`/conversations/${id}`, { method: "DELETE" }),
  listMessages: (id: string) => request<{ messages: Message[] }>(`/conversations/${id}/messages`),
  sendMessage: (id: string, content: string) =>
    request<{ userMessage: Message; assistantMessage: Message }>(`/conversations/${id}/messages`, {
      method: "POST",
      json: { content },
    }),
};

export function duplicateDocumentId(error: unknown): string | null {
  if (!(error instanceof ApiError) || error.code !== "duplicate_name") return null;
  const id = (error.body as { documentId?: unknown } | null)?.documentId;
  return typeof id === "string" ? id : null;
}

export function isAiUnavailable(error: unknown): boolean {
  return error instanceof ApiError && (error.code === "quota_exceeded" || error.code === "ai_unavailable");
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Something went wrong. Please try again.";
}
