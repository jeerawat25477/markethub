import { expect, test } from "bun:test";
import { formatArea } from "./address";

const silom = {
  subdistrictId: 100402,
  postalCode: "10500",
  subdistrict: { th: "สีลม", en: "Si Lom" },
  subdistrictPrefix: { th: "แขวง", en: "Khwaeng" },
  district: { th: "บางรัก", en: "Bang Rak" },
  districtPrefix: { th: "เขต", en: "Khet" },
  province: { th: "กรุงเทพมหานคร", en: "Bangkok" },
};

test("formats Bangkok and provincial areas", () => {
  expect(formatArea(silom, "th")).toBe("แขวงสีลม เขตบางรัก กรุงเทพมหานคร 10500");
  expect(formatArea(silom, "en")).toBe("Si Lom, Bang Rak, Bangkok 10500");
  const cm = { ...silom, subdistrictPrefix: { th: "ตำบล", en: "Tambon" }, districtPrefix: { th: "อำเภอ", en: "Amphoe" }, subdistrict: { th: "ศรีภูมิ", en: "Si Phum" }, district: { th: "เมืองเชียงใหม่", en: "Mueang Chiang Mai" }, province: { th: "เชียงใหม่", en: "Chiang Mai" }, postalCode: "50200" };
  expect(formatArea(cm, "th")).toBe("ตำบลศรีภูมิ อำเภอเมืองเชียงใหม่ จังหวัดเชียงใหม่ 50200");
});
