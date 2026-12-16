import type { Metadata } from "next";
import { BlankFrame } from "@/components/frame/blank-frame";

export const metadata: Metadata = { title: "BlankFrame demo" };

export default function Demo() {
  return <BlankFrame />;
}
