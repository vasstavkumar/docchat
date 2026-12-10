import type { Metadata } from "next";
import { Workspace } from "@/components/workspace/Workspace";

export const metadata: Metadata = { title: "DocChat" };

export default function AppPage() {
  return <Workspace />;
}
