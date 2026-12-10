/**
 * Brand settings in one place: rename the marketplace, swap the logo or change
 * company details here. Colours live as design tokens in apps/web/src/app/globals.css (web) and the email templates (api).
 * Company details below are sample data for the exercise.
 */
export const brand = {
  name: "MarketHub",
  logo: { primary: "Market", accent: "Hub" },
  defaultCurrency: "THB",
  company: {
    legalName: "MarketHub Co., Ltd. (sample)",
    address: "123 Example Road, Bangkok 10110",
    email: "support@markethub.test",
    phone: "02-000-0000",
  },
} as const;
