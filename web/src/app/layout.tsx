import type { ReactNode } from "react";
import { Crimson_Pro, Gloock, IBM_Plex_Mono, Work_Sans } from "next/font/google";
import "./globals.css";
import { PongoProvider } from "@/components/PongoProvider";
import { Nav } from "@/components/Nav";
import { Footer } from "@/components/Footer";
import { KyotoEffects } from "@/components/KyotoEffects";

const gloock = Gloock({
  subsets: ["latin"],
  weight: ["400"],
  variable: "--font-gloock",
  display: "swap",
});
const crimson = Crimson_Pro({
  subsets: ["latin"],
  weight: ["400", "500"],
  style: ["normal", "italic"],
  variable: "--font-crimson",
  display: "swap",
});
const workSans = Work_Sans({
  subsets: ["latin"],
  weight: ["300", "400", "500", "600"],
  variable: "--font-work-sans",
  display: "swap",
});
const ibmMono = IBM_Plex_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-ibm-mono",
  display: "swap",
});

export const metadata = {
  title: "Pongo — Confidential Bug Bounty on BNB Chain",
  description: "Break things. Get paid. Leak nothing. Confidential Web3 bug bounty & security payouts on BNB Smart Chain, powered by Hinkal.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${gloock.variable} ${crimson.variable} ${workSans.variable} ${ibmMono.variable} dark`}>
      <body className="antialiased min-h-screen relative overflow-x-hidden">
        <KyotoEffects />
        <PongoProvider>
          <div className="relative z-10 flex min-h-screen flex-col">
            <Nav />
            <main className="flex-1">{children}</main>
            <Footer />
          </div>
        </PongoProvider>
      </body>
    </html>
  );
}
