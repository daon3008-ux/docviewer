// packages/rtf-viewer/src/parser.worker.ts
import init, { parse_rtf } from "./rtf_parser.js";
var worker = self;
worker.onmessage = async ({ data }) => {
  let result;
  try {
    await init({ module_or_path: data.wasmUrl });
    const model = JSON.parse(parse_rtf(new Uint8Array(data.bytes)));
    result = { ok: true, model };
  } catch (error) {
    result = { ok: false, message: error instanceof Error ? error.message : String(error) };
  }
  worker.postMessage(result);
};
//# sourceMappingURL=parser.worker.js.map
