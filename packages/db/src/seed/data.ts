/**
 * Development catalog. Every brand, store and product here is fictional sample
 * data for the exercise; images are generated placeholders (see images.ts).
 * Prices are in baht here and converted to satang by the seed.
 */

export type Shape = "shirt" | "device" | "house" | "bottle" | "ball" | "book";

export type SeedCategory = {
  slug: string;
  th: string;
  en: string;
  icon: string;
  hue: number;
  shape: Shape;
  children: { slug: string; th: string; en: string }[];
};

export const CATEGORIES: SeedCategory[] = [
  {
    slug: "fashion", th: "แฟชั่น", en: "Fashion", icon: "shirt", hue: 350, shape: "shirt",
    children: [
      { slug: "men-clothing", th: "เสื้อผ้าผู้ชาย", en: "Men's Clothing" },
      { slug: "women-clothing", th: "เสื้อผ้าผู้หญิง", en: "Women's Clothing" },
      { slug: "shoes", th: "รองเท้า", en: "Shoes" },
      { slug: "bags", th: "กระเป๋า", en: "Bags" },
    ],
  },
  {
    slug: "electronics", th: "อิเล็กทรอนิกส์", en: "Electronics", icon: "smartphone", hue: 215, shape: "device",
    children: [
      { slug: "phones", th: "มือถือและแท็บเล็ต", en: "Phones & Tablets" },
      { slug: "audio", th: "หูฟังและลำโพง", en: "Headphones & Speakers" },
      { slug: "computer-accessories", th: "อุปกรณ์คอมพิวเตอร์", en: "Computer Accessories" },
    ],
  },
  {
    slug: "home", th: "บ้านและครัว", en: "Home & Kitchen", icon: "house", hue: 30, shape: "house",
    children: [
      { slug: "kitchen", th: "เครื่องใช้ในครัว", en: "Kitchen" },
      { slug: "bedding", th: "ห้องนอน", en: "Bedding" },
      { slug: "decor", th: "ของแต่งบ้าน", en: "Home Decor" },
    ],
  },
  {
    slug: "beauty", th: "ความงาม", en: "Beauty", icon: "sparkles", hue: 320, shape: "bottle",
    children: [
      { slug: "skincare", th: "ดูแลผิว", en: "Skincare" },
      { slug: "makeup", th: "เครื่องสำอาง", en: "Makeup" },
      { slug: "haircare", th: "ดูแลเส้นผม", en: "Haircare" },
    ],
  },
  {
    slug: "sports", th: "กีฬาและกลางแจ้ง", en: "Sports & Outdoors", icon: "dumbbell", hue: 140, shape: "ball",
    children: [
      { slug: "fitness", th: "ฟิตเนส", en: "Fitness" },
      { slug: "running", th: "วิ่ง", en: "Running" },
      { slug: "camping", th: "แคมป์ปิ้ง", en: "Camping" },
    ],
  },
  {
    slug: "books", th: "หนังสือ", en: "Books", icon: "book-open", hue: 260, shape: "book",
    children: [
      { slug: "fiction", th: "นิยาย", en: "Fiction" },
      { slug: "business", th: "ธุรกิจและพัฒนาตนเอง", en: "Business & Self-help" },
      { slug: "kids", th: "หนังสือเด็ก", en: "Children's Books" },
    ],
  },
];

export const STORES = [
  { slug: "siam-style", name: "สยามสไตล์", description: "แฟชั่นและความงามคัดสรรสำหรับทุกวัน" },
  { slug: "gadget-hub", name: "แกดเจ็ตฮับ", description: "อุปกรณ์ไอทีและของใช้สำหรับคนแอคทีฟ" },
  { slug: "baan-suk", name: "บ้านสุข", description: "ของใช้ในบ้านและหนังสือดีราคาเป็นมิตร" },
] as const;
export type StoreSlug = (typeof STORES)[number]["slug"];

export const BRANDS = [
  "Siam Cotton", "UrbanThread", "StepUp", "Tote & Co", "Nova Mobile", "Pulse Audio", "KeyCraft",
  "KhruaMae", "Sabai Home", "Lumi Skin", "Bloom Beauty", "FitPro", "TrailMate", "Aksara Books",
] as const;
export type BrandName = (typeof BRANDS)[number];

export const ATTRIBUTES = [
  { code: "color", th: "สี", en: "Colour", axis: true },
  { code: "size", th: "ขนาด", en: "Size", axis: true },
  { code: "capacity", th: "ความจุ", en: "Capacity", axis: true },
  { code: "material", th: "วัสดุ", en: "Material", axis: false },
  { code: "weight", th: "น้ำหนัก", en: "Weight", axis: false },
  { code: "warranty", th: "การรับประกัน", en: "Warranty", axis: false },
  { code: "origin", th: "ประเทศผู้ผลิต", en: "Country of origin", axis: false },
  { code: "author", th: "ผู้เขียน", en: "Author", axis: false },
  { code: "pages", th: "จำนวนหน้า", en: "Pages", axis: false },
] as const;
export type AttributeCode = (typeof ATTRIBUTES)[number]["code"];

/** Swatch colours for generated images, keyed by the Thai colour names used in variants. */
export const COLOR_HEX: Record<string, string> = {
  แดง: "#dc2626", ดำ: "#1f2937", ขาว: "#f3f4f6", กรมท่า: "#1e3a8a", เทา: "#6b7280", ชมพู: "#ec4899",
  เขียว: "#16a34a", ครีม: "#e7dcc3", น้ำตาล: "#92400e", ฟ้า: "#38bdf8", ม่วง: "#7c3aed", ส้ม: "#f97316",
};

export type SeedProduct = {
  key: string; // becomes the URL slug
  category: string; // child category slug
  store: StoreSlug;
  brand: BrandName;
  title: string;
  price: number; // baht
  compareAt?: number; // baht, struck-through "was" price
  /** Variant axes; the seed builds every combination. `capacity` may carry a price bump. */
  axes?: { color?: string[]; size?: string[]; capacity?: { value: string; extra: number }[] };
  specs: Partial<Record<Exclude<AttributeCode, "color" | "size" | "capacity">, string>>;
  blurb: string;
};

const TEE_SIZES = ["S", "M", "L", "XL"];
const SHOE_SIZES = ["39", "40", "41", "42", "43"];

export const PRODUCTS: SeedProduct[] = [
  // ---- Fashion: men ----
  { key: "cotton-crew-tee", category: "men-clothing", store: "siam-style", brand: "Siam Cotton", title: "เสื้อยืดคอกลม Cotton 100%", price: 199, compareAt: 290, axes: { color: ["ขาว", "ดำ", "กรมท่า", "เทา"], size: TEE_SIZES }, specs: { material: "Cotton 100%", origin: "ไทย" }, blurb: "เนื้อผ้านุ่ม ใส่สบาย ระบายอากาศดี ไม่ย้วยหลังซัก" },
  { key: "oxford-long-sleeve-shirt", category: "men-clothing", store: "siam-style", brand: "UrbanThread", title: "เสื้อเชิ้ตแขนยาว ผ้าอ็อกซ์ฟอร์ด", price: 590, axes: { color: ["ขาว", "ฟ้า"], size: TEE_SIZES }, specs: { material: "Cotton Oxford", origin: "ไทย" }, blurb: "ใส่ทำงานหรือใส่เที่ยวก็ดูดี รีดง่าย ยับยาก" },
  { key: "slim-fit-chino", category: "men-clothing", store: "siam-style", brand: "UrbanThread", title: "กางเกงชิโน่ทรงสลิม", price: 790, compareAt: 990, axes: { color: ["ครีม", "กรมท่า", "ดำ"], size: ["30", "32", "34", "36"] }, specs: { material: "Cotton 98% Spandex 2%" }, blurb: "ผ้ายืดเล็กน้อย เคลื่อนไหวสะดวก ทรงสวยตลอดวัน" },
  { key: "polo-pique", category: "men-clothing", store: "siam-style", brand: "Siam Cotton", title: "เสื้อโปโล ผ้าปิเก้", price: 350, axes: { color: ["ขาว", "กรมท่า", "เขียว"], size: TEE_SIZES }, specs: { material: "Cotton Pique" }, blurb: "เสื้อโปโลคลาสสิก ผ้าหนานุ่ม ใส่ได้ทุกโอกาส" },
  { key: "zip-hoodie", category: "men-clothing", store: "siam-style", brand: "UrbanThread", title: "เสื้อฮู้ดซิปหน้า ผ้าสำลี", price: 890, axes: { color: ["เทา", "ดำ"], size: TEE_SIZES }, specs: { material: "Cotton 80% Polyester 20%" }, blurb: "อุ่นสบายในห้องแอร์ มีกระเป๋าหน้าสองข้าง" },
  // ---- Fashion: women ----
  { key: "linen-midi-dress", category: "women-clothing", store: "siam-style", brand: "UrbanThread", title: "เดรสลินินยาวคลุมเข่า", price: 1290, compareAt: 1590, axes: { color: ["ครีม", "เขียว"], size: ["S", "M", "L"] }, specs: { material: "Linen 100%" }, blurb: "ผ้าลินินเบาสบาย เหมาะกับอากาศร้อน" },
  { key: "ribbed-crop-top", category: "women-clothing", store: "siam-style", brand: "Siam Cotton", title: "เสื้อครอปผ้าร่อง", price: 249, axes: { color: ["ขาว", "ดำ", "ชมพู"], size: ["S", "M", "L"] }, specs: { material: "Cotton Rib" }, blurb: "ผ้าร่องยืดหยุ่น เข้ารูปพอดี แมตช์ง่าย" },
  { key: "high-waist-jeans", category: "women-clothing", store: "siam-style", brand: "UrbanThread", title: "กางเกงยีนส์เอวสูง ขาตรง", price: 990, axes: { color: ["ฟ้า", "ดำ"], size: ["25", "26", "27", "28", "29"] }, specs: { material: "Denim Cotton 99%" }, blurb: "ทรงขาตรง ใส่แล้วขาดูยาว ผ้ายีนส์ไม่หนาเกินไป" },
  { key: "pleated-skirt", category: "women-clothing", store: "siam-style", brand: "UrbanThread", title: "กระโปรงพลีทยาว", price: 690, axes: { color: ["ดำ", "ครีม", "น้ำตาล"], size: ["S", "M", "L"] }, specs: { material: "Polyester" }, blurb: "พลีทคมชัด ไม่ต้องรีด พลิ้วสวยเวลาเดิน" },
  // ---- Fashion: shoes ----
  { key: "everyday-sneaker", category: "shoes", store: "siam-style", brand: "StepUp", title: "รองเท้าผ้าใบ Everyday", price: 1490, compareAt: 1890, axes: { color: ["ขาว", "ดำ"], size: SHOE_SIZES }, specs: { material: "Canvas + Rubber", origin: "เวียดนาม" }, blurb: "พื้นยางกันลื่น ใส่เดินทั้งวันไม่เมื่อย" },
  { key: "slip-on-loafer", category: "shoes", store: "siam-style", brand: "StepUp", title: "รองเท้าโลฟเฟอร์หนัง", price: 1990, axes: { color: ["ดำ", "น้ำตาล"], size: SHOE_SIZES }, specs: { material: "หนังวัวแท้" }, blurb: "หนังแท้นุ่ม ใส่ง่าย ดูดีทั้งงานทางการและลำลอง" },
  { key: "comfort-sandal", category: "shoes", store: "siam-style", brand: "StepUp", title: "รองเท้าแตะสายคาด Comfort", price: 390, axes: { color: ["ดำ", "น้ำตาล", "ครีม"], size: SHOE_SIZES }, specs: { material: "EVA" }, blurb: "พื้นนุ่มรองรับแรงกระแทก น้ำหนักเบา" },
  // ---- Fashion: bags ----
  { key: "canvas-tote", category: "bags", store: "siam-style", brand: "Tote & Co", title: "กระเป๋าผ้าแคนวาส Tote", price: 290, axes: { color: ["ครีม", "ดำ", "เขียว"] }, specs: { material: "Canvas 12oz" }, blurb: "จุของได้เยอะ มีช่องซิปด้านใน สายสะพายแข็งแรง" },
  { key: "laptop-backpack", category: "bags", store: "gadget-hub", brand: "Tote & Co", title: "กระเป๋าเป้ใส่โน้ตบุ๊ก 15.6 นิ้ว", price: 1290, compareAt: 1590, axes: { color: ["ดำ", "เทา", "กรมท่า"] }, specs: { material: "Polyester กันน้ำ", weight: "0.8 กก." }, blurb: "ช่องใส่โน้ตบุ๊กบุฟองน้ำ มีช่อง USB สำหรับชาร์จ" },
  { key: "mini-crossbody", category: "bags", store: "siam-style", brand: "Tote & Co", title: "กระเป๋าสะพายข้างใบเล็ก", price: 590, axes: { color: ["ดำ", "ชมพู", "น้ำตาล"] }, specs: { material: "หนัง PU" }, blurb: "ใส่โทรศัพท์ กระเป๋าสตางค์ และลิปสติกได้พอดี" },
  // ---- Electronics: phones ----
  { key: "nova-a5-smartphone", category: "phones", store: "gadget-hub", brand: "Nova Mobile", title: "สมาร์ทโฟน Nova A5 จอ 6.5 นิ้ว", price: 5990, compareAt: 6990, axes: { color: ["ดำ", "ฟ้า"], capacity: [{ value: "128GB", extra: 0 }, { value: "256GB", extra: 1000 }] }, specs: { warranty: "1 ปี", weight: "190 กรัม" }, blurb: "แบตอึด 5000mAh กล้องหลัง 50MP ชาร์จเร็ว 33W" },
  { key: "nova-tab-10", category: "phones", store: "gadget-hub", brand: "Nova Mobile", title: "แท็บเล็ต Nova Tab 10 นิ้ว", price: 7490, axes: { color: ["เทา"], capacity: [{ value: "64GB", extra: 0 }, { value: "128GB", extra: 800 }] }, specs: { warranty: "1 ปี", weight: "460 กรัม" }, blurb: "จอใหญ่ 10 นิ้ว ดูหนัง เรียนออนไลน์ได้สบายตา" },
  { key: "fast-charger-33w", category: "phones", store: "gadget-hub", brand: "Nova Mobile", title: "หัวชาร์จเร็ว 33W USB-C", price: 390, compareAt: 490, specs: { warranty: "6 เดือน" }, blurb: "ชาร์จเร็ว ปลอดภัย มีระบบป้องกันไฟเกิน" },
  { key: "magsafe-case", category: "phones", store: "gadget-hub", brand: "Nova Mobile", title: "เคสโทรศัพท์กันกระแทก", price: 250, axes: { color: ["ดำ", "ฟ้า", "ชมพู", "เขียว"] }, specs: { material: "TPU + PC" }, blurb: "ขอบกันกระแทก 4 มุม ปุ่มกดนุ่ม" },
  // ---- Electronics: audio ----
  { key: "pulse-buds-anc", category: "audio", store: "gadget-hub", brand: "Pulse Audio", title: "หูฟังบลูทูธไร้สาย ตัดเสียงรบกวน Pulse Buds", price: 1890, compareAt: 2490, axes: { color: ["ดำ", "ขาว"] }, specs: { warranty: "1 ปี", weight: "45 กรัม" }, blurb: "ตัดเสียงรบกวน ANC ใช้งานต่อเนื่อง 30 ชั่วโมงพร้อมเคส" },
  { key: "pulse-over-ear", category: "audio", store: "gadget-hub", brand: "Pulse Audio", title: "หูฟังครอบหู Pulse Studio", price: 2990, axes: { color: ["ดำ", "ครีม"] }, specs: { warranty: "1 ปี", weight: "250 กรัม" }, blurb: "เสียงเบสแน่น ฟองน้ำนุ่ม ใส่นานไม่เจ็บหู" },
  { key: "pulse-mini-speaker", category: "audio", store: "gadget-hub", brand: "Pulse Audio", title: "ลำโพงบลูทูธพกพา กันน้ำ IPX7", price: 990, axes: { color: ["ดำ", "ฟ้า", "ส้ม"] }, specs: { warranty: "1 ปี", weight: "320 กรัม" }, blurb: "กันน้ำ IPX7 พกไปทะเลได้ เล่นเพลงต่อเนื่อง 12 ชั่วโมง" },
  { key: "wired-earphone", category: "audio", store: "gadget-hub", brand: "Pulse Audio", title: "หูฟังมีสาย USB-C พร้อมไมค์", price: 290, specs: { warranty: "6 เดือน" }, blurb: "เสียงชัด คุยโทรศัพท์ได้ สายไม่พันกัน" },
  // ---- Electronics: computer accessories ----
  { key: "keycraft-mech-keyboard", category: "computer-accessories", store: "gadget-hub", brand: "KeyCraft", title: "คีย์บอร์ดเมคานิคอล ไทย/อังกฤษ", price: 1590, compareAt: 1990, axes: { color: ["ดำ", "ขาว"] }, specs: { warranty: "2 ปี" }, blurb: "สวิตช์ hot-swap ปุ่มพิมพ์ไทยชัด มีไฟ RGB" },
  { key: "wireless-mouse", category: "computer-accessories", store: "gadget-hub", brand: "KeyCraft", title: "เมาส์ไร้สาย เงียบ", price: 390, axes: { color: ["ดำ", "เทา", "ชมพู"] }, specs: { warranty: "1 ปี" }, blurb: "คลิกเงียบ ไม่รบกวนคนข้าง ๆ แบตใช้ได้นาน 12 เดือน" },
  { key: "usb-c-hub", category: "computer-accessories", store: "gadget-hub", brand: "KeyCraft", title: "ฮับ USB-C 7 in 1", price: 890, specs: { warranty: "1 ปี", weight: "80 กรัม" }, blurb: "HDMI 4K, USB 3.0 สามช่อง, SD card และชาร์จผ่านได้ 100W" },
  { key: "laptop-stand", category: "computer-accessories", store: "gadget-hub", brand: "KeyCraft", title: "แท่นวางโน้ตบุ๊ก อะลูมิเนียม", price: 690, axes: { color: ["เทา", "ดำ"] }, specs: { material: "อะลูมิเนียม" }, blurb: "ปรับระดับได้ 6 ระดับ ช่วยลดอาการปวดคอ" },
  // ---- Home: kitchen ----
  { key: "air-fryer-5l", category: "kitchen", store: "baan-suk", brand: "KhruaMae", title: "หม้อทอดไร้น้ำมัน 5 ลิตร", price: 1890, compareAt: 2590, axes: { color: ["ดำ", "ขาว"] }, specs: { warranty: "1 ปี", weight: "4.2 กก." }, blurb: "ทอดกรอบโดยไม่ใช้น้ำมัน หน้าจอสัมผัส 8 โปรแกรม" },
  { key: "rice-cooker-1l", category: "kitchen", store: "baan-suk", brand: "KhruaMae", title: "หม้อหุงข้าวดิจิทัล 1 ลิตร", price: 1290, specs: { warranty: "2 ปี" }, blurb: "หุงข้าวหอมมะลิได้นุ่ม มีโหมดหุงโจ๊กและนึ่ง" },
  { key: "non-stick-pan", category: "kitchen", store: "baan-suk", brand: "KhruaMae", title: "กระทะเคลือบกันติด", price: 590, axes: { size: ["24 ซม.", "28 ซม."] }, specs: { material: "อะลูมิเนียมเคลือบเซรามิก" }, blurb: "ใช้ได้กับเตาทุกประเภทรวมถึงเตาแม่เหล็กไฟฟ้า" },
  { key: "knife-set", category: "kitchen", store: "baan-suk", brand: "KhruaMae", title: "ชุดมีดทำครัวสแตนเลส 5 ชิ้น", price: 790, compareAt: 990, specs: { material: "สแตนเลส 420" }, blurb: "มีดคมทน พร้อมแท่นเสียบไม้" },
  { key: "glass-food-box", category: "kitchen", store: "baan-suk", brand: "KhruaMae", title: "กล่องแก้วถนอมอาหาร ชุด 3 ใบ", price: 450, specs: { material: "แก้ว Borosilicate" }, blurb: "เข้าไมโครเวฟและเตาอบได้ ฝาล็อก 4 ด้าน" },
  // ---- Home: bedding ----
  { key: "cooling-pillow", category: "bedding", store: "baan-suk", brand: "Sabai Home", title: "หมอนเมมโมรี่โฟม เย็นสบาย", price: 690, compareAt: 890, specs: { material: "Memory foam + ผ้าเย็น" }, blurb: "รองรับต้นคอ ผ้าหุ้มสัมผัสเย็น หลับสบายตลอดคืน" },
  { key: "cotton-bedsheet-set", category: "bedding", store: "baan-suk", brand: "Sabai Home", title: "ชุดผ้าปูที่นอน Cotton 400 เส้น", price: 1490, axes: { color: ["ขาว", "เทา", "ฟ้า"], size: ["3.5 ฟุต", "5 ฟุต", "6 ฟุต"] }, specs: { material: "Cotton 400 thread count" }, blurb: "ผ้านุ่มลื่น ระบายอากาศดี มาพร้อมปลอกหมอน 2 ใบ" },
  { key: "light-duvet", category: "bedding", store: "baan-suk", brand: "Sabai Home", title: "ผ้านวมเบาสบาย ใช้ได้ทุกฤดู", price: 990, axes: { size: ["5 ฟุต", "6 ฟุต"] }, specs: { material: "Microfiber" }, blurb: "น้ำหนักเบา ไม่ร้อน ซักเครื่องได้" },
  // ---- Home: decor ----
  { key: "ceramic-vase", category: "decor", store: "baan-suk", brand: "Sabai Home", title: "แจกันเซรามิก มินิมอล", price: 390, axes: { color: ["ขาว", "ครีม", "เขียว"] }, specs: { material: "เซรามิก", origin: "ไทย (ลำปาง)" }, blurb: "งานเซรามิกเคลือบด้าน เข้ากับบ้านสไตล์มินิมอล" },
  { key: "led-desk-lamp", category: "decor", store: "baan-suk", brand: "Sabai Home", title: "โคมไฟตั้งโต๊ะ LED ถนอมสายตา", price: 590, axes: { color: ["ขาว", "ดำ"] }, specs: { warranty: "1 ปี" }, blurb: "ปรับแสงได้ 3 โทน ไม่กะพริบ ถนอมสายตา" },
  { key: "scented-candle", category: "decor", store: "baan-suk", brand: "Sabai Home", title: "เทียนหอมกลิ่นตะไคร้", price: 290, specs: { weight: "200 กรัม", origin: "ไทย" }, blurb: "ไขถั่วเหลืองธรรมชาติ จุดได้นาน 40 ชั่วโมง" },
  // ---- Beauty: skincare ----
  { key: "lumi-sunscreen-spf50", category: "skincare", store: "siam-style", brand: "Lumi Skin", title: "ครีมกันแดด SPF50+ PA++++ เนื้อบางเบา", price: 390, compareAt: 490, specs: { origin: "เกาหลี" }, blurb: "ซึมไว ไม่เหนียวเหนอะหนะ ไม่ทิ้งคราบขาว" },
  { key: "lumi-vitc-serum", category: "skincare", store: "siam-style", brand: "Lumi Skin", title: "เซรั่มวิตามินซี 15%", price: 590, specs: { origin: "ไทย" }, blurb: "ช่วยให้ผิวดูกระจ่างใส ลดเลือนจุดด่างดำ" },
  { key: "lumi-gel-cleanser", category: "skincare", store: "siam-style", brand: "Lumi Skin", title: "เจลล้างหน้าสูตรอ่อนโยน", price: 250, specs: { origin: "ไทย" }, blurb: "ล้างสะอาดแต่ไม่แห้งตึง เหมาะกับผิวแพ้ง่าย" },
  { key: "lumi-moisturizer", category: "skincare", store: "siam-style", brand: "Lumi Skin", title: "มอยส์เจอไรเซอร์ ไฮยาลูรอน", price: 450, axes: { size: ["50 มล.", "100 มล."] }, specs: { origin: "ไทย" }, blurb: "เติมความชุ่มชื่นยาวนาน 24 ชั่วโมง" },
  // ---- Beauty: makeup ----
  { key: "bloom-matte-lip", category: "makeup", store: "siam-style", brand: "Bloom Beauty", title: "ลิปสติกเนื้อแมตต์ ติดทนนาน", price: 290, axes: { color: ["แดง", "ชมพู", "น้ำตาล", "ส้ม"] }, specs: { origin: "ไทย" }, blurb: "สีชัดในปาดเดียว ไม่ทำให้ปากแห้ง" },
  { key: "bloom-cushion", category: "makeup", store: "siam-style", brand: "Bloom Beauty", title: "คุชชั่นปกปิด คุมมัน", price: 590, compareAt: 790, axes: { color: ["ครีม", "น้ำตาล"] }, specs: { origin: "เกาหลี" }, blurb: "ปกปิดดี บางเบา คุมมันได้ทั้งวัน" },
  { key: "bloom-mascara", category: "makeup", store: "siam-style", brand: "Bloom Beauty", title: "มาสคาร่ากันน้ำ ขนตางอนเด้ง", price: 320, specs: { origin: "ญี่ปุ่น" }, blurb: "กันน้ำ กันเหงื่อ ไม่เป็นก้อน" },
  // ---- Beauty: haircare ----
  { key: "herbal-shampoo", category: "haircare", store: "siam-style", brand: "Bloom Beauty", title: "แชมพูสมุนไพร อัญชัน", price: 180, axes: { size: ["250 มล.", "500 มล."] }, specs: { origin: "ไทย" }, blurb: "สารสกัดอัญชันและมะกรูด ลดผมร่วง" },
  { key: "hair-dryer-1800w", category: "haircare", store: "gadget-hub", brand: "Bloom Beauty", title: "ไดร์เป่าผม 1800W ไอออนลบ", price: 890, axes: { color: ["ดำ", "ชมพู"] }, specs: { warranty: "1 ปี" }, blurb: "ลมแรง แห้งไว ไอออนลบช่วยลดผมชี้ฟู" },
  // ---- Sports: fitness ----
  { key: "fitpro-yoga-mat", category: "fitness", store: "gadget-hub", brand: "FitPro", title: "เสื่อโยคะ TPE หนา 6 มม.", price: 590, axes: { color: ["ม่วง", "เขียว", "ดำ"] }, specs: { material: "TPE", weight: "0.9 กก." }, blurb: "กันลื่นสองด้าน รองรับแรงกระแทกได้ดี" },
  { key: "fitpro-dumbbell-set", category: "fitness", store: "gadget-hub", brand: "FitPro", title: "ดัมเบลปรับน้ำหนัก ชุด 20 กก.", price: 1890, compareAt: 2290, specs: { material: "เหล็กหุ้มยาง", weight: "20 กก." }, blurb: "ปรับน้ำหนักได้ตามต้องการ เหมาะกับเล่นที่บ้าน" },
  { key: "fitpro-resistance-band", category: "fitness", store: "gadget-hub", brand: "FitPro", title: "ยางยืดออกกำลังกาย ชุด 5 ระดับ", price: 290, specs: { material: "Latex" }, blurb: "แรงต้าน 5 ระดับ พกพาสะดวก" },
  { key: "fitpro-shaker", category: "fitness", store: "gadget-hub", brand: "FitPro", title: "แก้วเชคเวย์ 700 มล.", price: 159, axes: { color: ["ดำ", "ฟ้า", "ส้ม"] }, specs: { material: "Tritan BPA-free" }, blurb: "ฝาล็อกแน่น ไม่รั่วซึม มีลูกเชคในตัว" },
  // ---- Sports: running ----
  { key: "fitpro-running-shoe", category: "running", store: "gadget-hub", brand: "StepUp", title: "รองเท้าวิ่ง Cushion Run", price: 2290, compareAt: 2890, axes: { color: ["ดำ", "ฟ้า"], size: SHOE_SIZES }, specs: { weight: "250 กรัม", origin: "เวียดนาม" }, blurb: "พื้นโฟมนุ่ม คืนตัวไว เหมาะกับวิ่งระยะไกล" },
  { key: "dri-fit-running-tee", category: "running", store: "gadget-hub", brand: "FitPro", title: "เสื้อวิ่ง Dri-Fit แห้งไว", price: 390, axes: { color: ["ดำ", "ส้ม", "ฟ้า"], size: TEE_SIZES }, specs: { material: "Polyester 100%" }, blurb: "ระบายเหงื่อดี แห้งไว น้ำหนักเบา" },
  { key: "running-belt", category: "running", store: "gadget-hub", brand: "FitPro", title: "กระเป๋าคาดเอววิ่ง", price: 290, axes: { color: ["ดำ"] }, specs: { material: "Lycra" }, blurb: "ใส่โทรศัพท์และกุญแจได้ ไม่เด้งขณะวิ่ง" },
  // ---- Sports: camping ----
  { key: "trailmate-tent-2p", category: "camping", store: "gadget-hub", brand: "TrailMate", title: "เต็นท์โดม 2 คน กันฝน", price: 1990, compareAt: 2490, axes: { color: ["เขียว", "ส้ม"] }, specs: { weight: "2.3 กก.", material: "Polyester 190T" }, blurb: "กางง่ายใน 5 นาที กันน้ำ 2000 มม." },
  { key: "trailmate-camping-chair", category: "camping", store: "gadget-hub", brand: "TrailMate", title: "เก้าอี้แคมป์ปิ้งพับได้", price: 690, axes: { color: ["เขียว", "ดำ"] }, specs: { weight: "1.1 กก." }, blurb: "พับเก็บเล็ก รับน้ำหนักได้ 120 กก." },
  { key: "trailmate-headlamp", category: "camping", store: "gadget-hub", brand: "TrailMate", title: "ไฟฉายคาดหัว LED ชาร์จ USB", price: 350, specs: { warranty: "6 เดือน", weight: "85 กรัม" }, blurb: "สว่าง 400 ลูเมน กันน้ำ ใช้งานได้ 8 ชั่วโมง" },
  // ---- Books ----
  { key: "novel-rain-in-bangkok", category: "fiction", store: "baan-suk", brand: "Aksara Books", title: "นิยาย ฝนตกที่กรุงเทพฯ", price: 295, specs: { author: "ภาวิณี ศรีสุข (นามสมมติ)", pages: "312" }, blurb: "เรื่องราวความรักและการเติบโตของคนเมืองในฤดูฝน" },
  { key: "novel-last-train", category: "fiction", store: "baan-suk", brand: "Aksara Books", title: "นิยายสืบสวน ขบวนสุดท้าย", price: 325, compareAt: 365, specs: { author: "ธนา วงศ์ใหญ่ (นามสมมติ)", pages: "368" }, blurb: "ปริศนาบนรถไฟสายเหนือ ที่ทุกคนมีความลับ" },
  { key: "book-small-habits", category: "business", store: "baan-suk", brand: "Aksara Books", title: "หนังสือ นิสัยเล็ก ๆ เปลี่ยนชีวิต", price: 285, specs: { author: "ชนิดา ใจดี (นามสมมติ)", pages: "256" }, blurb: "วิธีสร้างนิสัยดีที่ทำได้จริงทีละนิด" },
  { key: "book-first-business", category: "business", store: "baan-suk", brand: "Aksara Books", title: "หนังสือ เริ่มธุรกิจแรกให้รอด", price: 345, specs: { author: "กิตติ รุ่งเรือง (นามสมมติ)", pages: "288" }, blurb: "คู่มือเปิดร้านออนไลน์ตั้งแต่ศูนย์" },
  { key: "kids-elephant-tale", category: "kids", store: "baan-suk", brand: "Aksara Books", title: "นิทานภาพ ช้างน้อยตามหาแม่", price: 165, specs: { author: "มาลี ภูผา (นามสมมติ)", pages: "32" }, blurb: "นิทานภาพสีสวย ปลูกฝังความกล้าหาญ" },
  { key: "kids-abc-thai", category: "kids", store: "baan-suk", brand: "Aksara Books", title: "หนังสือฝึกอ่าน ก-ฮ และ A-Z", price: 145, specs: { pages: "48" }, blurb: "ฝึกอ่านสองภาษา พร้อมภาพประกอบน่ารัก" },
];

export const FEATURED_KEYS = [
  "cotton-crew-tee", "pulse-buds-anc", "air-fryer-5l", "lumi-sunscreen-spf50",
  "everyday-sneaker", "keycraft-mech-keyboard", "trailmate-tent-2p", "book-small-habits",
];

export const FLASH_DEAL_KEYS = [
  "pulse-mini-speaker", "linen-midi-dress", "fitpro-yoga-mat", "cooling-pillow", "bloom-matte-lip",
];

export const BANNERS = [
  { key: "mid-year-fashion", hue: 350, href: "/c/fashion", th: "แฟชั่นใหม่ ลดสูงสุด 40%", en: "New fashion, up to 40% off", subTh: "เสื้อผ้า รองเท้า กระเป๋า จากร้านที่คัดมาแล้ว", subEn: "Clothing, shoes and bags from selected stores" },
  { key: "gadget-week", hue: 215, href: "/c/electronics", th: "สัปดาห์แกดเจ็ต", en: "Gadget week", subTh: "หูฟัง ลำโพง และอุปกรณ์ไอทีราคาพิเศษ", subEn: "Headphones, speakers and accessories on offer" },
  { key: "home-happy", hue: 30, href: "/c/home", th: "บ้านสุขทุกวัน", en: "Happy home, every day", subTh: "ของใช้ในครัวและห้องนอนที่คนชอบ", subEn: "Kitchen and bedroom favourites" },
];

/** Marketplace-wide shipping options (store_id null). Satang. Admin edits them in Phase 7. */
export const SHIPPING_METHODS = [
  { code: "standard" as const, nameTh: "ส่งธรรมดา", nameEn: "Standard delivery", feeAmount: 4_000, freeThresholdAmount: 50_000, etaDaysMin: 3, etaDaysMax: 5, position: 0 },
  { code: "express" as const, nameTh: "ส่งด่วน", nameEn: "Express delivery", feeAmount: 8_000, freeThresholdAmount: null, etaDaysMin: 1, etaDaysMax: 2, position: 1 },
];

/** Store coupons (Phase 5B), valid from seeding for a year. Amounts in satang. */
export const COUPONS: {
  store: StoreSlug;
  code: string;
  kind: "percent" | "amount";
  percentOff?: number;
  amountOff?: number;
  maxDiscountAmount?: number;
  minSpendAmount: number;
  usageLimit: number | null;
  perUserLimit: number;
}[] = [
  { store: "siam-style", code: "SIAM10", kind: "percent", percentOff: 10, maxDiscountAmount: 20_000, minSpendAmount: 50_000, usageLimit: null, perUserLimit: 5 },
  { store: "gadget-hub", code: "GADGET100", kind: "amount", amountOff: 10_000, minSpendAmount: 100_000, usageLimit: 100, perUserLimit: 1 },
  { store: "baan-suk", code: "BAANSUK50", kind: "amount", amountOff: 5_000, minSpendAmount: 30_000, usageLimit: null, perUserLimit: 3 },
];
