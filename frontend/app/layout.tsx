import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "RunbookDrift | Hindsight-Powered Incident Response",
  description:
    "Read-only human-in-the-loop SRE Incident Response Agent powered by Vectorize Hindsight memory.",
};

export const viewport: Viewport = {
  colorScheme: "light dark",
  themeColor: "#e6ecef",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-dvh antialiased">{children}</body>
    </html>
  );
}
