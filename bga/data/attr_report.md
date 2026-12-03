# Báo cáo Phân tích Tương quan Thứ hạng vs Thuộc tính Game (`dim_game`)

- **Cập nhật lúc:** `2026-11-27T04:22:54+00:00`
- **Khoảng dữ liệu:** `2025-08-27` → `2026-11-26`
- **Quy mô hợp lệ:** `3893` lượt chơi multiplayer / `1082` bàn (đã loại `13` bàn solo)
- **Thang điểm chuẩn hóa:** `perf_score = (table_size - rank) / (table_size - 1)` (`100%` = Hạng #1, `0%` = Hạng chót)

> **Lưu ý:** Nhóm cố định 4 người chơi (~30 tựa game): hệ số tương quan phản ánh xu hướng mô tả mang tính tham khảo, không phải kết luận nhân quả tuyệt đối.

## 1. Kiểm tra dữ liệu `dim_game` (Data Audit)
- **Game trong `fact_play` chưa có ở `dim_game`:** 6 nimmt!, Flip 7: With A Vengeance
- **Game trong `dim_game` còn trống thuộc tính:** Faraway (thiếu 4 cột), Splendor (thiếu 5 cột), Forest Shuffle : Smoky Mountains (thiếu 5 cột), Point City (thiếu 5 cột), Summy (thiếu 5 cột)

## 2. Ma trận Tương quan Spearman ρ (Match-level | Game-level)
| Thành viên | TB Perf | Complexity | Strategy | Luck | Interaction | Avg Duration |
|---|---:|---:|---:|---:|---:|---:|
| **Hoài Phan** (1040v) | 39.5% | `-0.16*` / `-0.53` | `-0.17*` / `-0.76` | `+0.14*` / `+0.57` | `+0.09*` / `+0.24` | `+0.00` / `-0.32` |
| **Thuỳ Vân** (734v) | 55.3% | `+0.08*` / `+0.41` | `-0.00` / `-0.09` | `-0.02` / `-0.28` | `+0.07` / `+0.28` | `+0.07*` / `+0.20` |
| **Tuấn Huy** (1068v) | 60.7% | `+0.02` / `+0.26` | `+0.02` / `+0.48` | `-0.03` / `-0.37` | `-0.01` / `+0.10` | `+0.04` / `+0.45` |
| **Xuân Đài** (1051v) | 47.8% | `+0.04` / `-0.16` | `+0.11*` / `+0.11` | `-0.06` / `+0.09` | `-0.09*` / `-0.61` | `-0.08*` / `-0.47` |

_Chú thích: giá trị đầu là Match-level (theo từng ván), sau dấu `/` là Game-level (mỗi game ≥3 ván tính 1 điểm). Dấu `*` = p < 0.05._

## 3. Tóm tắt Chân dung & Game lệch chuẩn từng Thành viên
### Hoài Phan — Avg Perf 39.5% · Win 18.3% · Last 39.2%
- Nhạy nhất với Chiến thuật: thứ hạng có xu hướng giảm khi chỉ số tăng (match-level ρ=-0.17, p=0.000, game-level ρ=-0.76).
- Điểm sáng: nhóm Tương tác · Cao (4–5) đạt 60.0% perf (+20.6% vs TB 39.4%, 30 ván).
- Dễ mất điểm: nhóm Chiến thuật · Cao (4–5) chỉ đạt 30.1% perf (-9.3% vs TB, 249 ván).
- **Vượt kỳ vọng (Game tủ):** Stella – Dixit Universe (62% vs 46%, 29v), Verso (57% vs 44%, 9v), My Shelfie: The Dice Game (51% vs 42%, 43v)
- **Dưới kỳ vọng (Kỵ rơ):** Aquatica (17% vs 35%, 4v), Castle Combo (28% vs 41%, 56v), The White Castle (18% vs 31%, 9v)

### Thuỳ Vân — Avg Perf 55.3% · Win 28.2% · Last 19.4%
- Nhạy nhất với Độ phức tạp: thứ hạng có xu hướng tốt hơn khi chỉ số tăng (match-level ρ=+0.08, p=0.038, game-level ρ=+0.41).
- Điểm sáng: nhóm Tương tác · Cao (4–5) đạt 66.2% perf (+10.8% vs TB 55.3%, 32 ván).
- Dễ mất điểm: nhóm Thời lượng TB · Nhanh (≤15p) chỉ đạt 49.8% perf (-5.6% vs TB, 200 ván).
- **Vượt kỳ vọng (Game tủ):** Stella – Dixit Universe (69% vs 56%, 29v), Fromage (65% vs 58%, 19v), 7 Wonders (62% vs 56%, 50v)
- **Dưới kỳ vọng (Kỵ rơ):** Gamme Logic (12% vs 51%, 11v), Habitats (22% vs 54%, 3v), FlipToons (33% vs 55%, 4v)

### Tuấn Huy — Avg Perf 60.7% · Win 38.8% · Last 20.0%
- Nhạy nhất với Thời lượng TB: thứ hạng có xu hướng tốt hơn khi chỉ số tăng (match-level ρ=+0.04, p=0.199, game-level ρ=+0.45).
- Điểm sáng: nhóm Thời lượng TB · Dài (>30p) đạt 76.5% perf (+15.8% vs TB 60.7%, 121 ván).
- Dễ mất điểm: nhóm Tương tác · Cao (4–5) chỉ đạt 53.1% perf (-7.5% vs TB, 32 ván).
- **Vượt kỳ vọng (Game tủ):** Parks (100% vs 62%, 3v), FlipToons (100% vs 62%, 4v), The White Castle (100% vs 68%, 9v)
- **Dưới kỳ vọng (Kỵ rơ):** Summy (33% vs 61%, 3v), Harmonies (52% vs 64%, 130v), Splendor (50% vs 61%, 6v)

### Xuân Đài — Avg Perf 47.8% · Win 25.0% · Last 30.6%
- Nhạy nhất với Chiến thuật: thứ hạng có xu hướng tốt hơn khi chỉ số tăng (match-level ρ=+0.11, p=0.000, game-level ρ=+0.11).
- Điểm sáng: nhóm Chiến thuật · Cao (4–5) đạt 50.2% perf (+2.4% vs TB 47.8%, 255 ván).
- Dễ mất điểm: nhóm Tương tác · Cao (4–5) chỉ đạt 34.9% perf (-12.9% vs TB, 32 ván).
- **Vượt kỳ vọng (Game tủ):** Point City (78% vs 48%, 6v), Habitats (75% vs 50%, 4v), Splendor (72% vs 48%, 6v)
- **Dưới kỳ vọng (Kỵ rơ):** The White Castle (18% vs 42%, 9v), Parks (28% vs 44%, 3v), Bunny Kingdom (32% vs 47%, 60v)
