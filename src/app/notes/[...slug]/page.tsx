import { AppShell } from "@/components/AppShell";
import { NoteEditor } from "@/components/NoteEditor";

export default async function NoteDetailPage({
  params,
}: {
  params: Promise<{ slug: string[] }>;
}) {
  const { slug } = await params;
  const notePath = slug.map(decodeURIComponent).join("/");
  return (
    <AppShell>
      <NoteEditor notePath={notePath} />
    </AppShell>
  );
}
