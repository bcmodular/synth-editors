// The editor window: the sidebar, the top strip and the sections, at a fixed design size zoomed to fit.
import { useState } from "react";
import { currentTone } from "../core/session";
import { useLibrary } from "../link/useLibrary";
import { useS1Link } from "../link/useS1Link";
import { useFitZoom } from "../ui/useFitZoom";
import { Panels } from "./Panels";
import { Settings } from "./Settings";
import { Sidebar } from "./Sidebar";
import { TopStrip } from "./TopStrip";
import { useSession } from "./useSession";

export function Editor() {
  const link = useS1Link();
  const library = useLibrary();
  const { session, select, tempo } = useSession(link, library);
  const [settings, setSettings] = useState(false);
  const [root, setRoot] = useState<HTMLDivElement | null>(null);
  useFitZoom(root);
  const backup = session.current === null ? undefined : session.backup[session.current]?.values;
  return (
    <div className="app" ref={setRoot}>
      <Sidebar session={session} library={library} onSelect={select} />
      <main className="main">
        <TopStrip link={link} library={library} tempo={tempo} onSettings={() => setSettings(true)} />
        <Panels tone={currentTone(session)} backup={backup} />
      </main>
      {settings && <Settings link={link} onClose={() => setSettings(false)} />}
    </div>
  );
}
