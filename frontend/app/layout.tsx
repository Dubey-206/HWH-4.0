import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "RunbookDrift | Hindsight-Powered Incident Response",
  description:
    "Read-only human-in-the-loop SRE Incident Response Agent powered by Vectorize Hindsight memory.",
};

export const viewport: Viewport = {
  colorScheme: "dark",
  themeColor: "#080c12",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-dvh bg-[#080c12] text-slate-100 antialiased selection:bg-sky-500/30 selection:text-sky-100">
        {children}
      </body>
    </html>
  );
}
