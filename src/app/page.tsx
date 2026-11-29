import QrGenerator from "@/components/QrGenerator";
import StudioNav from "@/components/StudioNav";

export default function Page() {
  return (
    <main className="mx-auto max-w-6xl p-4 sm:p-6 lg:p-10">
      <StudioNav />
      <QrGenerator />
    </main>
  );
}
