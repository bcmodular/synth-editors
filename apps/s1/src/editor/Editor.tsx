// The editor window: the sidebar, the top strip and the sections, at a fixed design size zoomed to fit.
import { useState } from "react";
import { currentTone } from "../core/session";
import { useLibrary } from "../link/useLibrary";
import { useS1Link } from "../link/useS1Link";
import { useFitZoom } from "@synth-editors/ui";
import { EditContext } from "./controls";
import { Panels } from "./Panels";
import { Settings } from "./Settings";
import { Sidebar } from "./Sidebar";
import { TopStrip } from "./TopStrip";
import { useEditing } from "./useEditing";
import { useSession } from "./useSession";
import { useUndoKeys } from "@synth-editors/ui";

export function Editor() {
  const link = useS1Link();
  const library = useLibrary();
  const { session, setSession, select, tempo } = useSession(link, library);
  const editing = useEditing(link, session, setSession);
  useUndoKeys(editing);
  const [settings, setSettings] = useState(false);
  const [root, setRoot] = useState<HTMLDivElement | null>(null);
  useFitZoom(root);
  const backup = session.current === null ? undefined : session.backup[session.current]?.values;
  return (
    <div className="app" ref={setRoot}>
      <Sidebar session={session} library={library} editing={editing} onSelect={select} />
      <main className="main">
        <TopStrip link={link} library={library} tempo={tempo} onSettings={() => setSettings(true)} />
        <EditContext.Provider value={editing.edit}>
          <Panels tone={currentTone(session)} backup={backup} />
        </EditContext.Provider>
      </main>
      {settings && <Settings link={link} onClose={() => setSettings(false)} />}
    </div>
  );
}
