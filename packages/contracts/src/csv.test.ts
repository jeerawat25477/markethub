import { describe, expect, test } from "bun:test";
import { bahtToSatang, parseCsv, toCsv } from "./csv";

describe("parseCsv", () => {
  test("plain rows, CRLF and LF", () => {
    expect(parseCsv("a,b\r\n1,2\n3,4")).toEqual([["a", "b"], ["1", "2"], ["3", "4"]]);
  });
  test("quoted commas, doubled quotes and line breaks", () => {
    expect(parseCsv('t,d\n"เสื้อ, สีแดง","เขาพูดว่า ""ดี""\nบรรทัดสอง"')).toEqual([
      ["t", "d"],
      ["เสื้อ, สีแดง", 'เขาพูดว่า "ดี"\nบรรทัดสอง'],
    ]);
  });
  test("BOM, blank lines and a trailing newline", () => {
    expect(parseCsv("﻿a,b\n\n1,2\n\n")).toEqual([["a", "b"], ["1", "2"]]);
  });
  test("empty fields are kept", () => {
    expect(parseCsv("a,,c\n,,")).toEqual([["a", "", "c"], ["", "", ""]]);
  });
});

describe("toCsv", () => {
  test("round-trips through parseCsv", () => {
    const rows = [["row", "message"], ["2", 'ราคา "ผิด", ลองใหม่'], ["3", "บรรทัด\nสอง"]];
    expect(parseCsv(toCsv(rows))).toEqual(rows);
  });
  test("neutralises formulas but not negative numbers", () => {
    expect(toCsv([["=HYPERLINK(1)", "-5", "@x"]])).toBe("﻿'=HYPERLINK(1),-5,'@x\r\n");
  });
});

describe("bahtToSatang", () => {
  test.each([
    ["199", 19900],
    ["199.5", 19950],
    ["1,299.05", 129905],
    ["฿0.99", 99],
    [" 42.10 ", 4210],
  ])("%s → %d", (input, satang) => expect(bahtToSatang(input)).toBe(satang));
  test.each(["", "abc", "1.999", "-5", "1e3", "12.3.4"])("rejects %p", (input) => expect(bahtToSatang(input)).toBeNull());
});
