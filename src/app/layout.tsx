import type { Metadata, Viewport } from "next";
import { BrainProvider } from "@/components/BrainProvider";
import "./globals.css";

export const metadata: Metadata = {
  title: "Brain Studio — Private GitHub Second Brain",
  description:
    "Visual knowledge graph, project board, and Markdown studio backed by your private GitHub repository.",
};

export const viewport: Viewport = {
  colorScheme: "light dark",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">
        <BrainProvider>{children}</BrainProvider>
      </body>
    </html>
  );
}
