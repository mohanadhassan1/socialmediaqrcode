import type { Metadata } from "next";
import ArtisticQrStudio from "@/components/ArtisticQrStudio";
import StudioNav from "@/components/StudioNav";

export const metadata: Metadata = {
  title: "Artistic QR Code",
  description: "Blend your logo or image into a scannable QR code.",
};

export default function ArtisticPage() {
  return (
    <main className="mx-auto max-w-6xl p-4 sm:p-6 lg:p-10">
      <StudioNav />
      <ArtisticQrStudio />
    </main>
  );
}
