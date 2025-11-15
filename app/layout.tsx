"use client";

import "./globals.css";
import { Inter } from "next/font/google";
import { useEffect, useState } from "react";

const inter = Inter({ subsets: ["latin"] });

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  return (
    <html lang="en">
      <body className={`${inter.className} bg-midnight text-white min-h-screen`}>
        <div className="relative min-h-screen bg-gradient-to-b from-slate-950 via-midnight to-slate-950">
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top,rgba(56,189,248,0.25),rgba(15,23,42,0.1)_45%,rgba(15,23,42,1)_75%)]" />
          <main className="relative mx-auto w-full max-w-5xl px-6 py-12 md:py-20">
            {mounted ? children : null}
          </main>
        </div>
      </body>
    </html>
  );
}
