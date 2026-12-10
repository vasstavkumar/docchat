export type SupportedMime =
  | "application/pdf"
  | "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
  | "text/plain"
  | "text/markdown";

export type ParsedPage = { number: number; text: string; hasTextLayer: boolean; tableCount: number };
export type ParsedDocument = { pages: ParsedPage[]; title: string | null };

export type Chunk = {
  ordinal: number;
  pageStart: number;
  pageEnd: number;
  heading: string;
  kind: "text" | "table";
  content: string;
};

export type ParseOptions = { maxPages?: number; onProgress?: (done: number, total: number) => void };

export class UnsupportedFileError extends Error {
  readonly code = "unsupported_file";
  constructor(message = "This file type isn't supported. Upload a PDF, Word (.docx), plain text or Markdown file.") {
    super(message);
    this.name = "UnsupportedFileError";
  }
}

export class TooManyPagesError extends Error {
  readonly code = "too_many_pages";
  constructor(
    readonly pages: number,
    readonly maxPages: number,
  ) {
    super(`This document has ${pages} pages. The limit is ${maxPages}.`);
    this.name = "TooManyPagesError";
  }
}

export class UnreadableDocumentError extends Error {
  readonly code = "unreadable_document";
  constructor(message = "We couldn't read this file. It may be damaged or in an unexpected format.") {
    super(message);
    this.name = "UnreadableDocumentError";
  }
}
