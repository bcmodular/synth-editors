// One RQ1, and the bytes of the DT1 that answers it (same address, the size asked for), or undefined if none comes.

import { addrToInt, parseDt1, rq1, type Address } from "../core/sysex";
import type { JvLink } from "./useJvLink";

const REPLY_MS = 1000;

export type AskLink = Pick<JvLink, "send" | "subscribe" | "device">;

export interface Question {
  addr: Address;
  size: number;
  label: string;
}

export function ask(link: AskLink, { addr, size, label }: Question, waitMs = REPLY_MS): Promise<number[] | undefined> {
  const want = addrToInt(addr);
  return new Promise((resolve) => {
    const done = (data: number[] | undefined) => {
      clearTimeout(timer);
      off();
      resolve(data);
    };
    const off = link.subscribe((msg) => {
      const dt = parseDt1(msg);
      if (dt?.checksumOk && addrToInt(dt.addr) === want && dt.data.length === size) done(dt.data);
    });
    const timer = setTimeout(() => done(undefined), waitMs);
    link.send(rq1(addr, size, link.device), `RQ1 ${label}`);
  });
}
