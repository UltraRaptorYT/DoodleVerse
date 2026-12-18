import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "DoodleVerse — Draw something. Give it life.",
  description: "Draw a character and watch it come alive in your event's shared town.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
