import { App } from "@/components/App";
import { claudeEnabled } from "@/lib/server/claude";

export default function Home() {
  return <App claude={claudeEnabled()} />;
}
