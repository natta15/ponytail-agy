# Ponytail — Antigravity Edition (`natta15/ponytail-agy`)

เวอร์ชันปรับแต่งจาก `DietrichGebert/ponytail` ที่เพิ่ม **Antigravity Native Lifecycle Hooks** และคำสั่งสลับโหมดในเมนู `/` โดย **ไม่แก้ไขไฟล์ต้นฉบับ** เพื่อให้ดึงอัปเดตจากต้นฉบับ (`upstream`) มา merge ในอนาคตได้โดยแทบไม่เกิด Merge Conflict

---

## ติดตั้ง / อัปเดตในคำสั่งเดียว (ทุกเครื่อง)

ติดตั้งหรืออัปเดตผ่าน Antigravity CLI ได้ทันที:

```bash
agy plugin install https://github.com/natta15/ponytail-agy
```

คำสั่งเดียวนี้จะติดตั้งครบในปลั๊กอินเดียว สวิตช์เดียว:
- สกิลต้นฉบับ 7 ตัว + คำสั่งสลับโหมดในเมนู `/` อีก 4 ตัว (รวม **11 สกิล**)
- `hooks.json` และ `hooks/antigravity-hook.js` สำหรับทำงานอัตโนมัติทุกแชท
- ตั้งค่าให้ **Global User Rules ของผู้ใช้มาก่อนเสมอ**

> หากพิมพ์ `/` หลังติดตั้งแล้วยังไม่เห็นคำสั่งใหม่ ให้รีเฟรชหน้าต่างหรือเปิด Antigravity ใหม่ 1 ครั้ง

---

## การทำงานอัตโนมัติ

เมื่อติดตั้งแล้ว **ไม่ต้องพิมพ์ `/ponytail` ทุกครั้ง** สามารถสั่งเขียนโปรแกรมได้เลย:

1. **เปิดอัตโนมัติทุกแชท (`SessionStart`):** โหลดโหมด `full` (หรือค่าที่ตั้งไว้) พร้อมแนบ **Codebase Map** (`hooks/ponytail-map.js`) เพื่อช่วยให้ Agent รู้ว่ามีไฟล์/ฟังก์ชันใดอยู่แล้วและนำมาใช้ซ้ำก่อนเขียนใหม่
2. **จำระดับโหมดแยกตามแชท (`PreInvocation`):** สลับระดับ `lite / full / ultra / off` ได้ทันทีและจำค่าต่อเนื่องตลอดแชทนั้น
3. **ส่งต่อให้ Subagent อัตโนมัติ (`PreToolUse`):** แนบกฎระดับที่เปิดอยู่เข้า `invoke_subagent` (ข้าม `browser` และ `image-generator` อัตโนมัติ)
4. **ไม่ขัดกับ Global User Rules:** ตัดคำสั่งบังคับสร้าง test อัตโนมัติของ Ponytail ออก และย้ำให้ยึดกฎของผู้ใช้ก่อนเสมอ (ไม่สร้าง/รัน test และไม่รันคำสั่ง `git`/`gh` ที่แก้ไข repo เอง เว้นแต่ผู้ใช้สั่ง)

---

## คำสั่งทั้งหมดในเมนู `/`

### สลับโหมดในแชทปัจจุบัน
| คำสั่ง | ความหมาย |
| :--- | :--- |
| `/ponytail-lite` | สร้างตามที่สั่ง แล้วแนะนำทางเลือกที่สั้นกว่าใน 1 บรรทัด |
| `/ponytail-full` | โหมดมาตรฐาน (บันได 6 ขั้นลดโค้ดเกินจำเป็น ไม่ตัดความปลอดภัย/validation) |
| `/ponytail-ultra` | เข้มงวดสุด ทักท้วงส่วนที่ไม่จำเป็นก่อนเริ่มเขียนโค้ด |
| `/ponytail-off` | ปิด Ponytail ในแชทนี้ กลับสู่โหมดปกติ (หรือพิมพ์ `stop ponytail` / `normal mode`) |
| `/ponytail` | ตรวจสอบระดับปัจจุบัน หรือเปิดกลับหากปิดอยู่ |
| `/ponytail default <lite\|full\|ultra\|off>` | บันทึกค่าเริ่มต้นข้ามทุกแชทลง config (`%APPDATA%\ponytail\config.json` บน Windows) |

*(ยังคงพิมพ์แบบเว้นวรรค `/ponytail lite`, `/ponytail full`, `/ponytail ultra`, `/ponytail off` ได้เช่นกัน)*

### สกิลเสริม (เรียกใช้เมื่อต้องการ)
| คำสั่ง | ความหมาย |
| :--- | :--- |
| `/ponytail-review` | รีวิวโค้ดที่แก้ (บั๊ก, security, load, โค้ดเกินจำเป็น) |
| `/ponytail-audit` | ตรวจทั้งโปรเจกต์และจัดลำดับสิ่งที่ควรแก้ก่อน |
| `/ponytail-debt` | รวบรวมคอมเมนต์ `shortcut:` ที่ค้างอยู่ในโปรเจกต์ |
| `/ponytail-gain` | แสดงผล benchmark ของ Ponytail |
| `/ponytail-task-to-pr` | ทำตั้งแต่โค้ดจนเปิด PR (ทำงานเฉพาะเมื่อพิมพ์เรียกเอง) |
| `/ponytail-help` | สรุปคำสั่งย่อ |

---

## ตัวแปรเสริม (Optional Environment Variables)

- `PONYTAIL_DEFAULT_MODE`: กำหนดโหมดเริ่มต้น (`lite`, `full`, `ultra`, `off`)
- `PONYTAIL_MAP=0`: ปิดการแนบ Codebase Map ตอนเริ่มแชท
- `PONYTAIL_SUBAGENT_MATCHER`: Regex กรองชื่อ subagent ที่ต้องการฉีดกฎ (เช่น `self|research`)

---

## ไฟล์ที่เพิ่มเฉพาะ Fork นี้ (Zero-Conflict Layout)

ไฟล์ทั้งหมดด้านล่างเป็นไฟล์ใหม่ ไม่ได้แก้ไขไฟล์ต้นฉบับของ `DietrichGebert/ponytail`:

- `ANTIGRAVITY.md` — คู่มือฉบับนี้
- `hooks.json` — ตัวลงทะเบียน Lifecycle Hooks ของ Antigravity
- `hooks/antigravity-hook.js` — Adapter เชื่อม `ponytail-config.js`, `ponytail-instructions.js`, `ponytail-map.js`
- `skills/ponytail-lite/SKILL.md`
- `skills/ponytail-full/SKILL.md`
- `skills/ponytail-ultra/SKILL.md`
- `skills/ponytail-off/SKILL.md`

### การอัปเดตจากต้นฉบับในอนาคต
1. ดึงอัปเดตล่าสุดจากต้นฉบับ (`upstream`: `https://github.com/DietrichGebert/ponytail.git`) มา merge เข้าสาขา `main` แล้ว push ขึ้น `origin` (`https://github.com/natta15/ponytail-agy.git`)
2. สั่ง `agy plugin install https://github.com/natta15/ponytail-agy` บนเครื่องที่ต้องการอัปเดตปลั๊กอิน
3. *(ข้อควรเช็คหลัง Merge)* หากต้นฉบับเปลี่ยนข้อความบรรทัด `Lazy code without its check is unfinished:` ใน `skills/ponytail/SKILL.md` ให้ตรวจ regex ใน `hooks/antigravity-hook.js` ให้ตรงกัน
