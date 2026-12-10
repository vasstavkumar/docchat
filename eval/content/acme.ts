import type { PdfSpec } from "../lib/pdf.js";

const p = (text: string) => ({ kind: "para", text }) as const;
const h = (text: string) => ({ kind: "heading", text }) as const;

export const acmeAgreement: PdfSpec = {
  title: "Master Services Agreement",
  footer: "Acme Cloudworks Ltd. - Master Services Agreement - Confidential",
  pages: [
    [
      { kind: "title", text: "MASTER SERVICES AGREEMENT" },
      { kind: "subtitle", text: "Agreement No. ACW-MSA-2025-0117" },
      p(
        'This Master Services Agreement (the "Agreement") is entered into as of March 1, 2025 (the "Effective Date") by and between Acme Cloudworks Ltd., a Delaware corporation with offices at 400 Harbor View Drive, Wilmington, Delaware ("Provider"), and Brightwater Logistics Inc., an Ohio corporation with offices at 1250 Riverside Parkway, Columbus, Ohio ("Customer"). Provider and Customer are each a "Party" and together the "Parties".',
      ),
      h("Recitals"),
      p(
        "Provider operates a managed cloud hosting and data platform. Customer wishes to use that platform to run its shipment tracking and warehouse management systems. The Parties therefore agree to the terms below.",
      ),
      h("1. Definitions"),
      p(
        '1.1 "Affiliate" means any entity that directly or indirectly controls, is controlled by, or is under common control with a Party, where control means ownership of more than 50% of the voting interests of the entity.',
      ),
      p(
        '1.2 "Business Day" means Monday through Friday, excluding public holidays observed in the State of Delaware.',
      ),
      p(
        '1.3 "Confidential Information" means all non-public information disclosed by one Party to the other, whether oral, written or electronic, that is marked as confidential or that a reasonable person would understand to be confidential, including pricing, product roadmaps and customer data.',
      ),
      p(
        '1.4 "Customer Data" means all data, records and files that Customer or its users submit to the Services, including shipment records, warehouse inventory data and personal data of Customer employees.',
      ),
    ],
    [
      h("1. Definitions (continued)"),
      p(
        '1.5 "Deliverables" means the configuration documents, migration runbooks and reports that Provider prepares for Customer under a Statement of Work.',
      ),
      p('1.6 "Fees" means the subscription fees and professional services fees set out in Section 4.'),
      p('1.7 "Initial Term" has the meaning given in Section 3.1.'),
      p(
        '1.8 "Service Credits" means the credits against future Fees that Provider grants when it misses the Uptime Commitment, calculated under Section 5.3.',
      ),
      p(
        '1.9 "Uptime Commitment" means the percentage of minutes in a calendar month during which the production environment is available, as set out in Section 5.1.',
      ),
      h("2. Services"),
      p(
        "2.1 Provider will provide the managed hosting platform, database administration, 24x7 monitoring and incident response described in Schedule A (the \"Services\").",
      ),
      p(
        "2.2 Provider will migrate Customer's existing shipment tracking system to the platform within 120 days of the Effective Date, following the migration plan in Schedule B.",
      ),
      p(
        "2.3 Provider will assign a named technical account manager to Customer, who will hold a service review meeting with Customer once each calendar quarter.",
      ),
      p(
        "2.4 Provider may use subcontractors to perform the Services only with Customer's prior written consent, and Provider remains responsible for the acts and omissions of its subcontractors.",
      ),
    ],
    [
      h("3. Term and Renewal"),
      p(
        "3.1 This Agreement begins on the Effective Date and continues for an initial term of thirty-six (36) months (the \"Initial Term\"), unless terminated earlier under Section 8.",
      ),
      p(
        "3.2 After the Initial Term, this Agreement renews automatically for successive renewal terms of twelve (12) months each (each a \"Renewal Term\").",
      ),
      p(
        "3.3 Either Party may prevent automatic renewal by giving the other Party written notice of non-renewal at least sixty (60) days before the end of the Initial Term or the then-current Renewal Term.",
      ),
      p(
        "3.4 Each Statement of Work stays in effect until the work it describes is complete, even if this Agreement expires first, and the terms of this Agreement continue to apply to that Statement of Work.",
      ),
      h("Schedule of Key Dates"),
      {
        kind: "table",
        columns: [
          { header: "Milestone", width: 260 },
          { header: "Date", width: 180 },
        ],
        rows: [
          ["Effective Date", "March 1, 2025"],
          ["Migration complete (target)", "June 29, 2025"],
          ["End of Initial Term", "February 29, 2028"],
          ["Last day for notice of non-renewal", "December 31, 2027"],
        ],
      },
    ],
    [
      h("4. Fees and Payment"),
      p(
        "4.1 Customer will pay Provider an annual subscription fee of $1,284,500 (one million two hundred eighty-four thousand five hundred US dollars) for the Services.",
      ),
      p(
        "4.2 The annual subscription fee is invoiced quarterly in advance, in four equal installments of $321,125, on the first Business Day of each calendar quarter.",
      ),
      p(
        "4.3 Professional services under a Statement of Work are billed monthly in arrears at the rates in Schedule C. The blended hourly rate for senior engineers is $215 per hour.",
      ),
      p(
        "4.4 Customer will pay each undisputed invoice within forty-five (45) days of the invoice date. Late payments accrue interest at 1.5% per month or the maximum rate permitted by law, whichever is lower.",
      ),
      p(
        "4.5 Provider may increase the annual subscription fee at the start of each Renewal Term by giving Customer at least ninety (90) days' written notice, but any increase may not exceed four percent (4%) of the fee for the previous year.",
      ),
      p("4.6 All Fees exclude applicable sales, use and value added taxes, which Customer will pay."),
      h("5. Service Levels"),
      p("5.1 Provider will make the production environment available at least 99.9% of the time in each calendar month."),
      p(
        "5.2 Scheduled maintenance announced at least five (5) Business Days in advance and performed between 01:00 and 05:00 Eastern Time does not count as downtime.",
      ),
    ],
    [
      p(
        "5.3 For each full 0.1% by which availability falls below the Uptime Commitment in a month, Customer will receive a Service Credit equal to 5% of that month's subscription fee. Service Credits in any month are capped at 30% of that month's subscription fee.",
      ),
      p("5.4 Service Credits are Customer's sole monetary remedy for a failure to meet the Uptime Commitment."),
      h("6. Confidentiality"),
      p(
        "6.1 Each Party will use the other Party's Confidential Information only to perform its obligations or exercise its rights under this Agreement, and will protect it with at least the same care it uses for its own confidential information, and no less than reasonable care.",
      ),
      p(
        "6.2 The confidentiality obligations in this Section 6 survive for five (5) years after this Agreement ends, except that obligations for trade secrets continue for as long as the information remains a trade secret under applicable law.",
      ),
      p(
        "6.3 A Party may disclose Confidential Information when required by law or court order, after giving the other Party prompt notice where legally permitted.",
      ),
      h("7. Data Protection and Security"),
      p(
        "7.1 Provider will process Customer Data only on Customer's documented instructions and will store all Customer Data in data centers located in the United States.",
      ),
      p(
        "7.2 Provider will notify Customer of any security breach affecting Customer Data without undue delay and in any event within seventy-two (72) hours of becoming aware of it.",
      ),
      p(
        "7.3 Provider will maintain an independent SOC 2 Type II report and will provide a copy to Customer once each year on request.",
      ),
      p(
        "7.4 Within thirty (30) days after this Agreement ends, Provider will return all Customer Data in a standard machine-readable format and then permanently delete it from its systems.",
      ),
    ],
    [
      h("8. Termination"),
      p(
        "8.1 Either Party may terminate this Agreement for convenience at any time after the first twelve (12) months of the Initial Term by giving the other Party at least ninety (90) days' written notice.",
      ),
      p(
        "8.2 If Customer terminates for convenience during the Initial Term, Customer will pay an early termination fee equal to twenty-five percent (25%) of the subscription fees that would have been payable for the remainder of the Initial Term.",
      ),
      p(
        "8.3 Either Party may terminate this Agreement if the other Party materially breaches it and fails to cure the breach within thirty (30) days after receiving written notice describing the breach.",
      ),
      p(
        "8.4 Either Party may terminate this Agreement immediately by written notice if the other Party becomes insolvent, makes a general assignment for the benefit of creditors, or has a receiver appointed for its business.",
      ),
      p(
        "8.5 On termination, Customer will pay all Fees accrued up to the termination date, and Provider will refund any prepaid subscription fees for the period after the termination date, except when Provider terminates under Section 8.3.",
      ),
      p(
        "8.6 For up to sixty (60) days after termination, Provider will give Customer reasonable transition assistance at the professional services rates in Schedule C.",
      ),
    ],
    [
      h("9. Limitation of Liability"),
      p(
        "9.1 Except for the exclusions in Section 9.3, each Party's total aggregate liability arising out of or related to this Agreement will not exceed the total Fees paid or payable by Customer in the twelve (12) months immediately preceding the event giving rise to the claim.",
      ),
      p(
        "9.2 Neither Party is liable for any indirect, incidental, special, consequential or punitive damages, or for lost profits or revenues, even if it was advised of the possibility of those damages.",
      ),
      p(
        "9.3 For breaches of Section 6 (Confidentiality) or Section 7 (Data Protection and Security), and for indemnification obligations under Section 10, each Party's total liability is capped at $5,000,000 instead of the amount in Section 9.1.",
      ),
      p("9.4 Nothing in this Agreement limits liability for fraud, gross negligence or willful misconduct."),
      h("10. Indemnification"),
      p(
        "10.1 Provider will defend Customer against any third-party claim that the Services infringe a United States patent, copyright or trademark, and will pay any damages finally awarded against Customer for that claim.",
      ),
      p(
        "10.2 Customer will defend Provider against any third-party claim arising from Customer Data or from Customer's use of the Services in violation of this Agreement.",
      ),
      p(
        "10.3 The indemnified Party must notify the indemnifying Party promptly of the claim, give it sole control of the defense, and provide reasonable cooperation at the indemnifying Party's expense.",
      ),
    ],
    [
      h("11. Governing Law and Disputes"),
      p(
        "11.1 This Agreement is governed by the laws of the State of Delaware, without regard to its conflict of laws principles.",
      ),
      p(
        "11.2 The state and federal courts located in Wilmington, Delaware have exclusive jurisdiction over any dispute arising out of this Agreement, and each Party consents to that jurisdiction.",
      ),
      p(
        "11.3 Before starting litigation, the Parties will try to resolve any dispute through good-faith negotiation between senior executives for at least thirty (30) days.",
      ),
      h("12. Notices"),
      p(
        "12.1 Notices must be in writing and sent by courier or by email with confirmation of receipt. Notices to Provider go to legal@acmecloudworks.example. Notices to Customer go to contracts@brightwater.example.",
      ),
      h("13. General"),
      p(
        "13.1 Neither Party may assign this Agreement without the other Party's prior written consent, except to an Affiliate or to a successor in a merger or sale of substantially all of its assets.",
      ),
      p(
        "13.2 This Agreement, together with its Schedules and Statements of Work, is the entire agreement between the Parties and replaces all earlier proposals and agreements on its subject.",
      ),
      h("Signatures"),
      {
        kind: "table",
        columns: [
          { header: "Party", width: 150 },
          { header: "Name", width: 150 },
          { header: "Title", width: 160 },
        ],
        rows: [
          ["Acme Cloudworks Ltd.", "Dana Whitfield", "Chief Executive Officer"],
          ["Brightwater Logistics Inc.", "Marcus Oyelaran", "Chief Operating Officer"],
        ],
      },
    ],
  ],
};
