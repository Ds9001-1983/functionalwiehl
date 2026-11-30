import type { Metadata } from "next";
import { Wand } from "@/components/charity/wand";

export const metadata: Metadata = {
  title: "Live-Stand Charity-Challenge | Functional Wiehl",
};

/** LED-Wand im Studio (OptiSigns, Website-App). Öffentlich, nur lesend, nirgends verlinkt. */
export default function CharityWandSeite() {
  return <Wand />;
}
