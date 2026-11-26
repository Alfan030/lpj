import { PageTransition } from "@/components/layout/PageTransition";
import { ReactNode } from "react";

export default function DashboardTemplate({ children }: { children: ReactNode }) {
  return <PageTransition>{children}</PageTransition>;
}
