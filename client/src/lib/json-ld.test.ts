import { describe, expect, it } from "vitest";
import { serializeJsonLd } from "./json-ld";

const LS = String.fromCharCode(0x2028);
const PS = String.fromCharCode(0x2029);

describe("serializeJsonLd", () => {
  it("không để lọt thẻ đóng script", () => {
    const name = "iPhone </script><script>alert(1)</script>";
    const out = serializeJsonLd({ name });
    expect(out).not.toContain("<");
    expect(JSON.parse(out)).toEqual({ name });
  });

  it("escape U+2028/U+2029 mà vẫn parse lại đúng", () => {
    const a = `x${LS}y${PS}z`;
    const out = serializeJsonLd({ a });
    expect(out).not.toContain(LS);
    expect(out).not.toContain(PS);
    expect(JSON.parse(out)).toEqual({ a });
  });
});
