#!/usr/bin/env python3
"""Generate a deterministic ISO/IEC 18004 Version 3-M QR SVG for a target URL."""

from pathlib import Path

TARGET_URL = "https://portfolio.xuandai.space/"
SIZE = 29
QUIET = 4
DATA_CODEWORDS = 44
EC_CODEWORDS = 26

# GF(256) tables with primitive polynomial 0x11d
GF_EXP = [0] * 512
GF_LOG = [0] * 256
x = 1
for i in range(255):
    GF_EXP[i] = x
    GF_LOG[x] = i
    x <<= 1
    if x & 0x100:
        x ^= 0x11D
for i in range(255, 512):
    GF_EXP[i] = GF_EXP[i - 255]


def gf_mul(a: int, b: int) -> int:
    if a == 0 or b == 0:
        return 0
    return GF_EXP[GF_LOG[a] + GF_LOG[b]]


def rs_generator(degree: int) -> list[int]:
    poly = [1]
    for i in range(degree):
        next_poly = [0] * (len(poly) + 1)
        factor = GF_EXP[i]
        for idx, coef in enumerate(poly):
            next_poly[idx] ^= coef
            next_poly[idx + 1] ^= gf_mul(coef, factor)
        poly = next_poly
    return poly


def rs_remainder(data: list[int], degree: int) -> list[int]:
    gen = rs_generator(degree)
    buf = list(data) + [0] * degree
    for i in range(len(data)):
        coef = buf[i]
        if coef != 0:
            for j in range(len(gen)):
                buf[i + j] ^= gf_mul(gen[j], coef)
    return buf[len(data):]


def encode_byte_mode(payload: bytes) -> list[int]:
    if len(payload) > 42:
        raise ValueError("Payload exceeds Version 3-M Byte capacity")
    bits: list[int] = []

    def push_bits(val: int, width: int) -> None:
        for shift in range(width - 1, -1, -1):
            bits.append((val >> shift) & 1)

    push_bits(0b0100, 4)  # Byte mode
    push_bits(len(payload), 8)
    for b in payload:
        push_bits(b, 8)

    max_bits = DATA_CODEWORDS * 8
    terminator_len = min(4, max_bits - len(bits))
    push_bits(0, terminator_len)
    while len(bits) % 8 != 0:
        bits.append(0)

    codewords = [
        int("".join(str(b) for b in bits[i : i + 8]), 2)
        for i in range(0, len(bits), 8)
    ]
    pad_bytes = (0xEC, 0x11)
    pad_idx = 0
    while len(codewords) < DATA_CODEWORDS:
        codewords.append(pad_bytes[pad_idx % 2])
        pad_idx += 1

    ec = rs_remainder(codewords, EC_CODEWORDS)
    return codewords + ec


def build_base_matrix() -> tuple[list[list[int | None]], list[list[bool]]]:
    grid: list[list[int | None]] = [[None] * SIZE for _ in range(SIZE)]
    locked = [[False] * SIZE for _ in range(SIZE)]

    def set_func(r: int, c: int, val: int) -> None:
        grid[r][c] = val
        locked[r][c] = True

    def place_finder(top: int, left: int) -> None:
        for dr in range(-1, 8):
            for dc in range(-1, 8):
                r, c = top + dr, left + dc
                if not (0 <= r < SIZE and 0 <= c < SIZE):
                    continue
                if dr in (-1, 7) or dc in (-1, 7):
                    set_func(r, c, 0)
                elif dr in (0, 6) or dc in (0, 6) or (2 <= dr <= 4 and 2 <= dc <= 4):
                    set_func(r, c, 1)
                else:
                    set_func(r, c, 0)

    place_finder(0, 0)
    place_finder(0, SIZE - 7)
    place_finder(SIZE - 7, 0)

    for i in range(8, SIZE - 8):
        val = 1 if i % 2 == 0 else 0
        set_func(6, i, val)
        set_func(i, 6, val)

    # Alignment pattern at (22, 22) for Version 3
    for dr in range(-2, 3):
        for dc in range(-2, 3):
            val = 1 if (abs(dr) == 2 or abs(dc) == 2 or (dr == 0 and dc == 0)) else 0
            set_func(22 + dr, 22 + dc, val)

    # Reserve format info cells & dark module
    for i in range(9):
        if i != 6:
            locked[8][i] = True
            locked[i][8] = True
    for i in range(SIZE - 8, SIZE):
        locked[8][i] = True
    for i in range(SIZE - 7, SIZE):
        locked[i][8] = True
    set_func(21, 8, 1)

    return grid, locked


def place_data_bits(grid: list[list[int | None]], locked: list[list[bool]], all_bytes: list[int]) -> None:
    bits = [(byte >> shift) & 1 for byte in all_bytes for shift in range(7, -1, -1)]
    bits.extend([0] * 7)  # Version 3 remainder bits
    bit_idx = 0
    col = SIZE - 1
    upward = True
    while col > 0:
        if col == 6:
            col -= 1
        for i in range(SIZE):
            r = (SIZE - 1 - i) if upward else i
            for c in (col, col - 1):
                if not locked[r][c]:
                    grid[r][c] = bits[bit_idx] if bit_idx < len(bits) else 0
                    bit_idx += 1
        col -= 2
        upward = not upward


def mask_predicate(mask_id: int, r: int, c: int) -> bool:
    return (
        (r + c) % 2 == 0,
        r % 2 == 0,
        c % 3 == 0,
        (r + c) % 3 == 0,
        (r // 2 + c // 3) % 2 == 0,
        (r * c) % 2 + (r * c) % 3 == 0,
        ((r * c) % 2 + (r * c) % 3) % 2 == 0,
        ((r + c) % 2 + (r * c) % 3) % 2 == 0,
    )[mask_id]


def format_bits(mask_id: int) -> int:
    data = (0b00 << 3) | mask_id  # ECC M = 00
    rem = data << 10
    for shift in range(14, 9, -1):
        if rem & (1 << shift):
            rem ^= 0x537 << (shift - 10)
    return ((data << 10) | rem) ^ 0x5412


def apply_mask_and_format(base_grid: list[list[int | None]], locked: list[list[bool]], mask_id: int) -> list[list[int]]:
    mat = [[0] * SIZE for _ in range(SIZE)]
    for r in range(SIZE):
        for c in range(SIZE):
            val = base_grid[r][c] or 0
            if not locked[r][c] and mask_predicate(mask_id, r, c):
                val ^= 1
            mat[r][c] = val

    fmt = format_bits(mask_id)
    coords_a = [
        (8, 0), (8, 1), (8, 2), (8, 3), (8, 4), (8, 5), (8, 7), (8, 8),
        (7, 8), (5, 8), (4, 8), (3, 8), (2, 8), (1, 8), (0, 8),
    ]
    coords_b = [
        (28, 8), (27, 8), (26, 8), (25, 8), (24, 8), (23, 8), (22, 8),
        (8, 21), (8, 22), (8, 23), (8, 24), (8, 25), (8, 26), (8, 27), (8, 28),
    ]
    for idx in range(15):
        bit = (fmt >> (14 - idx)) & 1
        r1, c1 = coords_a[idx]
        r2, c2 = coords_b[idx]
        mat[r1][c1] = bit
        mat[r2][c2] = bit
    return mat


def penalty_score(mat: list[list[int]]) -> int:
    score = 0
    for line in mat + [[mat[r][c] for r in range(SIZE)] for c in range(SIZE)]:
        run_color = line[0]
        run_len = 1
        for cell in line[1:]:
            if cell == run_color:
                run_len += 1
            else:
                if run_len >= 5:
                    score += 3 + (run_len - 5)
                run_color = cell
                run_len = 1
        if run_len >= 5:
            score += 3 + (run_len - 5)

    for r in range(SIZE - 1):
        for c in range(SIZE - 1):
            total = mat[r][c] + mat[r][c + 1] + mat[r + 1][c] + mat[r + 1][c + 1]
            if total in (0, 4):
                score += 3

    pattern_a = [1, 0, 1, 1, 1, 0, 1, 0, 0, 0, 0]
    pattern_b = [0, 0, 0, 0, 1, 0, 1, 1, 1, 0, 1]
    for line in mat + [[mat[r][c] for r in range(SIZE)] for c in range(SIZE)]:
        for i in range(SIZE - 10):
            seg = line[i : i + 11]
            if seg == pattern_a or seg == pattern_b:
                score += 40

    dark = sum(sum(row) for row in mat)
    pct = (dark * 100) / (SIZE * SIZE)
    score += int(abs(pct - 50) // 5) * 10
    return score


def render_svg(mat: list[list[int]]) -> str:
    dim = SIZE + QUIET * 2
    lines = [
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {dim} {dim}" width="220" height="220" shape-rendering="crispEdges" role="img" aria-label="QR code for {TARGET_URL}">',
        f'  <rect width="{dim}" height="{dim}" fill="#ffffff"/>',
    ]
    for r in range(SIZE):
        for c in range(SIZE):
            if mat[r][c] == 1:
                lines.append(f'  <rect x="{c + QUIET}" y="{r + QUIET}" width="1" height="1" fill="#111827"/>')
    lines.append("</svg>")
    return "\n".join(lines) + "\n"


def main() -> None:
    all_bytes = encode_byte_mode(TARGET_URL.encode("ascii"))
    base_grid, locked = build_base_matrix()
    place_data_bits(base_grid, locked, all_bytes)

    best_mat = min(
        (apply_mask_and_format(base_grid, locked, m) for m in range(8)),
        key=penalty_score,
    )
    out_path = Path(__file__).resolve().parent.parent / "assets" / "qr-portfolio.svg"
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(render_svg(best_mat), encoding="utf-8")
    print(f"Wrote {out_path} ({SIZE}x{SIZE} modules)")


if __name__ == "__main__":
    main()
