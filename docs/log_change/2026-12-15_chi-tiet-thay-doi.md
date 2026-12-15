# Nhật ký chi tiết thay đổi — 2026-12-15

Phạm vi: toàn bộ công việc trong ngày 2026-12-15 trên repo `htnghia184/app-coaching` (frontend E-Master Personal Coaching), gồm đọc hiểu dự án, kiểm tra DB (chỉ đọc), thiết lập môi trường local, gộp PR, bổ sung tính năng cho coach và dọn branch.

Quy ước trạng thái: **PASS / FAIL / NOT EXECUTED** theo [AGENTS.md](../../AGENTS.md). "Đã commit" không đồng nghĩa "đã deploy"; "test local PASS" không đồng nghĩa "đúng trên production".

> Tài liệu này không chứa khóa, mật khẩu hay token. Repo là public.

---

## 1. Tóm tắt trạng thái cuối ngày

| Mục | Giá trị |
|---|---|
| Branch còn lại | chỉ `main` (cả GitHub lẫn máy local) |
| HEAD của `main` | `6107af5` |
| Commit đầu ngày | `30b7485` (commit thử quyền push) |
| Thay đổi so với đầu ngày | 92 file, +8556 / −70 (phần lớn do PR #14) |
| PR đã merge hôm nay | #14, #15 (và #13 được ghi nhận merged vì commit của nó nằm trong #14) |
| Ghi dữ liệu lên production | **Không** |
| SQL áp lên DB production | **Không** |

---

## 2. Dòng thời gian và thay đổi theo nhóm

### 2.1 Đọc hiểu dự án
- Đọc `AGENTS.md`, `docs/00_READ_ME_FIRST.md`, `docs/CODEBASE_MAP.md`, `docs/IMPLEMENTATION_STATUS.md`.
- Kết luận: app coaching 1-1 cho IELTS, Vite 6 / React 19 / TypeScript / Tailwind, backend Supabase dùng chung với `test.e-master.vn`; ba vai trò admin, coach (`teacher`), student.
- Trả lời các câu hỏi về chuyển backend (Turso, Neon, Firebase…): không đổi backend; khuyến nghị tách project Supabase riêng nếu cần cô lập DB.

### 2.2 Môi trường làm việc và quyền truy cập
- Tạo `.env.local` (file bị `.gitignore`) chỉ với `VITE_SUPABASE_URL` và `VITE_SUPABASE_PUBLISHABLE_KEY`. **Không** đưa service-role key vào bất kỳ file nào.
- Cài Supabase CLI làm devDependency; xử lý lỗi `npm audit fix --force` đã tự hạ `vite-plugin-pwa` từ `^2.0.0` xuống `^0.2.1` (hoàn tác `package.json` và `package-lock.json`).
- Đăng nhập CLI và link project `ypsggndvjzquionaapjs` (`supabase/.temp/project-ref`).

### 2.3 Truy vấn production — chỉ đọc
| Lệnh | Mục đích | Kết quả |
|---|---|---|
| `supabase projects list` | xác nhận tài khoản thấy project | thấy project, `ACTIVE_HEALTHY` |
| `supabase migration list --remote` | xem lịch sử migration | rỗng (migration 018 chạy thủ công, không có bản ghi) |
| `supabase db dump --linked` (schema `public`) | lấy cấu trúc thật | 26 bảng, 94 policy, 13 function |
| `supabase db dump --linked --schema storage` | lấy policy storage | 6 policy cho bucket `coaching-submissions` |

Phát hiện: hai lỗ hổng nêu trong audit 2026-11-25 **đã được vá trên DB thật** — quyền `UPDATE` của `authenticated` trên `profiles` chỉ còn các cột `full_name, avatar_url, phone, bio, certificates, target_score`; `handle_new_user()` luôn gán `student`.

Đọc logic hai RPC:
- `update_own_coaching_submission`: chỉ role `student`, chỉ bài của chính mình, chỉ khi `draft/submitted/revision_requested`.
- `review_coaching_submission`: chỉ role `teacher`, chỉ enrollment được gán, chỉ khi `submitted/revision_requested`; gắn phản hồi vào revision mới nhất.

### 2.4 Kiểm tra quyền push
- Commit `30b7485` ("test: kiểm tra quyền push") thêm rồi xóa `PUSH_TEST.md`. Mục đích duy nhất: thử quyền ghi vào `main`.

### 2.5 Phân tích branch và PR
- 11 branch remote ngoài `main`. Branch lớn nhất `codex/integrated-coaching-pilot-20261127` (PR #13, 87 commit) chứa toàn bộ công việc của 7 branch còn lại; hai branch `docs/*` chỉ là tài liệu; `security-profiles-role-hotfix` đã merge qua PR #5.
- Thử merge trong worktree riêng: không xung đột, typecheck/build PASS.
- Đối chiếu code với schema production: thiếu khoảng 19 RPC và 16 bảng (nằm trong 9 file SQL `*_review_only`, chưa áp dụng). Vì vậy **không** merge nguyên trạng.

### 2.6 PR #14 — "Integrated coaching pilot, module subsystem gated off by default" (merge `8bc4c62`)
Nội dung: đưa branch tích hợp vào `main` nhưng **tắt mặc định** toàn bộ hệ module/LO.

Thay đổi do phiên làm việc này thêm (commit `2077e26`, `3740c27`):
- `src/lib/features.ts` (mới): `modulesEnabled` (từ `VITE_ENABLE_MODULES`, mặc định tắt) và `prototypesEnabled` (chỉ dev server).
- `src/App.tsx`: route `/student/modules/*`, `/admin/modules*` chỉ đăng ký khi bật công tắc; route `/prototype/*`, `/local-pilot`, `/local-private-drafts` chỉ trên dev server.
- `src/pages/AdminEnrollment.tsx`, `StudentDashboard.tsx`, `CoachWorkspace.tsx`: ẩn link, loại task "IELTS micro-module" và nhánh review module khi công tắc tắt.
- `tests/*.test.mjs`, `scripts/*.mjs`: chốt an toàn "DB local ở cổng 54322 / Postgres 17.12" cho phép ghi đè bằng `LOCAL_DB_PORT`, `LOCAL_PG_VERSION_NUM` (mặc định giữ nguyên).
- `.env.example`: ghi chú `VITE_ENABLE_MODULES`.

Phần đi kèm từ branch tích hợp: `src/modules/*` (engine module), các trang prototype, 2 Edge Function (`supabase/functions/*`), 9 file SQL đề xuất, 8 file test, tài liệu (`PR13_CONTRACT_RECONCILIATION`, `INTEGRATED_PILOT_RELEASE_GATES`…), phát lại audio riêng tư trong màn review.

Không nằm sau công tắc: nút "Nghe" phát audio theo yêu cầu (signed URL, không lưu); `createTask` gửi `module_id: null` (cột đã có trên production).

### 2.7 Môi trường Supabase Local (chỉ phục vụ kiểm thử)
- Máy đã có stack Supabase Local của dự án khác (`codex-dien`) chiếm các cổng 54322–54324, 54327 → **không đụng tới**.
- Chạy stack riêng `codex-coaching`: API `54321`, DB `55322`, Studio `55323`, Mailpit `55324`, tắt analytics. Chỉnh `supabase/config.jsonc` cục bộ và đánh `skip-worktree` để không bị commit.
- Nạp schema production đã dump; thêm trigger `on_auth_user_created` (không nằm trong dump `public`), bucket `coaching-submissions` và 6 policy storage lấy từ production.
- Áp 9 file SQL đề xuất **chỉ trên DB local**, theo thứ tự: `coaching_core_lo` → `generic_module_persistence` → `generic_module_release_hardening` → `coaching_evidence_pinning` → `coaching_prescription_atomic` → `generic_module_outcome_contract` → `generic_module_private_drafts` → `ielts_module_engine` → `ielts_module_drafts_ISOLATED`.
- Tài khoản test giả (`*@example.invalid`, `*@e-master.vn` trên DB local) để đăng nhập thử. `.env.development.local` (bị ignore) trỏ app về DB local.

### 2.8 PR #15 — sửa và xóa task trong weekly plan (merge `0ee66a4`)
- `src/lib/coachingService.ts`: thêm `updateTask`, `deleteTask`; cả hai báo lỗi khi RLS lọc mất dòng thay vì im lặng.
- `src/pages/CoachWorkspace.tsx` (`TaskRow`): nút **Sửa** (form ngay trong task: tiêu đề, hướng dẫn, hạn nộp, bắt buộc; không đổi loại task/module/thứ tự) và nút **Xóa**.
- Không đổi DB: policy "Coaches manage assigned coaching tasks" đã đủ quyền.
- Lưu ý đã ghi trong PR: khóa ngoại `ON DELETE CASCADE` khiến xóa task xóa luôn bài nộp và revision; file đã tải lên không bị xóa khỏi kho lưu trữ.
- Test mới: `tests/coach-task-edit-delete-local.test.mjs`.

### 2.9 Hộp xác nhận ở giữa màn hình — commit `a4bdd73`
- `src/components/ConfirmDialog.tsx` (mới, dùng lại được): hộp bo tròn ở giữa, nền tối, biểu tượng cảnh báo, nút Hủy / Xác nhận; Esc hoặc bấm nền để hủy; con trỏ mặc định ở nút an toàn.
- `CoachWorkspace.tsx`: thay `window.confirm` của nút Xóa task bằng hộp này. Nội dung cảnh báo giữ nguyên.

### 2.10 Nút "Xóa phản hồi" của coach — commit `6107af5`
- `docs/proposed/coaching_clear_review_review_only.sql` (mới, **chưa áp lên production**): RPC `clear_coaching_submission_review(p_submission_id)`, `SECURITY DEFINER`, chỉ role `teacher` của enrollment được gán, chỉ khi bài `reviewed/revision_requested`; xóa phản hồi của lần chấm hiện tại ở bài nộp và revision mới nhất, đưa bài về `submitted`, xóa bản revision trùng do trigger `record_coaching_submission_revision` sinh ra. `EXECUTE` chỉ cho `authenticated`.
- `src/lib/coachingService.ts`: `clearSubmissionReview`.
- `src/pages/CoachWorkspace.tsx` (`ReviewPanel`): nút **Xóa phản hồi** trong khung "Phản hồi đã gửi" + `ConfirmDialog`.
- `src/lib/features.ts`: công tắc `clearFeedbackEnabled` (`VITE_ENABLE_CLEAR_FEEDBACK`, mặc định tắt).
- Test mới: `tests/coach-clear-review-local.test.mjs`.

### 2.11 Dọn branch
- Xóa 13 branch trên GitHub sau khi kiểm tra commit của chúng đã nằm trong `main` hoặc chỉ là bản cũ: `chatgpt/coach-first-handoff-20261127`, `chatgpt/issue-6-admin-student-demo`, `codex/coach-first-audit-20261127`, `codex/coach-first-lo-prototype-20261127`, `codex/coaching-core-interactive-20261127`, `codex/generic-four-module-engine-20261127`, `codex/ielts-module-engine`, `codex/integrated-coaching-pilot-20261127`, `codex/security-profiles-role-hotfix`, `docs/ai-context-audit-20261125`, `docs/integrated-pilot-context-20261215`, `docs/shared-context-20261125`, `release/integrated-pilot-local`. Các PR #1, #7–#12 tự đóng theo.
- Xóa `feat/coach-task-edit-delete` sau khi PR #15 merge.
- Tạo rồi xóa `new_feature` và `fix` (chưa có commit riêng).
- Bỏ stash cũ chứa thay đổi `.gitignore`/`supabase ^3.6.0` đã lỗi thời.
- Tắt Supabase Local và hàm Edge sau khi dùng xong.

### 2.12 Quy ước làm việc
- Theo yêu cầu: từ nay sửa trực tiếp trên `main`, không dùng branch/PR. Chỉ push khi người dùng yêu cầu; vẫn không chạy SQL/migration lên Supabase production nếu chưa được đồng ý. Đã ghi vào bộ nhớ của trợ lý.

---

## 3. Kiểm tra đã chạy

Tất cả chạy trên **Supabase Local**, không phải production.

| Kiểm tra | Kết quả |
|---|---|
| `npm run typecheck` | PASS |
| `npm run build` (công tắc tắt; route module/prototype không còn trong bundle) | PASS |
| `node --test tests/*.test.mjs` (gồm test tích hợp DB và Edge Function) | PASS 33/33 sau khi gộp PR #14 |
| Test sửa/xóa task | PASS |
| Test xóa phản hồi | PASS |
| Các test còn lại (trừ `coaching-core-local`, cần Edge Function) | PASS 34/34 |
| `scripts/e2e-smoke.mjs` | PASS 59/59 trên dữ liệu sạch |
| `scripts/e2e-slice-011.mjs` | PASS 24/24 |
| `scripts/e2e-slice-02.mjs` | PASS 15/15 |
| Bấm thử các nút Sửa / Xóa task / Xóa phản hồi bằng trình duyệt | **NOT EXECUTED** |
| Test E2E trình duyệt cho luồng giao bài → nộp → sửa → chấm lại | **NOT EXECUTED** |
| Kiểm tra bất cứ thứ gì trên production hoặc deployment Vercel | **NOT EXECUTED** |

Ghi chú: `e2e-smoke.mjs` lần chạy thứ hai trên cùng DB chỉ đạt 44/52 vì script dùng lại bài nộp đã chấm của lần trước; xóa dữ liệu E2E cũ thì đạt lại 59/59. Đây là hạn chế của script, không phải lỗi code.

---

## 4. Biến môi trường và công tắc mới

| Biến | Mặc định | Tác dụng | Điều kiện để bật |
|---|---|---|---|
| `VITE_ENABLE_MODULES` | tắt | Hệ module IELTS / LO (route, loại task, trang admin) | 9 file SQL được review, áp lên DB, nội dung module được duyệt |
| `VITE_ENABLE_CLEAR_FEEDBACK` | tắt | Nút "Xóa phản hồi" của coach | Áp `coaching_clear_review_review_only.sql` lên DB |
| `LOCAL_DB_PORT`, `LOCAL_PG_VERSION_NUM` | 54322 / 170012 | Chỉ cho test local | — |

---

## 5. Việc còn mở và rủi ro

1. **Production chưa có** các RPC/bảng của hệ module và RPC `clear_coaching_submission_review`. Cần owner review và áp SQL. Đến lúc đó hai công tắc phải để tắt.
2. Nội dung 4 module nháp chưa khớp file Word gốc, chưa được Nhựt duyệt; thời lượng audio chưa do server đo; chưa có review bảo mật SQL độc lập (xem `docs/PR13_CONTRACT_RECONCILIATION_2026-11-27.md`).
3. Xóa task xóa luôn bài nộp và revision (cascade), file đã tải lên thành file mồ côi trong storage. Có thể cân nhắc chặn xóa khi đã có bài nộp, hoặc chuyển sang lưu trữ.
4. Coach không xóa được file trong bucket (không có policy xóa), nên không dọn được file mồ côi.
5. `docs/CODEBASE_MAP.md` và `docs/IMPLEMENTATION_STATUS.md` **chưa được cập nhật** theo code mới trên `main` (có thể đang lỗi thời; ví dụ vẫn ghi lỗ hổng `profiles.role` là chưa xử lý).
6. [AGENTS.md](../../AGENTS.md) vẫn ghi "PR có review, không merge main khi chưa duyệt", khác quy ước mới "sửa thẳng trên main".
7. Bảo mật: service-role key của project production từng bị dán trong cuộc trò chuyện. **Nên rotate** key này ở Supabase Dashboard → Project Settings → API Keys. Publishable key vốn là key công khai nên không bắt buộc đổi.
8. Phát hiện sẵn có (chưa xử lý): các hàm `SECURITY DEFINER` được `GRANT` cho `anon`; chúng tự kiểm tra `auth.uid()` nên không phải lỗ hổng, nhưng có thể thu hẹp quyền `EXECUTE`. Leaked-password protection của Supabase Auth đang tắt (theo audit 2026-11-25).

---

## 6. Thiết lập cục bộ không nằm trong git

- `.env.local` — URL và publishable key production.
- `.env.development.local` — trỏ về DB local và bật hai công tắc khi chạy `npm run dev`. Xóa file này nếu muốn dev trên dữ liệu production.
- `supabase/config.jsonc` — chỉnh cổng cục bộ, đã `skip-worktree` (gỡ bằng `git update-index --no-skip-worktree supabase/config.jsonc`).
- `supabase/schema.sql`, `supabase/storage_schema.sql` — bản dump production, nằm trong `.git/info/exclude`.
