// Settings for the first organization, used once by the /setup page.
// The Admin's email and password are typed on /setup, never stored in code.

export const FIRST_ORG = {
  org: {
    name: "Salt Lake Mahjong Club",
    slug: "slmc",
    timezone: "America/Denver",
    season_ends_on: "2027-06-30", // phones stay signed in until this date
  },
  theme: {
    primary: "#4E6148", // sage
    secondary: "#5E6C8F", // slate
    accent: "#1C2333", // navy
    background: "#F7F5EE", // cream
    text: "#1C2333",
    alert: "#8A2E2E", // red
    heading_font: "Fraunces",
    body_font: "Montserrat",
    logo_url: null,
    header_style: "striped" as const,
  },
};
