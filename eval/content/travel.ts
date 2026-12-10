import type { Block, PdfSpec } from "../lib/pdf.js";

const p = (text: string): Block => ({ kind: "para", text });
const h = (text: string): Block => ({ kind: "heading", text });

type PolicyTerms = {
  version: string;
  effective: string;
  approvalThreshold: string;
  businessClassHours: number;
  bookingDays: number;
  hotelCap: string;
  highCostHotelCap: string;
  perDiem: string;
  internationalPerDiem: string;
  alcoholRule: boolean;
  mileage: string;
  reportDays: number;
};

function travelPolicy(t: PolicyTerms): PdfSpec {
  return {
    title: "Brightwater Logistics Travel and Expense Policy",
    footer: `Brightwater Logistics - Travel and Expense Policy - Version ${t.version}`,
    pages: [
      [
        { kind: "title", text: "Travel and Expense Policy" },
        { kind: "subtitle", text: "Brightwater Logistics Inc." },
        { kind: "subtitle", text: `Version ${t.version} - Effective ${t.effective}` },
        h("1. Purpose and Scope"),
        p(
          "This policy explains how Brightwater employees book business travel and claim reimbursement for travel and entertainment expenses. It applies to all employees and contractors who travel on company business.",
        ),
        h("2. Approvals"),
        p(
          `2.1 Domestic trips with an estimated total cost above ${t.approvalThreshold} require written pre-approval from the employee's manager before any booking is made.`,
        ),
        p("2.2 All international travel requires approval from the department Vice President, regardless of cost."),
        p("2.3 Trips that include a weekend stay to reduce airfare do not need extra approval."),
        h("3. Air Travel"),
        p(
          `3.1 Economy class is required for flights with a scheduled duration under ${t.businessClassHours} hours. Business class may be booked for flights of ${t.businessClassHours} hours or longer.`,
        ),
        p(`3.2 Flights should be booked at least ${t.bookingDays} days before departure through the corporate travel portal.`),
        p("3.3 Employees may keep frequent flyer miles earned on business trips, but must not choose a more expensive flight to earn them."),
      ],
      [
        h("4. Lodging"),
        p(
          `4.1 Hotel rates are reimbursed up to ${t.hotelCap} per night, excluding taxes. In designated high-cost cities (New York, San Francisco, Boston and Washington, D.C.) the cap is ${t.highCostHotelCap} per night.`,
        ),
        p("4.2 Employees should stay at hotels listed in the corporate travel portal whenever one is available within the nightly cap."),
        h("5. Meals and Entertainment"),
        p(
          `5.1 Employees receive a meal per diem of ${t.perDiem} per day for domestic travel. The international meal per diem is ${t.internationalPerDiem} per day.`,
        ),
        p("5.2 On the first and last day of a trip, employees receive 75% of the daily meal per diem."),
        p("5.3 Client entertainment must have a clear business purpose, and the names of attendees must be listed on the expense report."),
        ...(t.alcoholRule
          ? [p("5.4 Alcohol purchased during client entertainment is reimbursable up to $25 per person per dinner.")]
          : []),
      ],
      [
        h("6. Ground Transportation"),
        p(`6.1 Use of a personal vehicle for business travel is reimbursed at ${t.mileage} per mile.`),
        p("6.2 Rideshare and taxi fares are reimbursable. Rental cars must be compact or midsize unless three or more employees travel together."),
        h("7. Expense Reports"),
        p(`7.1 Expense reports must be submitted within ${t.reportDays} days of trip completion.`),
        p("7.2 Itemized receipts are required for any single expense of $25 or more."),
        p("7.3 Expenses submitted more than 90 days after they were incurred will not be reimbursed."),
        h("8. Policy Owner"),
        p(
          "The Corporate Travel Office owns this policy and answers questions about it. Contact travel@brightwater.example.",
        ),
      ],
    ],
  };
}

export const travelPolicyV1 = travelPolicy({
  version: "1.0",
  effective: "January 1, 2025",
  approvalThreshold: "$1,500",
  businessClassHours: 6,
  bookingDays: 14,
  hotelCap: "$180",
  highCostHotelCap: "$250",
  perDiem: "$65",
  internationalPerDiem: "$95",
  alcoholRule: true,
  mileage: "$0.67",
  reportDays: 30,
});

export const travelPolicyV2 = travelPolicy({
  version: "2.0",
  effective: "July 1, 2025",
  approvalThreshold: "$2,500",
  businessClassHours: 8,
  bookingDays: 21,
  hotelCap: "$210",
  highCostHotelCap: "$275",
  perDiem: "$80",
  internationalPerDiem: "$110",
  alcoholRule: false,
  mileage: "$0.70",
  reportDays: 45,
});
