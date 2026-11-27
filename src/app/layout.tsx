import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "TikTok Auto-Video Studio | Geração de Vídeos Verticais 9:16",
  description: "Crie vídeos virais para TikTok e Reels com narração de IA, legendas automáticas e fundos pré-salvos.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="pt-BR" className="dark">
      <body className="min-h-screen bg-[#07090e] text-slate-100 antialiased selection:bg-[#fe2c55] selection:text-white">
        {children}
      </body>
    </html>
  );
}
