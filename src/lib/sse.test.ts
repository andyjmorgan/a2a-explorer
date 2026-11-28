import { describe, expect, test } from "vitest";
import { readSse } from "./sse";

function body(chunks: string[]) {
  const enc = new TextEncoder();
  return new ReadableStream<Uint8Array>({
    start(controller) {
      for (const c of chunks) controller.enqueue(enc.encode(c));
      controller.close();
    },
  });
}

describe("readSse", () => {
  test("splits frames across chunks, skips comments, names events", async () => {
    const frames = [];
    for await (const f of readSse(body(['data: {"a":', '1}\n\n: ping\n\nevent: err', 'or\ndata: x\r\ndata: y\r\n\r\n', "event: done\ndata: {}"]))) frames.push(f);
    expect(frames).toEqual([
      { event: "message", data: '{"a":1}' },
      { event: "error", data: "x\ny" },
      { event: "done", data: "{}" },
    ]);
  });

  test("a field without a colon is ignored", async () => {
    const frames = [];
    for await (const f of readSse(body(["retry\ndata\n\n"]))) frames.push(f);
    expect(frames).toEqual([{ event: "message", data: "" }]);
  });
});
