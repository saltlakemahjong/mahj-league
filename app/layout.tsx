import type { ReactNode } from "react";
import "./globals.css";
import { L } from "@/lib/labels";

export const metadata = { title: L.product };
export const viewport = { width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        {children}
      </body>
    </html>
  );
}
