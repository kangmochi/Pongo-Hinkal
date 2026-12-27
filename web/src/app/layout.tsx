import type { ReactNode } from "react";
import { Geist_Mono, Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";
import { PongoProvider } from "@/components/PongoProvider";
import { Nav } from "@/components/Nav";
import { Footer } from "@/components/Footer";

const sans = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["300", "400", "500", "600", "700"],
  variable: "--font-sans",
  display: "swap",
});
const mono = Geist_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-mono",
  display: "swap",
});

export const metadata = {
  title: "Pongo — Confidential Bug Bounty on BNB Chain",
  description: "Break things. Get paid. Leak nothing. Confidential Web3 bug bounty & security payouts on BNB Smart Chain, powered by Hinkal.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${sans.variable} ${mono.variable} dark`}>
      <body className="font-body text-loud antialiased bg-obsidian min-h-screen relative overflow-x-hidden">
        <div className="ambient-glow" aria-hidden="true" />
        <PongoProvider>
          <div className="relative z-10 flex min-h-screen flex-col">
            <Nav />
            <main className="flex-1 pt-[88px]">{children}</main>
            <Footer />
          </div>
        </PongoProvider>
      </body>
    </html>
  );
}
