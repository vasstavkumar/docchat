import type { DocxBlock } from "../lib/docx.js";

export const itStandards: DocxBlock[] = [
  { kind: "heading", text: "IT Equipment Standards" },
  { kind: "para", text: "Brightwater Logistics Inc. - IT Department - Revision 3, October 2025" },
  { kind: "heading", text: "Purpose" },
  {
    kind: "para",
    text: "This standard defines which computers and accessories each role receives, how long they are kept, and how to request or report equipment.",
  },
  { kind: "heading", text: "Laptop tiers by role" },
  {
    kind: "table",
    rows: [
      ["Role", "Laptop tier", "Memory", "Refresh cycle"],
      ["Software Engineering", "Tier 3", "32 GB", "3 years"],
      ["Data and Analytics", "Tier 3", "32 GB", "3 years"],
      ["Sales and Account Management", "Tier 2", "16 GB", "4 years"],
      ["Finance and People Operations", "Tier 2", "16 GB", "4 years"],
      ["Warehouse Supervisors", "Tier 1 rugged", "16 GB", "5 years"],
    ],
  },
  { kind: "heading", text: "Accessories" },
  {
    kind: "para",
    text: "Office-based employees receive two 27-inch monitors, a docking station, a headset and a keyboard and mouse. Remote employees may claim one monitor for home use.",
  },
  { kind: "heading", text: "Requests and lost equipment" },
  {
    kind: "para",
    text: "New equipment requests are fulfilled within 10 business days of manager approval.",
  },
  {
    kind: "para",
    text: "Lost or stolen devices must be reported to the IT Helpdesk within 24 hours so the device can be locked and wiped remotely.",
  },
  {
    kind: "para",
    text: "Personal devices may be used for company email only after enrolling in mobile device management.",
  },
];
