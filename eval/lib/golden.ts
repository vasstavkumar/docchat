import { readFile } from "node:fs/promises";
import { z } from "zod";

export const CATEGORIES = [
  "fact",
  "table",
  "multi_hop",
  "abstain_unanswerable",
  "abstain_near_miss",
  "version",
  "injection",
  "follow_up",
] as const;

export type Category = (typeof CATEGORIES)[number];

const term = z.union([z.string(), z.array(z.string()).min(1)]);

const goldenCase = z
  .object({
    id: z.string(),
    category: z.enum(CATEGORIES),
    question: z.string(),
    history: z.array(z.string()).default([]),
    docs: z.array(z.string()),
    expect: z.enum(["answer", "abstain"]),
    mustInclude: z.array(term),
    mustNotInclude: z.array(z.string()).default([]),
    expectedPages: z.array(z.object({ doc: z.string(), pages: z.array(z.number()).optional() })),
    note: z.string(),
  })
  .refine((c) => c.expect === "abstain" || c.expectedPages.length > 0, "answer cases need expectedPages")
  .refine((c) => c.category !== "follow_up" || c.history.length > 0, "follow_up cases need history");

export type GoldenCase = z.infer<typeof goldenCase>;
export type ExpectedPage = GoldenCase["expectedPages"][number];
export type Term = z.infer<typeof term>;

export async function loadGolden(path: string): Promise<GoldenCase[]> {
  const cases = z.array(goldenCase).parse(JSON.parse(await readFile(path, "utf8")));
  const ids = new Set<string>();
  for (const c of cases) {
    if (ids.has(c.id)) throw new Error(`duplicate golden case id ${c.id}`);
    ids.add(c.id);
  }
  return cases;
}
