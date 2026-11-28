// The editor window (docs/p6-mockups/1-layout.html): granular patches on the left, the top strip, samples and the
// granular panel in the middle, the meter on the right. Laid out at a fixed design width and zoomed to fit.

import { useEffect, useState } from "react";
import { useP6Link, useStored } from "../link/useP6Link";
import { Meter } from "../meter/Meter";
import { useMeterAudio } from "../meter/useMeterAudio";
import { Samples } from "../samples/Samples";
import { useSamples } from "../samples/useSamples";
import { setZoom } from "../ui/zoom";
import { Granular } from "./Granular";
import { PatchPanel } from "./PatchPanel";
import { TopStrip } from "./TopStrip";
import { useGranular } from "./useGranular";

const DESIGN_WIDTH = 1952;

function useFitZoom() {
  const [zoom, set] = useState(1);
  useEffect(() => {
    const fit = () => {
      const z = Math.min(1.25, window.innerWidth / DESIGN_WIDTH);
      setZoom(z);
      set(z);
    };
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, []);
  return zoom;
}

export function Editor() {
  const zoom = useFitZoom();
  const link = useP6Link();
  const granular = useGranular(link);
  const samples = useSamples();
  const [audioName, setAudioName] = useStored("p6.audioIn", "");
  const audio = useMeterAudio(audioName);
  return (
    <div className="app" style={{ zoom }}>
      <PatchPanel g={granular} />
      <main className="main">
        <TopStrip link={link} audio={audio} audioName={audioName} setAudioName={setAudioName} drive={samples.drive} />
        <Samples s={samples} />
        <Granular g={granular} />
      </main>
      <Meter audio={audio} />
    </div>
  );
}
