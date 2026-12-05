import type { Metadata } from "next";
import LegalPage from "../_components/LegalPage";

export const metadata: Metadata = { title: "Điều khoản sử dụng · ZhaoXi", description: "ZhaoXi terms of use." };

export default function TermsPage() {
  return <LegalPage doc="terms" />;
}
