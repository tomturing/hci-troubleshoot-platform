"""5888 Web 手动上传专用的滑动图形验证码与短期会话令牌模块。

设计约束：
1. 仅作用于 5888 首页的 `web_manual` 手动上传通道，不影响 P1/P2 `p1.v1.` 票据通道与管理读口；
2. 零外部依赖：仅使用 Python 标准库（zlib + struct + hmac + secrets）生成真实 RGBA PNG 位图，
   防止自动化脚本通过正则解析 SVG 源码直接读取缺口坐标；
3. 多 worker 兼容：挑战令牌与上传令牌均采用 HMAC-SHA256 无状态签名，一次性挑战 jti 通过
   文件原子创建（O_CREAT | O_EXCL）在多 worker 间防重放。
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import math
import os
import secrets
import struct
import time
import zlib
from collections import deque
from threading import Lock

WIDTH = 300
HEIGHT = 150
PIECE_SIZE = 42
TAB_RADIUS = 8
PIECE_CANVAS_W = PIECE_SIZE + TAB_RADIUS + 4

CHALLENGE_TTL_SECONDS = 120
WEB_TOKEN_TTL_SECONDS = 1800
TOLERANCE_PX = 6
MIN_DURATION_MS = 120
MAX_DURATION_MS = 60000

CHALLENGE_PREFIX = "wm_chal."
WEB_TOKEN_PREFIX = "wm.v1."

_RATE_LOCK = Lock()
_RATE_BUCKETS: dict[str, deque[float]] = {}
_RATE_WINDOW_SEC = 60.0
_RATE_MAX_HITS = 30


def _b64url_encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _b64url_decode(text: str) -> bytes:
    padding = "=" * (-len(text) % 4)
    return base64.urlsafe_b64decode(text + padding)


def _png_chunk(chunk_type: bytes, data: bytes) -> bytes:
    chunk = chunk_type + data
    crc = zlib.crc32(chunk) & 0xFFFFFFFF
    return struct.pack(">I", len(data)) + chunk + struct.pack(">I", crc)


def _encode_rgba_png(width: int, height: int, rgba: bytearray) -> bytes:
    """将 RGBA bytearray 编码为标准 PNG 字节流。"""
    stride = width * 4
    raw = bytearray()
    for y in range(height):
        raw.append(0)  # filter type 0 (None)
        start = y * stride
        raw.extend(rgba[start : start + stride])
    compressed = zlib.compress(bytes(raw), level=6)
    ihdr = struct.pack(">IIBBBBB", width, height, 8, 6, 0, 0, 0)
    return (
        b"\x89PNG\r\n\x1a\n"
        + _png_chunk(b"IHDR", ihdr)
        + _png_chunk(b"IDAT", compressed)
        + _png_chunk(b"IEND", b"")
    )


def _in_puzzle_piece(dx: int, dy: int) -> tuple[bool, bool]:
    """判断相对坐标 (dx, dy) 是否在拼图形状内，以及是否处于边框上。"""
    # 主体正方形 [0, PIECE_SIZE) x [0, PIECE_SIZE)
    # 右侧凸耳圆心在 (PIECE_SIZE, PIECE_SIZE // 2)，半径 TAB_RADIUS
    # 上侧凹槽圆心在 (PIECE_SIZE // 2, 0)，半径 TAB_RADIUS - 1
    in_rect = 0 <= dx < PIECE_SIZE and 0 <= dy < PIECE_SIZE
    r_tab = TAB_RADIUS
    dist_right = (dx - PIECE_SIZE) ** 2 + (dy - PIECE_SIZE // 2) ** 2
    in_right_tab = dist_right <= r_tab * r_tab
    dist_top = (dx - PIECE_SIZE // 2) ** 2 + dy**2
    in_top_notch = dist_top <= (r_tab - 1) * (r_tab - 1)

    inside = (in_rect or in_right_tab) and not in_top_notch
    if not inside:
        return False, False

    # 简化 2px 边缘判定：邻域任意一点不在内部即为边框
    is_edge = (
        dx <= 1
        or dy <= 1
        or (dx >= PIECE_SIZE - 2 and not in_right_tab)
        or dy >= PIECE_SIZE - 2
        or (in_right_tab and dist_right >= (r_tab - 2) ** 2)
        or (dist_top <= (r_tab + 1) ** 2 and dist_top > (r_tab - 1) ** 2)
    )
    return True, is_edge


def _render_puzzle_images(target_x: int, target_y: int) -> tuple[str, str]:
    """生成背景 PNG 与滑块 PNG 的 base64 data URI。"""
    # 随机色调，避免固定特征
    seed = secrets.randbits(32)
    hue_shift = (seed % 360) / 360.0
    bg_r0 = int(45 + 45 * math.sin(hue_shift * 6.28))
    bg_g0 = int(95 + 50 * math.sin((hue_shift + 0.33) * 6.28))
    bg_b0 = int(155 + 60 * math.sin((hue_shift + 0.66) * 6.28))

    # 几个随机几何装饰圆（仅增加视觉纹理与防简单模板匹配）
    circles = [
        (
            secrets.randbelow(WIDTH),
            secrets.randbelow(HEIGHT),
            18 + secrets.randbelow(28),
            (secrets.randbelow(80) - 40, secrets.randbelow(80) - 40, secrets.randbelow(80) - 40),
        )
        for _ in range(5)
    ]

    bg = bytearray(WIDTH * HEIGHT * 4)
    piece = bytearray(PIECE_CANVAS_W * HEIGHT * 4)

    for y in range(HEIGHT):
        fy = y / HEIGHT
        wave = int(14 * math.sin(y * 0.08 + (seed % 7)))
        row_off = y * WIDTH * 4
        p_row_off = y * PIECE_CANVAS_W * 4

        for x in range(WIDTH):
            fx = x / WIDTH
            r = max(0, min(255, int(bg_r0 + 85 * fx + 35 * fy + wave)))
            g = max(0, min(255, int(bg_g0 + 55 * fy + 30 * (1 - fx))))
            b = max(0, min(255, int(bg_b0 + 65 * (1 - fy) - wave)))

            for cx, cy, cr, (dr, dg, db) in circles:
                if (x - cx) ** 2 + (y - cy) ** 2 <= cr * cr:
                    r = max(0, min(255, r + dr))
                    g = max(0, min(255, g + dg))
                    b = max(0, min(255, b + db))

            # 微弱纹理噪点
            noise = ((x * 37 + y * 91 + seed) % 13) - 6
            r = max(0, min(255, r + noise))
            g = max(0, min(255, g + noise))
            b = max(0, min(255, b + noise))

            dx = x - target_x
            dy = y - target_y
            inside, is_edge = False, False
            if -2 <= dx < PIECE_CANVAS_W and -2 <= dy < PIECE_SIZE + 2:
                inside, is_edge = _in_puzzle_piece(dx, dy)

            idx = row_off + x * 4
            if inside:
                # 滑块图写入原始亮色纹理 + 白色边框
                px = dx + 2
                if 0 <= px < PIECE_CANVAS_W:
                    p_idx = p_row_off + px * 4
                    if is_edge:
                        piece[p_idx : p_idx + 4] = b"\xff\xff\xff\xf5"
                    else:
                        piece[p_idx] = min(255, r + 18)
                        piece[p_idx + 1] = min(255, g + 18)
                        piece[p_idx + 2] = min(255, b + 18)
                        piece[p_idx + 3] = 255

                # 背景图对应位置挖出半透明暗色缺口 + 亮描边
                if is_edge:
                    bg[idx] = 235
                    bg[idx + 1] = 245
                    bg[idx + 2] = 255
                    bg[idx + 3] = 255
                else:
                    bg[idx] = int(r * 0.38)
                    bg[idx + 1] = int(g * 0.38)
                    bg[idx + 2] = int(b * 0.38)
                    bg[idx + 3] = 255
            else:
                bg[idx] = r
                bg[idx + 1] = g
                bg[idx + 2] = b
                bg[idx + 3] = 255

    bg_b64 = base64.b64encode(_encode_rgba_png(WIDTH, HEIGHT, bg)).decode("ascii")
    piece_b64 = base64.b64encode(_encode_rgba_png(PIECE_CANVAS_W, HEIGHT, piece)).decode("ascii")
    return f"data:image/png;base64,{bg_b64}", f"data:image/png;base64,{piece_b64}"


def check_rate_limit(client_ip: str, action: str) -> bool:
    """轻量滑动窗口限流：防止单 IP 高频刷题或暴力穷举坐标。"""
    now = time.monotonic()
    key = f"{action}:{client_ip or 'unknown'}"
    with _RATE_LOCK:
        bucket = _RATE_BUCKETS.setdefault(key, deque())
        cutoff = now - _RATE_WINDOW_SEC
        while bucket and bucket[0] < cutoff:
            bucket.popleft()
        if len(bucket) >= _RATE_MAX_HITS:
            return False
        bucket.append(now)
        return True


def _sign(prefix: str, payload: dict, secret: bytes) -> str:
    raw = json.dumps(payload, separators=(",", ":"), sort_keys=True).encode("utf-8")
    body = _b64url_encode(raw)
    sig = hmac.new(secret, f"{prefix}{body}".encode("ascii"), hashlib.sha256).digest()
    return f"{prefix}{body}.{_b64url_encode(sig)}"


def _verify(token: str, prefix: str, secret: bytes, *, now: int | None = None) -> tuple[dict | None, str]:
    raw = (token or "").strip()
    if not raw.startswith(prefix):
        return None, "invalid_format"
    rest = raw[len(prefix) :]
    parts = rest.split(".")
    if len(parts) != 2 or not parts[0] or not parts[1]:
        return None, "invalid_format"
    body, sig_b64 = parts
    expected_sig = hmac.new(secret, f"{prefix}{body}".encode("ascii"), hashlib.sha256).digest()
    try:
        actual_sig = _b64url_decode(sig_b64)
    except Exception:
        return None, "invalid_signature"
    if not hmac.compare_digest(actual_sig, expected_sig):
        return None, "invalid_signature"
    try:
        claims = json.loads(_b64url_decode(body).decode("utf-8"))
    except Exception:
        return None, "invalid_payload"
    if not isinstance(claims, dict):
        return None, "invalid_payload"
    current = int(time.time()) if now is None else int(now)
    exp = claims.get("exp")
    if not isinstance(exp, int) or exp < current:
        return None, "expired"
    return claims, ""


def _consume_challenge_jti(jti: str, used_dir: str) -> bool:
    """利用 O_CREAT | O_EXCL 原子创建标记文件，确保挑战令牌在多 worker 下只能使用一次。"""
    if not jti or not jti.isalnum():
        return False
    os.makedirs(used_dir, exist_ok=True)
    marker = os.path.join(used_dir, f"chal_{jti}.used")
    try:
        fd = os.open(marker, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
        os.close(fd)
        return True
    except FileExistsError:
        return False
    except OSError:
        return False


def create_challenge(client_ip: str, secret: bytes, *, now: int | None = None) -> dict:
    """生成一道滑动拼图验证题与一次性挑战令牌。"""
    current = int(time.time()) if now is None else int(now)
    target_x = 70 + secrets.randbelow(166)  # [70, 235]
    target_y = 24 + secrets.randbelow(66)   # [24, 89]
    bg_uri, piece_uri = _render_puzzle_images(target_x, target_y)
    jti = secrets.token_hex(12)
    token = _sign(
        CHALLENGE_PREFIX,
        {
            "jti": jti,
            "tx": target_x,
            "ip": client_ip or "",
            "exp": current + CHALLENGE_TTL_SECONDS,
        },
        secret,
    )
    return {
        "challenge_token": token,
        "bg_image": bg_uri,
        "piece_image": piece_uri,
        "width": WIDTH,
        "height": HEIGHT,
        "piece_width": PIECE_CANVAS_W,
        "expires_in": CHALLENGE_TTL_SECONDS,
    }


def verify_challenge_and_issue_web_token(
    challenge_token: str,
    *,
    x: float,
    duration_ms: int,
    track: list,
    client_ip: str,
    secret: bytes,
    used_dir: str,
    now: int | None = None,
) -> tuple[str | None, str]:
    """核验滑块坐标与人类行为特征，通过后签发 web_manual 短期上传令牌。"""
    current = int(time.time()) if now is None else int(now)
    claims, err = _verify(challenge_token, CHALLENGE_PREFIX, secret, now=current)
    if claims is None:
        return None, err

    if str(claims.get("ip") or "") != str(client_ip or ""):
        return None, "ip_mismatch"

    jti = str(claims.get("jti") or "")
    if not _consume_challenge_jti(jti, used_dir):
        return None, "challenge_reused"

    # 人类拖动时间与轨迹基本校验
    if not isinstance(duration_ms, int) or duration_ms < MIN_DURATION_MS or duration_ms > MAX_DURATION_MS:
        return None, "invalid_behavior"
    if not isinstance(track, list) or len(track) < 3:
        return None, "invalid_track"

    target_x = claims.get("tx")
    if not isinstance(target_x, int):
        return None, "invalid_payload"
    if abs(float(x) - float(target_x)) > TOLERANCE_PX:
        return None, "position_mismatch"

    web_token = _sign(
        WEB_TOKEN_PREFIX,
        {
            "jti": secrets.token_hex(12),
            "chn": "web_manual",
            "ip": client_ip or "",
            "exp": current + WEB_TOKEN_TTL_SECONDS,
        },
        secret,
    )
    return web_token, ""


def verify_web_token(
    token: str,
    *,
    client_ip: str,
    secret: bytes,
    now: int | None = None,
) -> tuple[dict | None, str]:
    """校验 web_manual 上传会话令牌。"""
    claims, err = _verify(token, WEB_TOKEN_PREFIX, secret, now=now)
    if claims is None:
        return None, err
    if claims.get("chn") != "web_manual":
        return None, "invalid_channel"
    if str(claims.get("ip") or "") != str(client_ip or ""):
        return None, "ip_mismatch"
    return claims, ""
