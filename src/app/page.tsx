import { AppShell } from "@/components/AppShell";
import { KnowledgeGraph } from "@/components/KnowledgeGraph";

export default function HomePage() {
  return (
    <AppShell immersive>
      <KnowledgeGraph />
    </AppShell>
  );
}
