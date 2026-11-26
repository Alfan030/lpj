export default function CetakLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="bg-background min-h-screen w-full">
      {children}
    </div>
  );
}
