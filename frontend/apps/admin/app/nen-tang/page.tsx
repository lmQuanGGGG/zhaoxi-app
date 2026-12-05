import { redirect } from "next/navigation";

// The old "platform" screen ran on demo restaurants kept in the browser. Its QR code
// (/qr/nen-tang) and bookmarks now open the admin home, which reads live data.
export default function LegacyPlatformPage() {
  redirect("/");
}
