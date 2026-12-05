import type { Metadata } from "next";
import LegalPage from "../_components/LegalPage";

export const metadata: Metadata = { title: "Chính sách bảo mật · ZhaoXi", description: "ZhaoXi privacy policy." };

export default function PrivacyPage() {
  return <LegalPage doc="privacy" />;
}
