import type { Block, Column, PdfSpec } from "../lib/pdf.js";

const p = (text: string): Block => ({ kind: "para", text });
const h = (text: string): Block => ({ kind: "heading", text });
const n = (value: number) => value.toLocaleString("en-US");
const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);

const regionRevenue: [string, number[]][] = [
  ["Northeast", [21480, 23915, 24602, 31877]],
  ["Midwest", [18236, 20114, 21390, 27055]],
  ["West", [19904, 22761, 24118, 30642]],
  ["South", [15327, 16880, 17245, 22913]],
  ["Online", [11092, 12486, 13207, 17356]],
];

const headcount: [string, number, number][] = [
  ["Retail Operations", 2846, 3112],
  ["Distribution and Logistics", 612, 655],
  ["E-commerce", 148, 171],
  ["Merchandising", 96, 102],
  ["Marketing", 74, 81],
  ["Technology", 133, 158],
  ["Finance", 58, 61],
  ["Human Resources", 45, 49],
  ["Customer Service", 210, 236],
];

const categorySales: [string, number, string][] = [
  ["Footwear", 98214, "9.1%"],
  ["Outerwear", 87530, "6.4%"],
  ["Camping and Hiking Gear", 74955, "11.7%"],
  ["Apparel", 69021, "4.9%"],
  ["Water Sports", 38402, "13.2%"],
  ["Winter Sports", 29876, "-2.3%"],
  ["Accessories", 14602, "7.8%"],
];

const capex: [string, number][] = [
  ["New stores", 14280],
  ["Store remodels", 6915],
  ["Distribution center automation", 9460],
  ["Technology and e-commerce", 7105],
  ["Other", 1240],
];

const stores: [string, string, string, number, number][] = [
  ["Duluth", "MN", "Midwest", 1998, 18400],
  ["Minneapolis", "MN", "Midwest", 1999, 24600],
  ["St. Paul", "MN", "Midwest", 2000, 21200],
  ["Madison", "WI", "Midwest", 2001, 19800],
  ["Milwaukee", "WI", "Midwest", 2002, 22500],
  ["Des Moines", "IA", "Midwest", 2003, 17900],
  ["Fargo", "ND", "Midwest", 2004, 15300],
  ["Denver", "CO", "West", 2004, 26800],
  ["Boulder", "CO", "West", 2005, 16700],
  ["Chicago", "IL", "Midwest", 2005, 28900],
  ["Ann Arbor", "MI", "Midwest", 2006, 17400],
  ["Grand Rapids", "MI", "Midwest", 2006, 19100],
  ["Salt Lake City", "UT", "West", 2007, 23700],
  ["Boise", "ID", "West", 2007, 18250],
  ["Portland", "OR", "West", 2008, 25400],
  ["Seattle", "WA", "West", 2008, 27300],
  ["Spokane", "WA", "West", 2009, 16900],
  ["Missoula", "MT", "West", 2009, 14800],
  ["Burlington", "VT", "Northeast", 2010, 13600],
  ["Portland", "ME", "Northeast", 2010, 15100],
  ["Albany", "NY", "Northeast", 2011, 17200],
  ["Pittsburgh", "PA", "Northeast", 2011, 21800],
  ["Boston", "MA", "Northeast", 2012, 24100],
  ["Hartford", "CT", "Northeast", 2012, 16400],
  ["Columbus", "OH", "Midwest", 2013, 20700],
  ["Cincinnati", "OH", "Midwest", 2013, 19600],
  ["Indianapolis", "IN", "Midwest", 2014, 21300],
  ["Kansas City", "MO", "Midwest", 2014, 22900],
  ["Omaha", "NE", "Midwest", 2015, 18800],
  ["Asheville", "NC", "South", 2015, 15700],
  ["Charlotte", "NC", "South", 2016, 22200],
  ["Nashville", "TN", "South", 2016, 23400],
  ["Chattanooga", "TN", "South", 2017, 16100],
  ["Atlanta", "GA", "South", 2017, 26200],
  ["Austin", "TX", "South", 2018, 24800],
  ["Albuquerque", "NM", "West", 2018, 17600],
  ["Flagstaff", "AZ", "West", 2019, 14300],
  ["Bend", "OR", "West", 2019, 15900],
  ["Richmond", "VA", "South", 2020, 18500],
  ["Lexington", "KY", "South", 2021, 16800],
  ["Sacramento", "CA", "West", 2021, 22600],
  ["Knoxville", "TN", "South", 2022, 17300],
  ["Reno", "NV", "West", 2022, 18900],
  ["Rochester", "NY", "Northeast", 2022, 16600],
  ["Sioux Falls", "SD", "Midwest", 2022, 15500],
  ["Raleigh", "NC", "South", 2023, 21100],
  ["Fort Collins", "CO", "West", 2023, 17700],
  ["Louisville", "KY", "South", 2023, 19300],
  ["Syracuse", "NY", "Northeast", 2023, 16200],
  ["Bozeman", "MT", "West", 2023, 14900],
  ["Greenville", "SC", "South", 2024, 17800],
  ["Tulsa", "OK", "South", 2024, 18600],
  ["Ithaca", "NY", "Northeast", 2024, 12900],
  ["Lincoln", "NE", "Midwest", 2024, 16300],
  ["Durango", "CO", "West", 2025, 13800],
  ["Savannah", "GA", "South", 2025, 17100],
  ["Traverse City", "MI", "Midwest", 2025, 14400],
  ["Provo", "UT", "West", 2025, 16500],
  ["Huntsville", "AL", "South", 2025, 18100],
  ["Cedar Rapids", "IA", "Midwest", 2025, 15800],
];

function regionTable(): Block {
  const quarterTotals = [0, 1, 2, 3].map((q) => sum(regionRevenue.map(([, values]) => values[q] ?? 0)));
  const rows = regionRevenue.map(([region, values]) => [region, ...values.map(n), n(sum(values))]);
  rows.push(["Total", ...quarterTotals.map(n), n(sum(quarterTotals))]);
  const columns: Column[] = [
    { header: "Region", width: 110 },
    ...["Q1 2025", "Q2 2025", "Q3 2025", "Q4 2025", "FY 2025"].map((header) => ({
      header,
      width: 70,
      align: "right" as const,
    })),
  ];
  return { kind: "table", columns, rows, boldLastRow: true };
}

function headcountTable(): Block {
  const rows = headcount.map(([dept, before, after]) => [dept, n(before), n(after), `+${after - before}`]);
  const before = sum(headcount.map(([, b]) => b));
  const after = sum(headcount.map(([, , a]) => a));
  rows.push(["Total", n(before), n(after), `+${after - before}`]);
  return {
    kind: "table",
    columns: [
      { header: "Department", width: 190 },
      { header: "Dec 31, 2024", width: 90, align: "right" },
      { header: "Dec 31, 2025", width: 90, align: "right" },
      { header: "Change", width: 70, align: "right" },
    ],
    rows,
    boldLastRow: true,
  };
}

function categoryTable(): Block {
  const total = sum(categorySales.map(([, value]) => value));
  const rows = categorySales.map(([category, value, growth]) => [
    category,
    n(value),
    `${((value / total) * 100).toFixed(1)}%`,
    growth,
  ]);
  rows.push(["Total", n(total), "100.0%", "8.4%"]);
  return {
    kind: "table",
    columns: [
      { header: "Category", width: 180 },
      { header: "Net sales ($000)", width: 100, align: "right" },
      { header: "% of total", width: 80, align: "right" },
      { header: "YoY growth", width: 80, align: "right" },
    ],
    rows,
    boldLastRow: true,
  };
}

function capexTable(): Block {
  const rows = capex.map(([item, value]) => [item, n(value)]);
  rows.push(["Total capital expenditures", n(sum(capex.map(([, value]) => value)))]);
  return {
    kind: "table",
    columns: [
      { header: "Category", width: 260 },
      { header: "2025 ($000)", width: 100, align: "right" },
    ],
    rows,
    boldLastRow: true,
  };
}

const storeColumns: Column[] = [
  { header: "Store #", width: 55, align: "right" },
  { header: "City", width: 120 },
  { header: "State", width: 50 },
  { header: "Region", width: 80 },
  { header: "Opened", width: 60, align: "right" },
  { header: "Square feet", width: 85, align: "right" },
];

function storePage(from: number, to: number, title: string): Block[] {
  const rows = stores
    .slice(from, to)
    .map(([city, state, region, opened, sqft], i) => [String(from + i + 1), city, state, region, String(opened), n(sqft)]);
  return [h(title), { kind: "table", columns: storeColumns, rows }];
}

export const northwindReport: PdfSpec = {
  title: "Northwind Outfitters Co. Annual Report 2025",
  footer: "Northwind Outfitters Co. - Annual Report 2025",
  pages: [
    [
      { kind: "gap", size: 160 },
      { kind: "title", text: "Northwind Outfitters Co." },
      { kind: "subtitle", text: "Annual Report 2025" },
      { kind: "subtitle", text: "Fiscal year ended December 31, 2025" },
      { kind: "gap", size: 40 },
      p("Outdoor gear and apparel for every trail, river and summit since 1998."),
    ],
    [
      h("Letter from the Chief Executive Officer"),
      p("Dear fellow shareholders,"),
      p(
        "2025 was the strongest year in Northwind's history. Net revenue reached $412.6 million, an increase of 8.4% over 2024, and net income grew to $31.2 million. Every one of our five sales channels grew, and our gross margin improved to 42.5% as we sold more of our own product lines and cleared less end-of-season inventory at a discount.",
      ),
      p(
        "We opened six new stores during the year, ending 2025 with 60 stores across 36 states. Our newest locations in Durango, Savannah, Traverse City, Provo, Huntsville and Cedar Rapids all opened on schedule and on budget.",
      ),
      p(
        "Online sales grew faster than any store region. We relaunched our mobile app in April, and by December 38% of online orders were placed through it. We also expanded ship-from-store to all 60 locations, which cut average delivery time to 2.6 days.",
      ),
      p(
        "Our people made this possible. We ended the year with 4,625 employees, and we invested more than ever in training and in pay for store teams.",
      ),
      p(
        "In 2026 we will open our second distribution center, continue to remodel older stores, and keep our promise to reach net zero emissions by 2040.",
      ),
      p("Thank you for your continued trust."),
      p("Priya Ramanathan, President and Chief Executive Officer"),
    ],
    [
      h("Company Overview"),
      p(
        "Northwind Outfitters Co. designs and sells outdoor gear, footwear and apparel through specialty stores and online. The company was founded in 1998 in Duluth, Minnesota, by the climbing guides Arne and Lisbeth Halvorsen, and is headquartered in Minneapolis, Minnesota.",
      ),
      p(
        "About 41% of net sales come from Northwind's own brands, including Ridgeback footwear and the Lakeshore apparel line. The rest comes from third-party brands sold under wholesale agreements.",
      ),
      h("Contents"),
      {
        kind: "table",
        columns: [
          { header: "Section", width: 300 },
          { header: "Page", width: 60, align: "right" },
        ],
        rows: [
          ["Financial highlights", "4"],
          ["Quarterly revenue by region", "5"],
          ["Regional performance", "6"],
          ["Net sales by product category", "7"],
          ["Headcount by department", "8"],
          ["People and culture", "9"],
          ["Store locations", "10"],
          ["Capital expenditures and distribution", "13"],
          ["Sustainability", "14"],
          ["Risk factors", "15"],
          ["Five-year summary", "16"],
          ["Leadership", "17"],
          ["Shareholder information", "18"],
        ],
      },
    ],
    [
      h("Financial Highlights"),
      p("Dollar amounts in millions, except per-share data. Fiscal years end December 31."),
      {
        kind: "table",
        columns: [
          { header: "Measure", width: 220 },
          { header: "2024", width: 90, align: "right" },
          { header: "2025", width: 90, align: "right" },
        ],
        rows: [
          ["Net revenue", "$380.6", "$412.6"],
          ["Gross margin", "41.8%", "42.5%"],
          ["Operating income", "$37.9", "$44.3"],
          ["Net income", "$26.7", "$31.2"],
          ["Diluted earnings per share", "$1.62", "$1.89"],
          ["Cash and equivalents at year end", "$58.3", "$71.4"],
          ["Long-term debt", "$45.0", "$40.0"],
          ["Stores at year end", "54", "60"],
          ["Employees at year end", "4,222", "4,625"],
        ],
      },
      p(
        "Operating income rose 16.9% to $44.3 million. Operating margin improved from 10.0% to 10.7%, mainly because store occupancy costs grew more slowly than sales.",
      ),
      p(
        "The company repaid $5.0 million of its term loan during the year and has no borrowings under its $60 million revolving credit facility.",
      ),
    ],
    [
      h("Quarterly Revenue by Region"),
      p("Net revenue in thousands of US dollars. Online includes the website and mobile app."),
      regionTable(),
      p(
        "The fourth quarter is our largest because of holiday and winter-season demand. In 2025 the fourth quarter accounted for 31.5% of annual revenue, compared with 32.1% in 2024.",
      ),
      p(
        "Revenue for stores that opened during 2025 is included in the region where the store is located from its opening date.",
      ),
    ],
    [
      h("Regional Performance"),
      p(
        "Northeast remained our largest region, with full-year revenue of $101.9 million, up 5.2% from 2024. Growth came mainly from the Boston and Pittsburgh stores and from the remodeled Albany store.",
      ),
      p(
        "The West was our fastest-growing store region, with revenue up 12.6% to $97.4 million. The new Durango and Provo stores added $3.1 million in their first months of trading, and comparable store sales in Colorado rose 9.8%.",
      ),
      p(
        "Midwest revenue rose 6.1% to $86.8 million. The Midwest is where Northwind began, and it has the most stores of any region. Cedar Rapids and Traverse City opened in the second half of the year.",
      ),
      p(
        "South revenue grew 7.7% to $72.4 million. Savannah and Huntsville opened in the third quarter. Austin was the highest-grossing store in the region for the third year running.",
      ),
      p(
        "Online revenue increased 15.1% to $54.1 million and reached 13.1% of total revenue. Return rates for online orders fell from 14.8% to 12.9% after we added fit guides to every footwear product page.",
      ),
      p(
        "Comparable store sales, which include stores open for at least 13 full months, increased 4.6% for the year.",
      ),
    ],
    [
      h("Net Sales by Product Category"),
      p("Fiscal 2025, in thousands of US dollars. Growth is compared with fiscal 2024."),
      categoryTable(),
      p(
        "Water Sports was our fastest-growing category, driven by paddleboards and the new Lakeshore drysuit range. Winter Sports declined because of low snowfall in the Midwest during the first quarter.",
      ),
      p(
        "Footwear remained the largest category for the fourth consecutive year. Ridgeback trail shoes alone made up 31% of footwear sales.",
      ),
    ],
    [
      h("Headcount by Department"),
      p("Employees at year end, including full-time and part-time staff."),
      headcountTable(),
      p(
        "Part-time employees made up 46% of Retail Operations headcount at December 31, 2025. Seasonal employees hired for the holiday period are not included in these figures.",
      ),
      p(
        "Technology headcount grew the fastest in percentage terms, as we brought mobile app development and data engineering in house.",
      ),
    ],
    [
      h("People and Culture"),
      p(
        "Voluntary employee turnover fell to 18.2% in 2025 from 21.7% in 2024. In stores, turnover fell to 24.5%, the lowest level since 2019.",
      ),
      p(
        "Each employee received an average of 26 hours of training during the year. Every new store employee completes a 12-hour product knowledge course before working on the sales floor.",
      ),
      p(
        "In March 2025 we raised the starting wage for store associates to $18.50 per hour in every location.",
      ),
      p(
        "Our annual engagement survey had a response rate of 87%, and 79% of employees said they would recommend Northwind as a place to work.",
      ),
      p(
        "Women held 48% of store manager roles and 42% of director-level and above roles at the end of 2025.",
      ),
    ],
    storePage(0, 20, "Store Locations"),
    storePage(20, 40, "Store Locations (continued)"),
    [
      ...storePage(40, 60, "Store Locations (continued)"),
      p(
        "Northwind closed no stores in 2025. All stores are leased. Square footage is gross selling area at December 31, 2025.",
      ),
    ],
    [
      h("Capital Expenditures"),
      capexTable(),
      h("Distribution"),
      p(
        "Our main distribution center in Plymouth, Minnesota, ships to every store and handles most online orders. In 2025 we installed an automated sortation system there, which increased peak capacity by 35%.",
      ),
      p(
        "Construction of a second distribution center in Rockford, Illinois, began in May 2025. The 410,000 square foot facility is expected to open in the third quarter of 2026 and will serve stores in the South and the eastern Midwest.",
      ),
      p("Average cost to fulfill an online order fell to $9.42 in 2025 from $10.15 in 2024."),
    ],
    [
      h("Sustainability"),
      p(
        "Northwind's combined Scope 1 and Scope 2 greenhouse gas emissions were 18,640 metric tons of CO2 equivalent in 2025, down 11% from 2024.",
      ),
      p(
        "By the end of 2025, 64% of our stores were powered by renewable electricity through utility green tariffs and power purchase agreements.",
      ),
      p("We diverted 72% of operational waste from landfill through recycling and composting programs."),
      p(
        "Our target is net zero emissions across our own operations by 2040, with an interim target of a 50% reduction in Scope 1 and Scope 2 emissions by 2030 compared with 2021.",
      ),
      p(
        "Our gear repair program fixed 14,300 items in 2025, and our trade-in program resold 9,850 used items.",
      ),
    ],
    [
      h("Risk Factors"),
      p(
        "Weather. Demand for seasonal products depends on weather. A warm winter or a wet summer can reduce sales of winter sports and camping products and leave us with excess inventory.",
      ),
      p(
        "Supply chain. About 70% of our own-brand products are made by suppliers in Vietnam and Indonesia. Port delays, tariffs or supplier disruption could raise costs or delay deliveries.",
      ),
      p(
        "Competition. We compete with national sporting goods chains, specialty outdoor retailers and online marketplaces, many of which have greater resources than we do.",
      ),
      p(
        "Technology and data. We rely on our e-commerce platform and store systems. A cyberattack or prolonged outage could disrupt sales and expose customer data.",
      ),
      p(
        "Labor. Rising wages and a tight labor market for store and warehouse staff could increase our costs.",
      ),
    ],
    [
      h("Five-Year Summary"),
      {
        kind: "table",
        columns: [
          { header: "Measure", width: 150 },
          ...["2021", "2022", "2023", "2024", "2025"].map((header) => ({
            header,
            width: 62,
            align: "right" as const,
          })),
        ],
        rows: [
          ["Net revenue ($M)", "301.4", "333.9", "356.2", "380.6", "412.6"],
          ["Net income ($M)", "18.9", "22.4", "24.1", "26.7", "31.2"],
          ["Diluted EPS ($)", "1.15", "1.36", "1.47", "1.62", "1.89"],
          ["Stores at year end", "41", "45", "50", "54", "60"],
          ["Employees at year end", "3,380", "3,655", "3,940", "4,222", "4,625"],
          ["Online share of revenue", "9.8%", "10.9%", "11.6%", "12.3%", "13.1%"],
        ],
      },
      p("Figures for 2021 to 2023 are as previously reported and have not been restated."),
    ],
    [
      h("Leadership"),
      {
        kind: "table",
        columns: [
          { header: "Name", width: 170 },
          { header: "Role", width: 270 },
        ],
        rows: [
          ["Margaret Lindqvist", "Chair of the Board"],
          ["Priya Ramanathan", "President and Chief Executive Officer"],
          ["Thomas Achterberg", "Chief Financial Officer"],
          ["Elena Vasquez-Moore", "Chief Operating Officer"],
          ["Kwame Mensah", "Chief Digital Officer"],
          ["Rosalind Okafor", "Chief People Officer"],
          ["Jonah Feldkamp", "Senior Vice President, Merchandising"],
        ],
      },
      p(
        "The Board of Directors has nine members, seven of whom are independent. The Audit Committee is chaired by Samuel Brightman.",
      ),
    ],
    [
      h("Shareholder Information"),
      p(
        "Annual meeting. The 2026 annual meeting of shareholders will be held on May 14, 2026, at 10:00 a.m. Central Time at the Northwind headquarters, 800 Nicollet Mall, Minneapolis, Minnesota.",
      ),
      p(
        "Dividends. In November 2025 the Board raised the quarterly cash dividend to $0.42 per share, from $0.38 per share.",
      ),
      p("Share repurchases. The company repurchased 410,000 shares for $12.3 million during 2025."),
      p("Independent auditors. Halvorsen and Pike LLP, Minneapolis, Minnesota."),
      p("Investor relations. investors@northwind-outfitters.example"),
    ],
  ],
};
