import { describe, expect, it } from "vitest";
import { checkedOf, formValues, listOf, valueOf } from "./form-values";

describe("formValues", () => {
  it("keeps text, groups repeated keys, drops passwords, files and action ids", () => {
    const fd = new FormData();
    fd.append("sellerName", "Nguyễn Văn A");
    fd.append("replacedParts", "Pin");
    fd.append("replacedParts", "Màn hình");
    fd.append("password", "bi-mat");
    fd.append("photo", new Blob(["x"]), "a.webp");
    fd.append("$ACTION_ID_abc", "");
    fd.append("consent", "on");

    const v = formValues(fd);
    expect(v).toEqual({ sellerName: "Nguyễn Văn A", replacedParts: ["Pin", "Màn hình"], consent: "on" });
    expect(valueOf(v, "sellerName")).toBe("Nguyễn Văn A");
    expect(listOf(v, "replacedParts")).toEqual(["Pin", "Màn hình"]);
    expect(checkedOf(v, "consent")).toBe(true);
    expect(checkedOf(v, "originPledged")).toBe(false);
    expect(checkedOf(undefined, "consent")).toBeUndefined();
  });
});
