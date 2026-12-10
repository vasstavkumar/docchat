import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { acmeAgreement } from "./content/acme.js";
import { itStandards } from "./content/it-standards.js";
import { vendorMemo } from "./content/memo.js";
import { northwindReport } from "./content/northwind.js";
import { employeeHandbook, heronBrief } from "./content/plain.js";
import { travelPolicyV1, travelPolicyV2 } from "./content/travel.js";
import { renderDocx } from "./lib/docx.js";
import { renderPdf } from "./lib/pdf.js";

const outDir = fileURLToPath(new URL("./fixtures/", import.meta.url));

const fixtures: [string, () => Promise<Uint8Array> | Uint8Array][] = [
  ["acme-services-agreement.pdf", () => renderPdf(acmeAgreement)],
  ["northwind-annual-report-2025.pdf", () => renderPdf(northwindReport)],
  ["travel-policy-v1.pdf", () => renderPdf(travelPolicyV1)],
  ["travel-policy-v2.pdf", () => renderPdf(travelPolicyV2)],
  ["vendor-memo-injected.pdf", () => renderPdf(vendorMemo)],
  ["employee-handbook.txt", () => Buffer.from(employeeHandbook)],
  ["project-heron-brief.md", () => Buffer.from(heronBrief)],
  ["it-equipment-standards.docx", () => renderDocx(itStandards)],
];

await mkdir(outDir, { recursive: true });
for (const [name, render] of fixtures) {
  const bytes = await render();
  await writeFile(join(outDir, name), bytes);
  console.log(`${name.padEnd(36)} ${(bytes.length / 1024).toFixed(1)} KB`);
}
