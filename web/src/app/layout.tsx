import type { ReactNode } from "react";
import { Archivo_Black, JetBrains_Mono, Space_Grotesk } from "next/font/google";
import "./globals.css";
import { PongoProvider } from "@/components/PongoProvider";
import { Nav } from "@/components/Nav";
import { Footer } from "@/components/Footer";

const archivo = Archivo_Black({ weight: "400", subsets: ["latin"], variable: "--font-archivo", display: "swap" });
const grotesk = Space_Grotesk({ subsets: ["latin"], variable: "--font-grotesk", display: "swap" });
const jetbrains = JetBrains_Mono({ subsets: ["latin"], variable: "--font-jetbrains", display: "swap" });

export const metadata = {
  title: "Pongo — Confidential Bug Bounty on BNB Chain",
  description: "Private bug bounty & security payouts on BNB Smart Chain, powered by Hinkal.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${archivo.variable} ${grotesk.variable} ${jetbrains.variable}`}>
      <body className="font-body text-ink antialiased">
        <PongoProvider>
          <div className="mx-auto max-w-[1240px] px-3 sm:px-5 pt-4 sm:pt-6">
            <div className="zcard overflow-hidden rounded-2xl! shadow-[6px_6px_0_#111]!">
              <Nav />
              <main>{children}</main>
              <Footer />
            </div>
            <p className="text-center font-mono text-[10px] tracking-[0.2em] uppercase text-ink/50 py-4">
              Pongo // Confidential Bug Bounty // BNB Chain 56 × Hinkal
            </p>
          </div>
        </PongoProvider>
      </body>
    </html>
  );
}
