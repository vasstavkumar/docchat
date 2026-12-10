export type User = { id: string; email: string };

export type VersionStatus = "queued" | "processing" | "ready" | "failed" | "superseded";

export type Version = {
  id: string;
  version: number;
  filename: string;
  sizeBytes: number;
  status: VersionStatus;
  stage: string | null;
  progress: number;
  error: string | null;
  pageCount: number | null;
  unreadablePages: number[];
  createdAt: string;
  readyAt: string | null;
  supersededAt: string | null;
};

export type Document = {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  current: Version | null;
  pending: Version | null;
  history: Version[];
};

export type OverviewCitation = { marker: number; pageStart: number; pageEnd: number; quote: string };

export type Overview = {
  docType: string;
  summary: { text: string; citations: OverviewCitation[] }[];
  topics: string[];
  suggestedQuestions: string[];
  instructionLikeText: boolean;
};

export type DeleteResult = { versions: number; chunks: number; redactedMessages: number };

export type Citation = {
  marker: number;
  documentId: string;
  documentTitle: string;
  versionId: string;
  version: number;
  superseded: boolean;
  pageStart: number;
  pageEnd: number;
  quote: string;
};

export type MessageStatus = "answered" | "not_found" | "error" | "redacted";

export type Message = {
  id: string;
  role: "user" | "assistant";
  status: MessageStatus;
  content: string;
  createdAt: string;
  citations: Citation[];
  nearby: Citation[];
};

export type Conversation = {
  id: string;
  title: string;
  documentIds: string[] | null;
  updatedAt: string;
};

export type Page = { number: number; text: string };
