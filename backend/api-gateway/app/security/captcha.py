"""4443 客户面自适应滑动验证码核心逻辑。

第一性原理：滑块不提供身份认证，只区分「真人正常使用」与「自动化脚本批量探测工单号
/ 刷接口」。因此：
1. 仅对明确的高风险入口计数（解析/建档/建任务/认领/接管/按工单号读详情），
   绝不覆盖 bridge 数据面、WebSocket、健康检查与运维指标；
2. 仅当单会话或单出口 IP 在短时间内高频访问、或批量试探多个不同工单号时才要求验证，
   正常使用全程无感，不改变现有交互；
3. 缺口坐标 tx 只存 Redis，签名令牌仅含 jti/cid/exp，修复 5888 滑块把坐标明文放进
   base64 token、脚本直接解码即可读坐标的缺陷；
4. 挑战核销、频控与通过标记全部走 Redis，兼容网关多 worker；Redis 不可用时按
   fail-open 放行并记录告警，避免缓存抖动打断正常业务（该模块是纵深防御，不是鉴权）。
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import math
import re
import secrets
import struct
import time
import zlib
from typing import Any

WIDTH = 300
HEIGHT = 150
PIECE_SIZE = 42
TAB_RADIUS = 8
PIECE_CANVAS_W = PIECE_SIZE + TAB_RADIUS + 4

CHALLENGE_TTL_SECONDS = 120
PASS_TTL_SECONDS = 300
CHALLENGE_RATE_LIMIT = 10
TOLERANCE_PX = 6
MIN_DURATION_MS = 120
MAX_DURATION_MS = 60000

CHALLENGE_PREFIX = "captcha_chal."
WINDOW_SECONDS = 60
HIT_LIMIT_PER_MINUTE = 24
DISTINCT_CASE_LIMIT_PER_MINUTE = 10
IP_HIT_LIMIT_PER_MINUTE = 60
IP_DISTINCT_CASE_LIMIT_PER_MINUTE = 20

# 受保护高风险入口：(HTTP 方法, 精确路径或正则)。
# 白名单而非黑名单：新增数据面/运维路由默认不受影响；bridge 直传、票据下载、
# /api/health、/metrics、/ws、管理面 /api/v1/* 永不进入此表。
_PROTECTED_PATTERNS: tuple[tuple[str, re.Pattern[str]], ...] = (
    ("POST", re.compile(r"^/api/cases/resolve$")),
    ("POST", re.compile(r"^/api/cases/?$")),
    ("POST", re.compile(r"^/api/cases/Q[0-9]+/claim$")),
    ("GET", re.compile(r"^/api/cases/Q[0-9]+$")),
    ("GET", re.compile(r"^/api/conversations/case/Q[0-9]+$")),
    ("POST", re.compile(r"^/api/log-collect/tasks/?$")),
    ("POST", re.compile(r"^/api/log-collect/cases/[^/]+/sync-entry$")),
    ("POST", re.compile(r"^/api/log-collect/cases/[^/]+/takeover$")),
    ("POST", re.compile(r"^/api/acli-plugins/ticket$")),
)

_CASE_ID_PATTERN = re.compile(r"Q\d{8,}")


def is_protected_captcha_route(method: str, path: str) -> bool:
    """判断是否为需要频控/自适应挑战的客户面高风险入口。"""
    verb = method.upper()
    return any(verb == m and p.match(path) for m, p in _PROTECTED_PATTERNS)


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
    """将 RGBA bytearray 编码为标准 PNG 字节流（零第三方图像依赖）。"""
    stride = width * 4
    raw = bytearray()
    for y in range(height):
        raw.append(0)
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
    in_rect = 0 <= dx < PIECE_SIZE and 0 <= dy < PIECE_SIZE
    r_tab = TAB_RADIUS
    dist_right = (dx - PIECE_SIZE) ** 2 + (dy - PIECE_SIZE // 2) ** 2
    in_right_tab = dist_right <= r_tab * r_tab
    dist_top = (dx - PIECE_SIZE // 2) ** 2 + dy**2
    in_top_notch = dist_top <= (r_tab - 1) * (r_tab - 1)

    inside = (in_rect or in_right_tab) and not in_top_notch
    if not inside:
        return False, False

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
    seed = secrets.randbits(32)
    hue_shift = (seed % 360) / 360.0
    bg_r0 = int(45 + 45 * math.sin(hue_shift * 6.28))
    bg_g0 = int(95 + 50 * math.sin((hue_shift + 0.33) * 6.28))
    bg_b0 = int(155 + 60 * math.sin((hue_shift + 0.66) * 6.28))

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


def _sign(prefix: str, payload: dict[str, Any], secret: bytes) -> str:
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


def _secret(shared_token: str) -> bytes:
    """由共享内部令牌派生 HMAC 密钥，无需新增部署配置项。"""
    return hashlib.sha256(f"hci-4443-captcha:{shared_token}".encode()).digest()


def _scope(value: str) -> str:
    """把 cid / IP 收敛成定长、无特殊字符的 Redis key 片段。"""
    return hashlib.sha256((value or "unknown").encode("utf-8")).hexdigest()[:16]


def _bucket(now: int | None = None) -> int:
    return (int(time.time()) if now is None else now) // WINDOW_SECONDS


def _extract_case_id(path: str) -> str:
    """提取路径中的工单号，用于「批量试探不同工单号」判定。"""
    found = _CASE_ID_PATTERN.search(path or "")
    return found.group(0) if found else ""


async def _safe_incr(client: Any, key: str, expire_seconds: int) -> int:
    count = await client.incr(key)
    if count == 1:
        await client.expire(key, expire_seconds)
    return int(count)


async def _safe_sadd_card(client: Any, key: str, member: str, expire_seconds: int) -> int:
    await client.sadd(key, member)
    await client.expire(key, expire_seconds)
    return int(await client.scard(key))


def _pass_key(client_id: str, client_ip: str) -> str:
    """通过标记按 (会话, 出口 IP) 双绑定，避免 Cookie 换 IP 后复用放行。"""
    return f"captcha:pass:{_scope(client_id)}:{_scope(client_ip)}"


async def should_require_captcha(
    client: Any,
    *,
    client_id: str,
    client_ip: str,
    path: str,
    now: int | None = None,
) -> bool:
    """按会话与出口 IP 双维度判定是否触发滑块。

    Redis 不可用时返回 False（fail-open，不打断业务），由调用方记录告警。
    """
    if client is None:
        return False
    if await client.get(_pass_key(client_id, client_ip)):
        return False

    bucket = _bucket(now)
    case_id = _extract_case_id(path)
    ttl = WINDOW_SECONDS + 10

    try:
        cid_key = f"captcha:hit:cid:{_scope(client_id)}:{bucket}"
        cid_hits = await _safe_incr(client, cid_key, ttl)
        if cid_hits > HIT_LIMIT_PER_MINUTE:
            return True
        if case_id:
            cid_cases = await _safe_sadd_card(
                client, f"captcha:cases:cid:{_scope(client_id)}:{bucket}", case_id, ttl
            )
            if cid_cases > DISTINCT_CASE_LIMIT_PER_MINUTE:
                return True

        # 无 Cookie 脚本每次请求都会拿到新 client_id，单靠 cid 维度无法限速；
        # IP 维度阈值放宽到正常企业 NAT 出口不会误触，但足以挡住批量枚举。
        ip_key = f"captcha:hit:ip:{_scope(client_ip)}:{bucket}"
        ip_hits = await _safe_incr(client, ip_key, ttl)
        if ip_hits > IP_HIT_LIMIT_PER_MINUTE:
            return True
        if case_id:
            ip_cases = await _safe_sadd_card(
                client, f"captcha:cases:ip:{_scope(client_ip)}:{bucket}", case_id, ttl
            )
            if ip_cases > IP_DISTINCT_CASE_LIMIT_PER_MINUTE:
                return True
    except Exception:
        return False
    return False


async def create_challenge(
    client: Any,
    *,
    client_id: str,
    client_ip: str,
    shared_token: str,
    now: int | None = None,
) -> tuple[dict | None, str]:
    """生成一道拼图验证题；缺口坐标只写 Redis，不进入令牌。"""
    if client is None:
        return None, "captcha_unavailable"
    current = int(time.time()) if now is None else now
    cid_scope = _scope(client_id)
    ip_scope = _scope(client_ip)
    try:
        rate = await _safe_incr(client, f"captcha:chalrate:{cid_scope}:{_bucket(current)}", WINDOW_SECONDS)
        if rate > CHALLENGE_RATE_LIMIT:
            return None, "challenge_rate_limited"

        target_x = 70 + secrets.randbelow(166)  # [70, 235]
        target_y = 24 + secrets.randbelow(66)   # [24, 89]
        bg_uri, piece_uri = _render_puzzle_images(target_x, target_y)
        jti = secrets.token_hex(12)
        await client.set(
            f"captcha:chal:{jti}",
            json.dumps({"tx": target_x, "cid": cid_scope, "ip": ip_scope}, separators=(",", ":")),
            ex=CHALLENGE_TTL_SECONDS,
        )
        token = _sign(
            CHALLENGE_PREFIX,
            {"jti": jti, "cid": cid_scope, "ip": ip_scope, "exp": current + CHALLENGE_TTL_SECONDS},
            _secret(shared_token),
        )
    except Exception:
        return None, "captcha_unavailable"
    return {
        "challenge_token": token,
        "bg_image": bg_uri,
        "piece_image": piece_uri,
        "width": WIDTH,
        "height": HEIGHT,
        "piece_width": PIECE_CANVAS_W,
        "expires_in": CHALLENGE_TTL_SECONDS,
    }, ""


async def verify_challenge(
    client: Any,
    challenge_token: str,
    *,
    x: float,
    duration_ms: int,
    track: list,
    client_id: str,
    client_ip: str,
    shared_token: str,
    now: int | None = None,
) -> tuple[bool, str]:
    """一次性核销挑战，通过后写入短期通过标记并清空会话与 IP 频控窗口。"""
    if client is None:
        return False, "captcha_unavailable"
    current = int(time.time()) if now is None else now
    cid_scope = _scope(client_id)
    ip_scope = _scope(client_ip)
    claims, err = _verify(challenge_token, CHALLENGE_PREFIX, _secret(shared_token), now=current)
    if claims is None:
        return False, err
    if claims.get("cid") != cid_scope or claims.get("ip") != ip_scope:
        return False, "identity_mismatch"

    jti = str(claims.get("jti") or "")
    if not jti or not jti.isalnum():
        return False, "invalid_jti"
    chal_key = f"captcha:chal:{jti}"
    try:
        # GETDEL 保证多 worker 下挑战只能核销一次；测试假 Redis 同样实现该原语
        raw = await client.getdel(chal_key)
        if not raw:
            return False, "challenge_reused_or_expired"
        stored = json.loads(raw)
        if stored.get("cid") != cid_scope or stored.get("ip") != ip_scope:
            return False, "identity_mismatch"
        target_x = stored.get("tx")
        if not isinstance(target_x, (int, float)):
            return False, "invalid_challenge"

        if not isinstance(duration_ms, int) or duration_ms < MIN_DURATION_MS or duration_ms > MAX_DURATION_MS:
            return False, "invalid_behavior"
        if not isinstance(track, list) or len(track) < 3:
            return False, "invalid_track"
        if abs(float(x) - float(target_x)) > TOLERANCE_PX:
            return False, "position_mismatch"

        await client.set(_pass_key(client_id, client_ip), "1", ex=PASS_TTL_SECONDS)
        # 验证成功后清空双维度当前频控桶，避免通过滑块后立即撞旧计数导致反复弹窗
        bucket = _bucket(current)
        for key in (
            f"captcha:hit:cid:{cid_scope}:{bucket}",
            f"captcha:cases:cid:{cid_scope}:{bucket}",
            f"captcha:hit:ip:{ip_scope}:{bucket}",
            f"captcha:cases:ip:{ip_scope}:{bucket}",
        ):
            await client.delete(key)
    except Exception:
        return False, "captcha_unavailable"
    return True, ""
