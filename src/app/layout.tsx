import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'vKeiba — Virtual Paddock & Parimutuel Wagering',
  description: 'Place virtual bets on live horse racing paddocks with exactas, trifectas, and real-time club leaderboards.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body className="bg-zinc-950 text-zinc-100 antialiased selection:bg-emerald-500 selection:text-black">
        {children}
      </body>
    </html>
  );
}
