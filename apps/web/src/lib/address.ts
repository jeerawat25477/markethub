import type { GeoArea } from "@repo/contracts";

const BANGKOK = "กรุงเทพมหานคร";

/**
 * One-line area as Thai Post expects it:
 * th "แขวงสีลม เขตบางรัก กรุงเทพมหานคร 10500" / "ตำบลบ้านใหม่ อำเภอเมือง จังหวัดเชียงใหม่ 50000"
 * en "Si Lom, Bang Rak, Bangkok 10500"
 */
export function formatArea(area: GeoArea, locale: string): string {
  if (locale === "en") return `${area.subdistrict.en}, ${area.district.en}, ${area.province.en} ${area.postalCode}`;
  const province = area.province.th === BANGKOK ? area.province.th : `จังหวัด${area.province.th}`;
  return `${area.subdistrictPrefix.th}${area.subdistrict.th} ${area.districtPrefix.th}${area.district.th} ${province} ${area.postalCode}`;
}
