import type { Metadata, Viewport } from "next";
import { Baloo_2, Mukta } from "next/font/google";
import { WakeDatabase } from "@/components/wake-database";
import "./globals.css";

const heading = Baloo_2({ variable: "--font-heading", subsets: ["latin"] });
const body = Mukta({ variable: "--font-body", subsets: ["latin", "latin-ext", "devanagari"], weight: ["400", "500", "600", "700"] });

export const metadata: Metadata = {
  title: { default: "Twiggy Genie", template: "%s · Twiggy Genie" },
  description: "Order food by chat. Genie respects your diet, allergens and budget, and never orders without your yes.",
};

export const viewport: Viewport = { themeColor: "#0f4a4f" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${heading.variable} ${body.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col font-sans">
        {children}
        <WakeDatabase />
      </body>
    </html>
  );
}
