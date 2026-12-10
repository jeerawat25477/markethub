# Master Prompt (ต้นฉบับจากโจทย์ฝึกงาน)

> แหล่งความจริงของ requirement ห้ามแก้เนื้อหา ถ้าโจทย์เปลี่ยนให้แทนที่ทั้งไฟล์และบันทึกใน `memory-bank/decisions.md`
> **ต้นฉบับที่ได้รับถูกตัดกลางข้อ 10** ส่วนที่หายไป (payment, security, testing, deploy, acceptance) ใช้ค่าเริ่มต้นตาม `memory-bank/decisions.md`

## โจทย์ขั้นตอนฝึกงาน
- **2.2 Step 3 รับ Master Prompt:** คัดลอก Master Prompt ไปให้ AI สร้างโปรเจกต์ แล้วอ่านแผนที่ AI เสนอก่อนกดยืนยัน (1–2 ชม.)
  > สร้างระบบ E-Commerce โดย Clone amazon https://www.amazon.com โดยแปลงมาเป็น โดยใช้ Bunjs 1.4.3 + Elysiajs 1.4.30 + Nexjs 16.3 + Reactjs 19 + tailwind css v4, Shadcn/UI Components + Drizzle ORM + PostgreSQL 18 และใช้ BullMQ + Redis 8 และ worker , R2 object storage, Better Auth
- **2.3 ตั้งค่า PostgreSQL 18, Redis 8 และ R2:** ทำให้ Database, Queue (BullMQ + worker) และ Object Storage ที่ AI สร้างใช้งานได้จริง (2 ชม.)
- **2.4 รันและแก้จนใช้งานได้ครบ:** หน้าสินค้า ตะกร้า สมัคร/Login (Better Auth) และ worker ต้องทำงานได้จริง ไม่ใช่แค่ขึ้นหน้าจอ (ครึ่งวัน)

เทคโนโลยีตามเอกสารฝึกงาน: React, Next.js, Tailwind CSS, shadcn/ui, Material-UI (MUI), Bun, Elysia, PostgreSQL · Deployment: GitHub, CI/CD pipeline, Coolify, Docker

---

MASTER PROMPT — Build an Amazon-Inspired E-Commerce Marketplace
คุณคือทีมพัฒนาซอฟต์แวร์ที่มีความเชี่ยวชาญด้าน Product Design, Software Architecture, Full-Stack Development, Database, Security, DevOps และ QA
ภารกิจของคุณคือออกแบบและพัฒนาระบบ E-Commerce Marketplace แบบ Full Stack โดยใช้ https://www.amazon.com เป็น Reference ด้านโครงสร้างหน้าจอ ประสบการณ์ซื้อสินค้า และกระบวนการทำงาน แล้วนำมาสร้างเป็นระบบของเราเองที่ติดตั้งและใช้งานได้จริง
ให้ลงมือพัฒนาโค้ดจริง ไม่หยุดเพียงการออกแบบหรืออธิบายแนวทาง

## 1. เป้าหมายของระบบ
สร้าง Marketplace ที่รองรับผู้ใช้งาน 4 กลุ่ม:

1. Guest — ค้นหาและดูสินค้า
2. Customer — ซื้อสินค้า ชำระเงิน ติดตามคำสั่งซื้อ และรีวิว
3. Seller — จัดการร้านค้า สินค้า สต็อก และคำสั่งซื้อของตนเอง
4. Admin — ควบคุม Marketplace อนุมัติผู้ขาย ดูแลธุรกรรม และดูรายงาน

เส้นทางหลักต้องทำงานครบ:
ค้นหาสินค้า → ดูรายละเอียด → เลือกตัวเลือกสินค้า → เพิ่มลงตะกร้า → Checkout → ชำระเงิน → จัดเตรียมสินค้า → จัดส่ง → รับสินค้า → รีวิว
ใช้ชื่อโครงการเริ่มต้นว่า “MarketHub” และออกแบบให้เปลี่ยนชื่อ โลโก้ สี และข้อมูลบริษัทได้จากส่วนกลาง
รองรับภาษาไทยเป็นค่าเริ่มต้นและภาษาอังกฤษ ใช้สกุลเงิน THB ในเวอร์ชันแรก พร้อมจัดโครงสร้างสำหรับเพิ่มสกุลเงินในอนาคต

## 2. Technology Stack ที่ต้องใช้

* Runtime และ Package Manager: Bun 1.4.3
* Backend API: ElysiaJS 1.4.30
* Frontend: Next.js 16.3 โดยใช้ App Router
* UI Library: React 19
* Language: TypeScript แบบ Strict
* Styling: Tailwind CSS v4
* Components: shadcn/ui
* ORM: Drizzle ORM และ Drizzle Kit
* Database: PostgreSQL 18
* Queue: BullMQ
* Redis: Redis 8
* Background Processing: Worker process แยกจาก API
* Object Storage: Cloudflare R2
* Authentication: Better Auth
* Validation: ใช้ Schema Validation ที่สอดคล้องกับ Elysia และแชร์ชนิดข้อมูลได้
* Local Infrastructure: Docker Compose
* End-to-End Testing: Playwright

ก่อนเริ่ม ให้ตรวจสอบว่าเวอร์ชันที่ระบุเผยแพร่จริง ติดตั้งได้ และทำงานร่วมกันได้ โดยอ้างอิงเอกสารทางการและ Package Registry
คำว่า Next.js 16.3 หมายถึงสายเวอร์ชัน 16.3.x ให้เลือก Patch ที่เข้ากันได้ ส่วน React 19 ให้เลือกเวอร์ชันย่อยที่ตรงกับ Peer Dependencies ของ Next.js
สำหรับ Package ที่ไม่ได้กำหนดเวอร์ชัน ให้เลือก Stable Version ที่เข้ากันได้และบันทึกเวอร์ชันแน่นอนใน Lockfile
ห้ามเปลี่ยน Stack หรืออัปเกรด Major Version โดยเงียบ ๆ หากมีปัญหาให้ระบุข้อจำกัดและเสนอทางเลือกที่ใกล้เคียงที่สุด
ทดสอบ Next.js, Database Driver, Better Auth และ BullMQ Worker บน Bun จริงก่อนสรุปว่าใช้งานร่วมกันได้

## 3. แนวทางการใช้ Amazon เป็น Reference
ศึกษาโครงสร้างต่อไปนี้:

* Header ที่มีช่องค้นหาเด่นชัด
* Category Navigation และ Mega Menu
* Homepage ที่มีแบนเนอร์และหมวดสินค้า
* Product Listing พร้อม Filter และ Sort
* Product Detail พร้อม Image Gallery และ Buy Box
* Cart และ Checkout
* Account Center และ Order Tracking
* Seller Dashboard
* Admin Dashboard

สร้าง Layout และ Interaction ให้คุ้นเคยแบบ Amazon แต่ใช้แบรนด์ ข้อความ รูปสินค้า และองค์ประกอบภาพของเราเอง
หากเปิดหน้า Reference ไม่ได้ ให้ระบุข้อจำกัดและพัฒนาจากข้อกำหนดนี้ต่อ ห้ามอ้างว่าได้ตรวจสอบหน้าที่เข้าไม่ถึง
ใช้ภาพที่มีสิทธิ์ใช้งานหรือ Placeholder ที่เหมาะสม ห้ามดึงข้อมูลลูกค้า รีวิวจริง หรือข้อมูลส่วนบุคคลจากเว็บไซต์ต้นแบบ

## 4. รูปแบบการออกแบบ
ออกแบบเป็น Marketplace ระดับมืออาชีพ:

* Header สีเข้ม ช่องค้นหาขนาดใหญ่ และปุ่ม CTA สีเด่น
* พื้นหลังสีเทาอ่อน พื้นที่สินค้าใช้สีขาว
* แสดงสินค้าได้จำนวนมากโดยยังอ่านง่าย
* Typography ชัดเจน รองรับภาษาไทย
* ใช้ Design Tokens สำหรับสี ระยะห่าง ขอบ และเงา
* Responsive สำหรับ Mobile, Tablet และ Desktop
* Mobile มี Navigation และ Filter ที่ใช้งานสะดวก
* รองรับ Keyboard Navigation, Focus State และ Accessible Labels
* ทุกหน้ามี Loading, Empty, Error และ Success State
* ใช้ Skeleton Loading และ Toast อย่างเหมาะสม
* ห้ามมีปุ่มสำคัญที่กดแล้วไม่เกิดผลโดยไม่มีคำอธิบาย

## 5. ฟังก์ชันหน้าร้าน
### 5.1 Homepage

* Header: Logo, Search, Account, Orders และ Cart Badge
* Category Navigation และ Mega Menu
* Hero Banner ที่ Admin จัดการได้
* หมวดสินค้ายอดนิยม
* สินค้าแนะนำ สินค้าขายดี และสินค้าใหม่
* Flash Deals พร้อมเวลาสิ้นสุด
* Recently Viewed
* Footer พร้อมข้อมูลบริษัทและหน้าช่วยเหลือ

หากยังไม่มีข้อมูลพฤติกรรม ให้ใช้สินค้าแนะนำที่ Admin กำหนด และอธิบายหลักการจัดอันดับอย่างชัดเจน

### 5.2 Search และ Product Listing

* ค้นหาจากชื่อสินค้า SKU แบรนด์ และหมวดหมู่
* Autocomplete และประวัติการค้นหา
* Filter ตามราคา แบรนด์ หมวดหมู่ คะแนน ร้านค้า และสถานะสต็อก
* Sort ตามความเกี่ยวข้อง ราคา ล่าสุด และยอดขาย
* Pagination และจำนวนผลลัพธ์
* เก็บ Filter และ Sort ใน URL เพื่อแชร์และย้อนกลับได้
* Product Card แสดงรูป ชื่อ ราคา ส่วนลด คะแนน และร้านค้า

เริ่มต้นจาก PostgreSQL Search และ Index ที่เหมาะสม ระบุข้อจำกัดของการค้นหาภาษาไทยและทดสอบด้วยคำค้นภาษาไทยจริง
ยังไม่เพิ่ม Search Service อื่นจนกว่าจะมีเหตุผลและหลักฐานด้านประสิทธิภาพ

### 5.3 Product Detail

* Image Gallery และ Zoom
* ชื่อสินค้า แบรนด์ SKU และรายละเอียด
* ตัวเลือกสินค้า เช่น สีและขนาด
* ราคาและสต็อกตาม Variant
* ชื่อร้านค้าและข้อมูลการจัดส่ง
* จำนวนที่ซื้อ ปุ่ม Add to Cart และ Buy Now
* Wishlist
* Specification Table
* รีวิวจากผู้ซื้อจริง
* สินค้าที่เกี่ยวข้อง
* Breadcrumb
* SEO Metadata และ Product Structured Data ที่ตรงกับข้อมูลจริง

### 5.4 Cart

* รองรับ Guest Cart และ Member Cart
* Merge Cart เมื่อล็อกอินโดยไม่ทำรายการซ้ำ
* จัดกลุ่มสินค้าตามร้านค้า
* เพิ่ม ลด และลบสินค้า
* ตรวจสอบราคาและสต็อกล่าสุด
* Coupon และสรุปยอด
* แจ้งสินค้าหมดหรือราคาเปลี่ยนอย่างชัดเจน

### 5.5 Checkout

* เลือกหรือเพิ่มที่อยู่จัดส่ง
* เลือกวิธีจัดส่งตามร้านค้า
* ตรวจสอบสินค้า ส่วนลด ค่าจัดส่ง และภาษี
* คำนวณยอดทั้งหมดฝั่ง Server
* จองสต็อกโดยมีเวลาหมดอายุ
* สร้างคำสั่งซื้อแบบ Idempotent
* ป้องกันการกดชำระเงินซ้ำ
* มีหน้าคำสั่งซื้อสำเร็จและรายละเอียดคำสั่งซื้อ

### 5.6 Customer Account

* สมัครสมาชิก เข้าสู่ระบบ และออกจากระบบ
* ยืนยันอีเมลและรีเซ็ตรหัสผ่าน
* Profile และ Address Book
* Order History และ Order Detail
* Shipment Tracking
* Wishlist
* รีวิวสินค้าที่ซื้อแล้ว
* ขอคืนสินค้าและติดตามการคืนเงิน

## 6. Seller Center

* สมัครเป็นผู้ขายและรอ Admin อนุมัติ
* จัดการข้อมูลร้านค้า
* เพิ่มและแก้ไขสินค้า
* จัดการ Variant, SKU, รูปภาพ ราคา และสต็อก
* นำเข้าสินค้าผ่าน CSV พร้อมรายงานข้อผิดพลาด
* ดูคำสั่งซื้อเฉพาะร้านตนเอง
* จัดเตรียมสินค้าและเพิ่ม Tracking Number
* ดูยอดขาย ค่าธรรมเนียม และยอดคงเหลือ
* ตั้งค่าส่วนลดตามสิทธิ์
* รับการแจ้งเตือนสินค้าใกล้หมดและคำสั่งซื้อใหม่

ออกแบบยอดเงินของผู้ขายเป็น Ledger ที่ตรวจสอบย้อนหลังได้ แยกยอดขาย ค่าธรรมเนียม Refund และยอดจ่ายออก
หากยังไม่มี Payment Provider ที่รองรับ Marketplace Payout ให้ทำรายงานและขั้นตอนกระทบยอดก่อน ห้ามจำลองว่ามีการโอนเงินจริงสำเร็จ

## 7. Admin Dashboard

* Dashboard ยอดขาย คำสั่งซื้อ ลูกค้า และสินค้า
* อนุมัติหรือระงับ Seller
* จัดการ Users, Roles และ Permissions
* จัดการ Categories, Brands และ Attributes
* ตรวจสอบและอนุมัติสินค้า
* จัดการ Banner และ Homepage Sections
* จัดการ Coupon และ Promotion
* ดู Orders, Payments, Refunds และ Returns
* ดู Inventory Movement และ Stock Reservations
* ตั้งค่าค่าจัดส่ง ภาษี และค่าธรรมเนียม
* Export รายงาน CSV
* Audit Log สำหรับการเปลี่ยนข้อมูลสำคัญ
* ดู Queue Health, Failed Jobs และสั่ง Retry ตามสิทธิ์

## 8. Architecture และโครงสร้างโครงการ
ใช้ Bun Workspaces แบบ Monorepo:

* apps/web — Next.js Storefront, Customer, Seller และ Admin UI
* apps/api — Elysia HTTP API และ Better Auth endpoints
* apps/worker — BullMQ Workers และ Outbox Dispatcher
* packages/db — Drizzle Schema, Migrations และ Database Access
* packages/auth — Better Auth Configuration และ Permission Helpers
* packages/contracts — API Contracts และ Shared Types
* packages/ui — Shared UI Components
* packages/config — Environment Validation และ Shared Configuration
* packages/storage — R2 Integration
* packages/queue — Queue Definitions และ Job Payload Schemas

ใช้ Modular Monolith ที่แยก Domain ชัดเจนก่อน ไม่แตกเป็น Microservices โดยไม่จำเป็น
กำหนดหลักการ:

* Elysia เป็นเจ้าของ Business Logic และ Database Writes
* Next.js ดูแล Rendering, UI และการเรียก API
* ห้ามเขียน Business Logic ซ้ำใน Server Actions และ API
* Worker ทำงานหนักและงานที่ Retry ได้
* Client Components ห้ามเข้าถึง Database หรือ Secret
* หน้า Account, Cart และ Checkout ต้องไม่ถูก Cache ข้ามผู้ใช้
* แยก Public API DTO ออกจาก Database Models

ใน Production ให้ Web และ API อยู่หลัง Origin เดียวกัน โดย Route /api/* ไป Elysia เพื่อลดความซับซ้อนของ Cookie และ CORS
ต้องตรวจสอบว่า Route Rewrite, SSR และการส่งต่อ Cookie ทำงานจริงทั้ง Development และ Production

## 9. Database Design
ออกแบบ ER Diagram และ Drizzle Schema อย่างน้อยสำหรับ:

* Better Auth tables ตาม Schema ของเวอร์ชันที่ติดตั้ง
* user_profiles, addresses
* stores, store_members, seller_applications
* categories, brands, attributes
* products, product_variants, product_images
* product_attribute_values
* inventory, inventory_movements, stock_reservations
* carts, cart_items, wishlists, wishlist_items
* checkout_sessions
* orders, seller_orders, order_items
* payments, payment_events, refunds
* shipments, shipment_items
* coupons, coupon_redemptions
* reviews
* returns, return_items
* seller_ledger_entries
* notifications
* media_assets
* audit_logs
* outbox_events
* idempotency_keys

ข้อกำหนดข้อมูล:

* ใช้ Foreign Keys, Unique Constraints, Check Constraints และ Index ให้เหมาะสม
* เก็บเงินเป็น Integer หน่วยย่อย เช่น สตางค์ พร้อม Currency
* ห้ามใช้ Floating Point คำนวณเงิน
* เก็บ Snapshot ชื่อสินค้า SKU ราคา ส่วนลด ภาษี และที่อยู่ใน Order
* แยก Order รวมออกจาก Seller Order และ Shipment
* เก็บเวลาเป็น UTC และแสดงผลตาม Locale
* ใช้ Soft Delete เฉพาะข้อมูลที่เหมาะสม
* การเปลี่ยนยอดสต็อกและเงินต้องมีประวัติตรวจสอบย้อนหลัง

อธิบายกติกาการปัดเศษ และลำดับการคิดส่วนลด ภาษี และค่าจัดส่งให้ชัดเจน

## 10. Inventory และ Order Consistency
PostgreSQL เป็นแหล่งข้อมูลหลักสำหรับสต็อกและคำสั่งซื้อ

* ใช้ Transaction และ Row Lock หรือ Atomic Conditional Update เพื่อป้องกัน Overselling
* แยก On-hand, Reserved และ Available
* จองสต็อกตอน Checkout ตามนโยบายที่กำหนด
* ปลดจองเมื่อหมดอายุ ยกเลิก หรือชำระเงินไม่สำเร็จ
* เมื่องานชำระเงินสำเร็จ ให้เปลี่ยน Reservation เป็นการตัดสต็อกอย่าง Atomic
* Worker ปลดจองต้องตรวจสถานะและเวลาจาก Database ทุกครั้ง
* รองรับกรณี Payment สำเร็จหลัง Reservation หมดอายุด้วยนโยบายชัดเจน เช่น ตรวจจองใหม่หรือคืนเงิน
* Redis Lock ไม่ใช่กลไกเดียวที่ป้องกันสต็อกติดลบ

กำหนด State Machine แยกสำหรับ Order, Payment, Fulfillment และ Refund พร้อมระบุ Transiti

> **[ต้นฉบับถูกตัดตรงนี้]**
