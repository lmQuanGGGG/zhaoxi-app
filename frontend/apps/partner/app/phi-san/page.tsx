import { Suspense } from "react";
import PlatformFeeScreen from "./PlatformFeeScreen";

export default function PlatformFeePage() {
  return <Suspense fallback={null}><PlatformFeeScreen /></Suspense>;
}
