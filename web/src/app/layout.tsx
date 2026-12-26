import type { ReactNode } from "react";

export const metadata = { title: "Pongo — Confidential Bug Bounty", description: "Private bug bounty payouts on BNB Chain with Hinkal" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body style={{ fontFamily: "system-ui, sans-serif", margin: 24 }}>{children}</body>
    </html>
  );
}
