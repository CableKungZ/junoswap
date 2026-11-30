# Earn — TODO

งานที่เหลือหลัง redesign หน้า Earn (Staking / Farming / My Programs) อัปเดต 2026-11-30

## รอ SDK / indexer (junoswap-core, juno-moneta-sdk)

- [ ] **เพิ่ม Juno-v3Staker เข้า indexer และ SDK** ให้ `fetchIncentives` คืนมาด้วย
    - ตอนนี้ SDK 0.56.0 ไม่มี staker ตัวนี้ แอปจึงสแกน log `IncentiveCreated` เอง เปิดครั้งแรกรอราว 26 วินาที (testnet) และช้าขึ้นตามจำนวน block
    - เสร็จแล้วลบได้: `services/mining/juno-log-scan.ts` และ test, ส่วนสแกนใน `hooks/useJunoIncentives.ts`, `deployBlock` ใน `lib/earn-programs.ts`
    - **ต้องเสร็จก่อน deploy Juno-v3Staker บน KUB mainnet** ไม่งั้นผู้ใช้จริงเจอความช้านี้
- [ ] **ราคาเหรียญที่ยังไม่มีใน indexer** (SHK บน KUB, estuna บน JBC) ทำให้ APR ขึ้น `—` พร้อม "no price data"

## บัคที่ยังไม่ได้แก้

- [ ] **ไม่เชื่อม wallet แล้ว refresh: chain กลับไป KUB mainnet** (ทั้งแอป)
    - ทำซ้ำ: ไม่เชื่อม wallet → เลือก KUB Testnet → refresh
    - น่าจะเพราะ wagmi เขียนทับ cookie ตอนเริ่ม (ดูจากโค้ด ยังไม่ได้พิสูจน์)
    - **รอตัดสินใจ:** `cookieToInitialState` ใน `app/layout.tsx` เป็นวิธีมาตรฐาน แต่ทุกหน้าจะเสีย static cache
- [ ] **ลิงก์ farm/pool ต่าง chain ขึ้นข้อความขัดกัน** แสดง "Farm not found" / "Not available" พร้อมปุ่ม "Switch network" ควรเหลือแค่ปุ่มสลับ chain
- [ ] **หน้า /swap มี hydration error** เห็นใน dev server ยังไม่ได้เช็กใน production build

## ต้องทดสอบเพิ่ม

- [ ] APR ของ Juno-v3Staker เทียบกับ chain จริง (มีแค่ unit test เพราะยังไม่มีคน stake)
- [ ] APR แบบ "est. full range" และ APR ของ Token Staking เทียบกับของจริง (มีแค่ unit test)
- [ ] Stake / Withdraw / Claim ด้วย wallet จริงจากหน้าใหม่ (ทดสอบด้วย wallet จำลองแบบอ่านอย่างเดียว)
- [ ] Skeleton บนมือถือของ LP Farming, หน้าของคู่ และหน้า Details ของ farm
