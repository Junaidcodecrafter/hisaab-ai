import "@fontsource/cormorant-garamond/500.css";
import "@fontsource/cormorant-garamond/600.css";
import "@fontsource/cormorant-garamond/700.css";
import "@fontsource/plus-jakarta-sans/400.css";
import "@fontsource/plus-jakarta-sans/500.css";
import "@fontsource/plus-jakarta-sans/600.css";
import "@fontsource/plus-jakarta-sans/700.css";
import "@fontsource/plus-jakarta-sans/800.css";
import "@fontsource/gulzar/arabic-400.css";
import "./globals.css";

export const metadata = {
  title: "Hisaab — know what your shaadi costs, today",
  description:
    "An AI agent that prices a Pakistani wedding live from the web with Olostep, a source link for every rupee, plus a kharcha ledger and salami register.",
};

export const metadataBase = new URL(process.env.NEXT_PUBLIC_SITE_URL || "https://hisaab-ai-deploy.vercel.app");
metadata.openGraph = { title: "Hisaab: know what your shaadi costs, today", description: "Live Pakistani wedding prices from the web, a source link on every line, plus kharcha and salami ledgers.", type: "website", siteName: "Hisaab" };
metadata.twitter = { card: "summary", title: "Hisaab: know what your shaadi costs, today", description: "Live Pakistani wedding prices from the web, with sources." };

export const viewport = { width: "device-width", initialScale: 1, themeColor: "#8E1B3A" };

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
