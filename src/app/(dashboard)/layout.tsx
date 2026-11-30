import { Sidebar } from "@/components/layout/Sidebar";
import { TopHeader } from "@/components/layout/TopHeader";
import { FloatingAiAssistant } from "@/components/FloatingAiAssistant";

export default function DashboardLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <div className="flex min-h-screen w-full bg-background text-foreground">
      <Sidebar />
      <div className="flex-1 flex flex-col min-h-screen min-w-0">
        <TopHeader />
        <main id="main-content" tabIndex={-1} className="flex-1 p-4 sm:p-6 lg:p-8 w-full outline-none">
          {children}
        </main>
        <footer className="border-t border-border px-4 sm:px-6 lg:px-8 py-4 text-xs text-muted-foreground flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2">
          <span>PT Lontar Pratama Jaya &bull; Sistem Operasional &amp; Akuntansi</span>
          <span>Jl. Candi Lontar Tengah XII / 22 Blok 43-J, Surabaya</span>
        </footer>
      </div>
      <FloatingAiAssistant />
    </div>
  );
}
