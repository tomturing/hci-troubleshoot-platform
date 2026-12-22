import base64
import fcntl
import hashlib
import hmac
import json
import logging
import os
import re
import secrets
import subprocess
import sys
import time
import uuid
import zipfile
from contextlib import contextmanager, suppress
from datetime import UTC, datetime, timedelta
from logging.handlers import RotatingFileHandler

import archive_index
import slider_captcha
from flask import Flask, g, jsonify, render_template, request, send_from_directory

# 初始化Flask应用
app = Flask(__name__, static_url_path='')

# 仅信任来自 127.0.0.1 的一跳代理头，保留真实客户端 IP（供票据与审计使用）
from werkzeug.middleware.proxy_fix import ProxyFix
app.wsgi_app = ProxyFix(app.wsgi_app, x_for=1)

# 配置日志
def configure_logging():
    # 创建日志目录
    log_dir = os.environ.get('ACLI_LOG_DIR', 'logs')  # 回归测试可指向隔离目录
    os.makedirs(log_dir, exist_ok=True)

    # 设置日志格式
    class TraceFilter(logging.Filter):
        """给每条日志注入本次请求的唯一调用链标识。

        非请求期（启动、定时任务）没有应用上下文，退回 '-'；可观测性组件
        自身异常绝不能拖垮日志主链路。
        """
        def filter(self, record):
            fn = globals().get('_trace_id')
            try:
                record.trace_id = fn() if fn else '-'
            except Exception:
                record.trace_id = '-'
            return True

    formatter = logging.Formatter(
        '%(asctime)s - %(levelname)s - trace=%(trace_id)s - %(message)s '
        '[in %(pathname)s:%(lineno)d]'
    )

    # 文件日志处理器 (自动轮转，每个文件10MB，保留5个备份)
    file_handler = RotatingFileHandler(
        os.path.join(log_dir, 'upload_server.log'),
        maxBytes=10 * 1024 * 1024,
        backupCount=5,
        encoding='utf-8'
    )
    file_handler.setFormatter(formatter)
    file_handler.setLevel(logging.INFO)
    file_handler.addFilter(TraceFilter())

    # 控制台日志处理器
    console_handler = logging.StreamHandler()
    console_handler.setFormatter(formatter)
    console_handler.setLevel(logging.INFO)
    console_handler.addFilter(TraceFilter())

    # 配置应用日志
    app.logger.setLevel(logging.INFO)
    app.logger.addHandler(file_handler)
    app.logger.addHandler(console_handler)

    # 禁用werkzeug默认日志
    werkzeug_logger = logging.getLogger('werkzeug')
    werkzeug_logger.setLevel(logging.WARNING)
    werkzeug_logger.addHandler(file_handler)

# 调用日志配置
configure_logging()

# 应用配置
# 路径支持环境变量覆盖，便于测试隔离与多实例部署（默认值保持生产行为）
UPLOAD_FOLDER = os.environ.get('ACLI_UPLOAD_FOLDER', '/sf/log')
TICKETS_ROOT = os.environ.get('ACLI_TICKETS_ROOT', '/sf/tickets')
_SAFE_TICKET_DIR_RE = re.compile(r'^[A-Za-z0-9._-]+$')
ALLOWED_EXTENSIONS = {'zip'}
MAX_FILE_SIZE = 100 * 1024 * 1024 * 1024  # 100GB：单个上传文件的总大小上限
MAX_REQUEST_SIZE = 50 * 1024 * 1024  # 单请求上限（分片 10MB + 表单开销，防止超大单请求）
FILENAME_PATTERN = r'^Q\d{13}\.zip$'  # 旧常量保留，仅用于兼容性断言
FILENAME_STRICT_PATTERN = r'Q[0-9]{13}\.zip'  # 严格 ASCII 数字 + 整体完全匹配
CASE_ID_PATTERN = r'Q([0-9]{8})[0-9]{5}'  # Q + 8 位日期 + 5 位序号
MIN_CASE_YEAR = 2000  # 发号规则年份下界：挡掉 1611/1794/1869 这类随机数字
MAX_CASE_YEAR_AHEAD = 3  # 上界留 3 年，避免误伤未来日期的历史工单
# 5888 是独立落盘服务，离线且无工单主数据源，无法自证某工单"真实存在"。
# 能自证的只有三层：① 发号规则；② 平台签发的 P1 票据 cid 与产物名一致；
# ③ 运维同步的白名单文件显式登记。白名单默认不启用：新工单刚创建时
# 5888 尚无归档，默认启用白名单会把全部新工单挡在门外，属不可用设计。
TICKET_WHITELIST_FILE = os.environ.get('ACLI_TICKET_WHITELIST_FILE', '').strip()
LEGACY_CASE_DIR_EXEMPT = os.environ.get('ACLI_LEGACY_CASE_DIR_EXEMPT', '1').strip() == '1'
LEGACY_MIN_BYTES = 1024 * 1024  # 历史归档豁免门槛：目录内至少 1MiB 真实 zip
# 限流只约束"造会话/造目录"的两个入口，不限 upload_chunk：2.8GB 包有
# 271 个分片，限分片等于误伤正常上传。跨 4 个 worker 用文件锁共享计数。
RATE_WINDOW_SEC = int(os.environ.get('ACLI_RATE_WINDOW_SEC', '60'))
RATE_LIMITS = {
    '/init_upload': int(os.environ.get('ACLI_RATE_INIT_MAX', '20')),
    '/precheck': int(os.environ.get('ACLI_RATE_PRECHECK_MAX', '120')),
}
RATE_STATE_FILE = os.environ.get('ACLI_RATE_STATE_FILE', '/tmp/acli_upload_rate_state.json')
# 单工单目录累计体积配额：把"单文件 100GB"的灌盘风险压到目录级。
MAX_CASE_DIR_BYTES = int(os.environ.get('ACLI_MAX_CASE_DIR_BYTES', str(30 * 1024 ** 3)))
CHUNK_SIZE = 10 * 1024 * 1024  # 10MB chunks
TEMP_FOLDER = os.environ.get('ACLI_TEMP_FOLDER', '/tmp/acli_upload_chunks')
SESSION_STORE = os.environ.get('ACLI_SESSION_STORE', '/tmp/acli_upload_sessions')  # 上传会话存储目录
SESSION_EXPIRE_HOURS = 24  # 会话过期时间(小时)
PROCESS_SCRIPT = os.environ.get(
    'ACLI_PROCESS_SCRIPT',
    os.path.join(os.path.dirname(os.path.abspath(__file__)), 'process_upload.py'),
)  # 独立处理脚本：合片 / MD5 / 移动归档
# 完整工单状态查询与停滞判定阈值（支撑 P1 静默丢包检测与平台批量对账）
STALL_THRESHOLD_SECONDS = int(os.environ.get('ACLI_UPLOAD_STALL_SECONDS', '300'))
PROCESSING_STALL_THRESHOLD_SECONDS = int(os.environ.get('ACLI_PROCESSING_STALL_SECONDS', '1800'))
BATCH_STATUS_MAX_CASES = int(os.environ.get('ACLI_BATCH_STATUS_MAX_CASES', '50'))
ALLOWED_UPLOAD_SOURCES = frozenset({'p1_ticket', 'acli_direct', 'p2_relay', 'web_manual', 'unknown'})
TASK_ID_PATTERN = r'[A-Za-z0-9._-]{1,64}'

# 本次代码版本标记：app.py 自身的 mtime。部署用同目录 mv 原子替换，文件一变
# mtime 就变；worker 不 preload，换文件后新 worker 重新 import 才会拿到新值。
# 用途：`/healthz` 回报它，轮换脚本据此判断"这个 worker 加载的是哪一版代码"，
# 不再依赖"本次新增了哪个端点"这种一错就静默误报成功的约定。
try:
    _BUILD_ID = str(int(os.path.getmtime(os.path.abspath(__file__))))
except OSError:  # pragma: no cover - 只在文件系统异常时发生
    _BUILD_ID = 'unknown'

# 全局读口令（服务端读口）：只由运维通过环境变量注入，绝不写进页面/日志/测试固定值。
# 与上传票据完全分离：写口（precheck/init_upload/upload_chunk/upload_status）只认
# 平台签发的 p1.v1. 票据，全局口令拿到也打不开写口。
AUTH_TOKEN = os.environ.get('ACLI_UPLOAD_TOKEN', '')

# ── P1 直传票据（2026-11-03）───────────────────────────────────────────────
# 设计边界：
# - 只验签、不回查平台：回查会把"5888 能否访问平台"变成新的单点故障；
# - 票据绑定产物名：init_upload 阶段即校验，防止拿 A 工单的票据传 B 的包；
# - 票据自描述权限/通道/任务号/期望摘要（2026-12-09，SRC-2026-6674）：
#   写口的一切来源判定都从票据派生，客户端表单字段只当"声明"被校验。
# 与平台侧 backend/case-service/app/services/p1_ticket.py 必须逐字节一致。
P1_TICKET_SECRET = os.environ.get('ACLI_P1_TICKET_SECRET', '').strip()
P1_TICKET_PREFIX = 'p1.v1.'
P1_TICKET_CLOCK_SKEW = 300  # 平台与本机时钟未强制对齐，留 5 分钟宽限

# ── 严格鉴权（2026-12-09，SRC-2026-6674）────────────────────────────────────
# 第一性原理：只有"改变 5888 持久状态"的请求才需要写权限；写权限的唯一可信
# 来源是平台签发的 per-task 票据。读口不改变状态，允许票据或全局 Bearer。
# 已删除的历史后门（对抗性审查逐条攻击后确认不可用）：
#   1. 首页内联全局 token（页面 = 公开，等于把口令发给所有人）；
#   2. ?token=<token> query 凭据（会进 access log / Referer / 浏览器历史）；
#   3. ACLI_P1_REQUIRE_AUTH=0 阶段的"完全无认证头即匿名放行"；
#   4. "AUTH_TOKEN 为空即 open"——密钥缺失必须 fail-closed，绝不放行。
PUBLIC_EXACT_PATHS = frozenset({'/', '/healthz', '/web/captcha', '/web/captcha/verify'})
WRITE_EXACT_PATHS = frozenset({'/precheck', '/init_upload', '/upload_chunk'})
WRITE_PATH_PREFIXES = ('/upload_status/',)
BATCH_PATH = '/cases/status/batch'
# 旧票据（无 perm）视为仅 upload：兼容滚动升级，但绝不隐式获得 force/覆盖能力。
DEFAULT_TICKET_PERMISSIONS = ('upload',)


def _is_public_path(path):
    return path in PUBLIC_EXACT_PATHS or path.startswith('/static/')


def _is_write_path(path):
    return path in WRITE_EXACT_PATHS or path.startswith(WRITE_PATH_PREFIXES)


app.logger.info('[AUTH] 双轨鉴权模式：P1/P2 写口严格校验 p1.v1. 票据，5888 Web 手动上传免票据放行')


def _p1_b64url_decode(text):
    padding = '=' * (-len(text) % 4)
    return base64.urlsafe_b64decode(text + padding)


def verify_p1_ticket(token, filename=None, now=None):
    """校验 P1 票据，返回 (claims, error_code)。

    error_code 与平台侧 P1TicketError.code 同名，便于两侧排障时对同一串。
    """
    if not P1_TICKET_SECRET:
        return None, 'disabled'
    raw = (token or '').strip()
    if not raw:
        return None, 'empty'
    if not raw.startswith(P1_TICKET_PREFIX):
        return None, 'not_ticket'
    body = raw[len(P1_TICKET_PREFIX):]
    encoded, _, signature = body.rpartition('.')
    if not encoded or not signature:
        return None, 'malformed'
    signing_input = P1_TICKET_PREFIX + encoded
    expected = hmac.new(
        P1_TICKET_SECRET.encode('utf-8'),
        signing_input.encode('ascii'),
        hashlib.sha256,
    ).hexdigest()
    if not hmac.compare_digest(signature, expected):
        return None, 'bad_signature'
    try:
        payload = json.loads(_p1_b64url_decode(encoded))
    except Exception:
        return None, 'malformed'
    if not isinstance(payload, dict):
        return None, 'malformed'
    if int(payload.get('v') or 0) != 1:
        return None, 'unsupported_version'
    expires_at = int(payload.get('exp') or 0)
    current = int(now if now is not None else time.time())
    if current > expires_at + P1_TICKET_CLOCK_SKEW:
        return None, 'expired'
    case_id = str(payload.get('cid') or '')
    ticket_filename = str(payload.get('fn') or '')
    if not case_id:
        return None, 'malformed'
    if filename is not None and ticket_filename != filename:
        return None, 'filename_mismatch'
    # 增量 claims（SRC-2026-6674）：全部可选，旧票据走默认值。
    # perm 缺省 = 仅 upload、无 force；伪造 perm 改不了签名（HMAC 覆盖整个载荷）。
    raw_perms = payload.get('perm')
    if raw_perms is None:
        permissions = list(DEFAULT_TICKET_PERMISSIONS)
    elif isinstance(raw_perms, (list, tuple)):
        permissions = []
        for item in raw_perms:
            value = str(item).strip()
            if value and value not in permissions:
                permissions.append(value)
    else:
        permissions = list(DEFAULT_TICKET_PERMISSIONS)

    def _optional(key):
        value = str(payload.get(key) or '').strip()
        return value or None

    return {
        'case_id': case_id,
        'filename': ticket_filename,
        'exp': expires_at,
        'jti': str(payload.get('jti') or ''),
        'permissions': permissions,
        'task_id': _optional('tid'),
        'channel': _optional('chn'),
        'expected_sha256': _optional('sha'),
    }, ''


def _p1_request_filename():
    """从请求里取"这次上传的是哪个产物"，取不到返回 None（只验签不绑名）。

    init_upload / upload_chunk 从表单取；archive_status / upload_progress 从查询串取；
    case_status 从查询串 case_id 推导为 {case_id}.zip，确保 P1 票据不能跨工单查询。
    """
    filename = request.form.get('filename')
    if not filename:
        filename = request.args.get('filename')
    filename = (filename or '').strip()
    if filename:
        return filename
    case_id = (request.args.get('case_id') or '').strip()
    if case_id:
        return f'{case_id}.zip'
    return None

app.config['UPLOAD_FOLDER'] = UPLOAD_FOLDER
app.config['MAX_CONTENT_LENGTH'] = MAX_REQUEST_SIZE
app.config['TEMP_FOLDER'] = TEMP_FOLDER
app.config['SESSION_STORE'] = SESSION_STORE

# 注意：合片、MD5 计算、移动归档均已移交独立进程 PROCESS_SCRIPT。
# 这些操作耗时长且阻塞（大文件可达数十分钟），若放在 gevent worker 内执行
# 会阻塞事件循环导致心跳超时，master 会杀掉 worker（历史上 80GB 上传即因此失败）。

# 确保所有目录存在
os.makedirs(UPLOAD_FOLDER, exist_ok=True)
os.makedirs(TEMP_FOLDER, exist_ok=True)
os.makedirs(SESSION_STORE, exist_ok=True)

def log_operation(action, details):
    """记录关键操作日志"""
    client_ip = request.remote_addr
    user_agent = request.headers.get('User-Agent', 'unknown')

    log_message = f"[OPERATION] {action} - Client: {client_ip} - UA: {user_agent} - Details: {details}"
    app.logger.info(log_message)

def allowed_file(filename):
    """检查文件扩展名是否合法"""
    return '.' in filename and \
           filename.rsplit('.', 1)[1].lower() in ALLOWED_EXTENSIONS

def _trace_id():
    """本次请求的唯一调用链标识；非请求期返回 '-'。"""
    try:
        return getattr(g, 'trace_id', '') or '-'
    except RuntimeError:
        return '-'


def validate_filename(filename):
    r"""严格校验产物名：只允许 ASCII 数字 + 13 位 + 整体完全匹配。

    旧实现 re.match(r'^Q\d{13}\.zip$') 有三处漏洞：
      1) \d 默认匹配 Unicode 数字，阿拉伯数字串可绕过位数校验；
      2) $ 允许结尾有一个换行符，配合 init_upload 未 strip 会落成畸形目录；
      3) re.match 只从头匹配，不要求整体匹配。
    """
    return (isinstance(filename, str)
            and re.fullmatch(FILENAME_STRICT_PATTERN, filename) is not None)


def case_id_of(filename):
    """从已校验的产物名取工单号。"""
    return filename[: -len('.zip')]


def _log_guard(event, **fields):
    """安全判定统一结构化日志：链路 + 指标 + 判定依据。"""
    parts = ' '.join(f'{k}={v}' for k, v in fields.items())
    app.logger.warning(f'[GUARD] {event} ip={request.remote_addr} {parts}')


_WHITELIST_CACHE = {'path': None, 'mtime': None, 'ids': None}


def _load_ticket_whitelist():
    """加载运维同步的工单白名单；文件不存在返回 None（退化为规则模式）。"""
    if not TICKET_WHITELIST_FILE:
        return None
    try:
        st = os.stat(TICKET_WHITELIST_FILE)
    except OSError:
        return None
    cache = _WHITELIST_CACHE
    if cache['path'] == TICKET_WHITELIST_FILE and cache['mtime'] == st.st_mtime_ns:
        return cache['ids']
    ids = set()
    with open(TICKET_WHITELIST_FILE, encoding='utf-8') as f:
        for line in f:
            value = line.strip()
            if value and not value.startswith('#'):
                ids.add(value)
    cache.update(path=TICKET_WHITELIST_FILE, mtime=st.st_mtime_ns,
                 ids=frozenset(ids))
    return cache['ids']


def _case_id_date_valid(case_id):
    """发号规则：日期段必须是真实日历日期，且年份落在合理区间。

    只判"合法日历日期"不够：随机 13 位数字的前 8 位有相当概率凑成
    16110722、18691120 这类合法但绝无可能是工单的日期，必须加年份过滤。
    上界用"今年 +3 年"而非"不晚于今天"，否则现场真实归档
    Q2027102700999（635MB）会被误挡，客户无法重传。
    """
    m = re.fullmatch(CASE_ID_PATTERN, case_id)
    if m is None:
        return False
    try:
        day = datetime.strptime(m.group(1), '%Y%m%d').date()
    except ValueError:
        return False
    return MIN_CASE_YEAR <= day.year <= datetime.now().year + MAX_CASE_YEAR_AHEAD


def _legacy_archived_case(case_id):
    """历史归档豁免：目录已存在且含 >=1MiB 真实 zip 才放行。

    现场存在格式不合规但确为真实产物的历史目录（Q2026199991160 290MB、
    Q2027102700999 635MB），一刀切会挡掉这些工单的重传与核验。
    """
    if not LEGACY_CASE_DIR_EXEMPT:
        return False
    case_dir = os.path.join(app.config['UPLOAD_FOLDER'], case_id)
    if not os.path.isdir(case_dir):
        return False
    total = 0
    for entry in os.scandir(case_dir):
        try:
            if entry.is_file() and entry.name.endswith('.zip'):
                total += entry.stat().st_size
        except OSError:
            continue
        if total >= LEGACY_MIN_BYTES:
            return True
    return False


def validate_case_id(filename):
    """返回 (是否放行, 判定模式, 原因)。三层证据按可用性优先叠加。"""
    case_id = case_id_of(filename)
    claims = getattr(g, 'p1_claims', None)
    if claims:
        if claims.get('case_id') != case_id:
            return False, 'p1_ticket', '票据工单号与产物名不一致'
        return True, 'p1_ticket', '平台票据确认'
    allowed = _load_ticket_whitelist()
    if allowed is not None:
        hit = case_id in allowed
        return hit, 'whitelist', ('名单命中' if hit else '名单未登记')
    if _case_id_date_valid(case_id):
        return True, 'issue_rule', '日期段合法'
    if _legacy_archived_case(case_id):
        return True, 'legacy_archive', '已有真实归档豁免'
    return False, 'issue_rule', '工单号不符合平台发号规则'


@contextmanager
def _rate_state_lock():
    """跨 gunicorn worker 的文件锁：进程内计数会被 4 个 worker 各算一份。"""
    parent = os.path.dirname(RATE_STATE_FILE) or '.'
    os.makedirs(parent, exist_ok=True)
    with open(RATE_STATE_FILE + '.lock', 'w') as lf:
        fcntl.flock(lf, fcntl.LOCK_EX)
        yield


def check_rate_limit(path):
    """固定窗口计数，返回 (是否放行, 当前计数, 上限)。"""
    limit = RATE_LIMITS.get(path)
    if not limit or limit <= 0:
        return True, 0, 0
    key = '{}|{}'.format(path, request.remote_addr or '-')
    window = int(time.time()) // RATE_WINDOW_SEC
    try:
        with _rate_state_lock():
            try:
                with open(RATE_STATE_FILE, encoding='utf-8') as f:
                    state = json.load(f)
            except (OSError, ValueError):
                state = {}
            if not isinstance(state, dict):
                state = {}
            # 只保留当前窗口与上一窗口，避免状态文件无限增长
            state = {k: v for k, v in state.items()
                     if isinstance(v, list) and len(v) == 2 and v[0] >= window - 1}
            cur_window, count = state.get(key, [window, 0])
            if cur_window != window:
                cur_window, count = window, 0
            count += 1
            state[key] = [cur_window, count]
            tmp = RATE_STATE_FILE + '.tmp'
            with open(tmp, 'w', encoding='utf-8') as f:
                json.dump(state, f)
            os.replace(tmp, RATE_STATE_FILE)
        return count <= limit, count, limit
    except Exception as e:
        # 限流组件故障：可用性优先放行，但留降级告警，绝不静默失效
        app.logger.error(f'[GUARD] rate_limit_degraded err={e}')
        return True, -1, limit


def _case_dir_bytes(case_dir):
    """统计单个工单目录内所有普通文件的累计体积。"""
    if not os.path.isdir(case_dir):
        return 0
    total = 0
    for entry in os.scandir(case_dir):
        try:
            if entry.is_file():
                total += entry.stat().st_size
        except OSError:
            continue
    return total


def check_case_dir_quota(filename, file_size):
    """返回 (已用字节, 加本次声明后是否仍在配额内)。"""
    case_dir = os.path.join(app.config['UPLOAD_FOLDER'], case_id_of(filename))
    used = _case_dir_bytes(case_dir)
    return used, used + int(file_size) <= MAX_CASE_DIR_BYTES


@app.before_request
def _assign_trace_id():
    """请求入口：优先复用上游 X-Request-ID，否则自签，贯穿日志与响应头。"""
    incoming = (request.headers.get('X-Request-ID') or '').strip()
    g.trace_id = re.sub(r'[^A-Za-z0-9._-]', '', incoming)[:64] or uuid.uuid4().hex
    g.request_start = time.time()


@app.before_request
def _enforce_upload_guards():
    """限流先于鉴权：扫描器高频打点时不必再走一遍凭据判定。"""
    if request.path not in RATE_LIMITS:
        return
    allowed, count, limit = check_rate_limit(request.path)
    if not allowed:
        _log_guard('rate_limited', path=request.path, count=count, limit=limit,
                   window=RATE_WINDOW_SEC, metric='rate_reject_total')
        return jsonify({'error': 'Too many requests',
                        'retry_after': RATE_WINDOW_SEC}), 429


@app.after_request
def _finalize_request_trace(response):
    """请求出口：回写调用链 + 结构化指标日志。"""
    tid = _trace_id()
    response.headers['X-Request-ID'] = tid
    response.headers['X-Trace-ID'] = tid
    cost = (time.time() - getattr(g, 'request_start', time.time())) * 1000
    app.logger.info(
        f'[REQ] ip={request.remote_addr} method={request.method} path={request.path} '
        f'status={response.status_code} cost_ms={cost:.1f} metric=request_total'
    )
    return response



def _session_lock_path(upload_id):
    """会话文件锁路径（与 JSON 同目录，按 upload_id 区分）"""
    return os.path.join(app.config['SESSION_STORE'], f"{upload_id}.lock")


# ── 断点续传（2026-11-09）───────────────────────────────────────────────
# 背景：init_upload 原本每次生成新 upload_id，前端也从第 0 片重新排队。
# 实测客户传到 2.18GB 后链路中断，刷新页面即 2.18GB 白传——"支持断点续传"
# 只对"暂停/继续"这一种情况成立。
# 修法：以 (filename, file_size, client_mtime) 定位同一文件的未完成会话，
# 复用 upload_id 并回传已收分片，前端只补缺失片。
# 为什么三个键都要：
#   filename     —— 区分工单产物；
#   file_size    —— 区分同一工单的不同收集批次；
#   client_mtime —— 区分"同名同大小的重新收集"（文件没变则 mtime 不变）。
# mtime 缺失时退回 filename+file_size（兼容旧会话与拿不到 mtime 的浏览器），
# 这条回退只接受"已有分片且未过期"的会话：宁可多传一片，也不接错一个包。

RESUME_INDEX_LOCK = 'resume_index.lock'


def _resume_index_lock_path():
    return os.path.join(app.config['SESSION_STORE'], RESUME_INDEX_LOCK)


@contextmanager
def _session_index_lock():
    """把「扫描已有会话 + 决定复用/新建」串行化。

    不加锁时两个并发的 init 都可能判定"没有可续传会话"，各自建一个
    upload_id，客户侧就等于什么都没续上。
    """
    with open(_resume_index_lock_path(), 'w') as lf:
        fcntl.flock(lf, fcntl.LOCK_EX)
        yield


def _chunk_total_for(file_size):
    """按 CHUNK_SIZE 推算总分片数（与前端 Math.ceil 口径一致）"""
    size = int(file_size or 0)
    return max(1, (size + CHUNK_SIZE - 1) // CHUNK_SIZE)


def _receivable_chunks(session_data):
    """滤掉"会话里有记录但文件已不在"的分片，并重算 uploaded_size。

    分片可能被 lifecycle_clean 或人工清理删掉；若只信会话 JSON 里的计数，
    续传会漏传这些片，一直到合片阶段才报"大小不符"，白等一轮。
    """
    chunks = session_data.get('chunks') or {}
    alive = {}
    total = 0
    for key, path in chunks.items():
        try:
            size = os.path.getsize(path)
        except OSError:
            continue
        alive[str(key)] = path
        total += size

    if len(alive) != len(chunks):
        app.logger.warning(
            f"续传会话 {session_data.get('upload_id')} 有 "
            f"{len(chunks) - len(alive)} 个分片文件已丢失，按剩余 {len(alive)} 片计算")
        session_data['chunks'] = alive
    session_data['uploaded_size'] = total
    return session_data


def find_resumable_session(filename, file_size, client_mtime=None):
    """找一个能接着传的未完成会话，没有则返回 None。

    只认非终态（done/failed/pending 之外）、未过期、且至少已收一片的会话。
    同一工单可能有多条历史会话，取 last_updated 最新的一条；
    带 mtime 精确命中的优先于仅按文件名+体积命中的。
    """
    session_dir = app.config['SESSION_STORE']
    now = datetime.now()
    best = None
    best_last = None
    best_exact = False

    try:
        names = os.listdir(session_dir)
    except OSError as e:
        app.logger.error(f"扫描会话目录失败: {str(e)}")
        return None

    for name in names:
        if not name.endswith('.json'):
            continue
        try:
            with open(os.path.join(session_dir, name)) as f:
                data = json.load(f)
        except Exception:
            continue

        if data.get('filename') != filename:
            continue
        if int(data.get('file_size') or -1) != int(file_size):
            continue
        if data.get('status') in ('done', 'failed', 'pending'):
            continue
        if not data.get('chunks'):
            continue

        try:
            last = datetime.fromisoformat(data['last_updated'])
        except Exception:
            last = now
        if (now - last) > timedelta(hours=SESSION_EXPIRE_HOURS):
            continue

        data = _receivable_chunks(data)
        if not data['chunks']:
            continue

        stored_mtime = str(data.get('client_mtime') or '').strip()
        if client_mtime is not None and stored_mtime:
            # 双方都有 mtime：必须完全相等，否则是"同名同大小但重新收集"的另一个包，
            # 接上去就会产出内容错乱的归档。
            if stored_mtime != str(client_mtime):
                continue
            exact = True
        else:
            # 旧版本会话没有 mtime 字段，或浏览器拿不到 lastModified：
            # 只能按文件名+体积回退匹配，并把它排在精确命中之后。
            exact = False

        if best is None or exact or (not best_exact and last > best_last):
            best, best_last, best_exact = data, last, exact

    if best is not None:
        app.logger.info(
            f"命中可续传会话: id={best.get('upload_id')} file={filename} "
            f"size={file_size} 已收={len(best['chunks'])} "
            f"匹配={'exact' if best_exact else 'filename+size'}")
    return best


def find_completed_session(filename, file_size):
    """同一文件是否已经有"合片成功"的会话。

    用途：断线重连时前端会重新 init，如果后台其实已经合片完成、只是
    complete 响应没回到浏览器，这里直接告诉它"已经好了"，避免再传一遍 2.6GB。
    """
    session_dir = app.config['SESSION_STORE']
    best = None
    best_last = None
    now = datetime.now()

    try:
        names = os.listdir(session_dir)
    except OSError:
        return None

    for name in names:
        if not name.endswith('.json'):
            continue
        try:
            with open(os.path.join(session_dir, name)) as f:
                data = json.load(f)
        except Exception:
            continue

        if data.get('filename') != filename:
            continue
        if int(data.get('file_size') or -1) != int(file_size):
            continue
        if data.get('status') != 'done':
            continue
        target = data.get('target_path')
        if not target or not os.path.exists(target):
            continue
        try:
            last = datetime.fromisoformat(data['last_updated'])
        except Exception:
            last = now
        if (now - last) > timedelta(hours=SESSION_EXPIRE_HOURS):
            continue
        if best is None or last > best_last:
            best, best_last = data, last

    return best


def resume_payload(session_data):
    """整理成前端续传需要的数据形状（分片索引升序）"""
    indexes = sorted(int(k) for k in (session_data.get('chunks') or {}))
    return {
        'upload_id': session_data.get('upload_id'),
        'file_size': session_data.get('file_size'),
        'chunk_size': CHUNK_SIZE,
        'chunk_total': _chunk_total_for(session_data.get('file_size')),
        'received_chunks': indexes,
        'received_bytes': session_data.get('uploaded_size') or 0,
        'last_updated': session_data.get('last_updated'),
    }


def _atomic_write_session(session_path, session_data):
    """先写临时文件再 rename 原子替换，避免读到半截 JSON（P2 并发竞态）"""
    tmp_path = session_path + '.tmp'
    with open(tmp_path, 'w') as f:
        json.dump(session_data, f)
    os.replace(tmp_path, session_path)


def save_upload_session(upload_id, session_data):
    """保存上传会话到文件（原子写）"""
    try:
        session_path = os.path.join(app.config['SESSION_STORE'], f"{upload_id}.json")
        session_data['last_updated'] = datetime.now().isoformat()
        _atomic_write_session(session_path, session_data)
        return True
    except Exception as e:
        app.logger.error(f"保存会话失败: {str(e)}")
        return False


def update_session_chunk(upload_id, chunk_index, chunk_path, chunk_total):
    """在文件锁内完成 读取->写入分片->累加->原子写回（P2 并发竞态根治）。

    关键点：
    - fcntl.LOCK_EX 把「读-改-写」整个临界区串行化。多 worker 并发上传同一
      上传任务的不同分片时，不会因后写覆盖先写而丢失 chunks 计数，
      也就不会「永远不触发合片、前端一直转圈」。
    - 只有使分片计数达到 chunk_total 的那一次更新返回 all_received=True，
      天然去重，避免重复派发后台进程做合片。
    - 重复分片（失败重试）不再重复累加 uploaded_size。
    返回 (session_data, all_received)；会话不存在/异常返回 (None, False)。
    """
    session_path = os.path.join(app.config['SESSION_STORE'], f"{upload_id}.json")
    lock_path = _session_lock_path(upload_id)
    try:
        with open(lock_path, 'w') as lf:
            fcntl.flock(lf, fcntl.LOCK_EX)
            if not os.path.exists(session_path):
                return None, False
            with open(session_path) as f:
                session_data = json.load(f)
            key = str(chunk_index)
            # 仅在首次记录该分片时累加大小（重试不重复计）
            if key not in session_data['chunks']:
                with suppress(OSError):
                    session_data['uploaded_size'] += os.path.getsize(chunk_path)
            session_data['chunks'][key] = chunk_path
            # 老会话没有 chunk_total，第一次收片时补上，后续一致性校验才有基准
            session_data['chunk_total'] = chunk_total
            session_data['last_updated'] = datetime.now().isoformat()
            _atomic_write_session(session_path, session_data)
    except Exception as e:
        app.logger.error(f"更新会话分片失败 {upload_id}: {str(e)}")
        return None, False
    all_received = len(session_data['chunks']) == chunk_total
    return session_data, all_received

def load_upload_session(upload_id):
    """从文件加载上传会话"""
    try:
        session_path = os.path.join(app.config['SESSION_STORE'], f"{upload_id}.json")
        if not os.path.exists(session_path):
            return None

        with open(session_path) as f:
            session_data = json.load(f)

        # 检查会话是否过期
        last_updated = datetime.fromisoformat(session_data['last_updated'])
        if (datetime.now() - last_updated) > timedelta(hours=SESSION_EXPIRE_HOURS):
            app.logger.info(f"会话已过期: {upload_id}")
            delete_upload_session(upload_id)
            delete_upload_chunks(upload_id)
            return None

        return session_data
    except Exception as e:
        app.logger.error(f"加载会话失败: {str(e)}")
        return None

def delete_upload_session(upload_id):
    """删除上传会话"""
    try:
        session_path = os.path.join(app.config['SESSION_STORE'], f"{upload_id}.json")
        if os.path.exists(session_path):
            os.remove(session_path)
        return True
    except Exception as e:
        app.logger.error(f"删除会话失败: {str(e)}")
        return False

def delete_upload_chunks(upload_id):
    """删除某次上传产生的所有临时文件（分片与合并文件）

    分片命名为 {upload_id}.part 与 {upload_id}_chunk_{index}.part，
    以 upload_id 为前缀匹配可覆盖该次上传的全部临时文件。
    """
    removed = 0
    freed = 0
    try:
        temp_dir = app.config['TEMP_FOLDER']
        for name in os.listdir(temp_dir):
            if name.startswith(upload_id) and name.endswith('.part'):
                path = os.path.join(temp_dir, name)
                try:
                    freed += os.path.getsize(path)
                    os.remove(path)
                    removed += 1
                except OSError as e:
                    app.logger.error(f"清理临时文件失败 {name}: {str(e)}")
        if removed:
            app.logger.info(f"已清理上传临时文件 {removed} 个，"
                            f"释放 {freed / (1024 * 1024):.2f}MB，upload_id: {upload_id}")
        return removed
    except Exception as e:
        app.logger.error(f"清理上传临时文件时出错: {str(e)}")
        return removed

# 注意：过期会话与孤儿分片的兜底清理已移交 /acli/lifecycle_clean.py
# （由 cron 每小时调度 chunks 子命令），不再于此常驻线程——
# 原实现会在每个 gunicorn worker 内各起一个线程重复扫描同一目录。
# 请求路径内的即时清理由 delete_upload_chunks() 负责。

def _extract_credential():
    """只从 Authorization 头取凭据；``?token=`` 一律不接受。

    query 凭据会进 access log / Referer / 浏览器历史，等于把口令复制到多个
    不受控的地方。Basic 仅为兼容旧客户端保留，密码同样走恒定时间比较。
    """
    auth = request.headers.get('Authorization', '')
    scheme = 'none'
    basic_user = ''
    token = ''
    if auth.startswith('Bearer '):
        scheme = 'bearer'
        token = auth[len('Bearer '):]
    elif auth.startswith('Basic '):
        scheme = 'basic'
        try:
            raw = base64.b64decode(auth[len('Basic '):].strip()).decode('utf-8', 'replace')
            basic_user, _, password = raw.partition(':')
            token = password
        except Exception:
            token = ''
    return auth, scheme, basic_user, (token or '').strip()


def _log_auth_denial(reason, *, jti='-', case_id='-', **extra):
    """拒绝路径统一结构化留痕：唯一调用链 + jti/case_id + reason。

    绝不记录 token 明文——票据与全局口令都是可重放凭据，写进日志等于二次泄露。
    """
    parts = ' '.join(f'{k}={v}' for k, v in extra.items())
    app.logger.warning(
        f'[GUARD] auth_denied trace={_trace_id()} path={request.path} '
        f'ip={request.remote_addr} case={case_id} jti={jti} reason={reason} '
        f'{parts} metric=auth_reject_total'
    )


def _session_ticket_error(session_data, *, upload_id='-'):
    """校验当前请求与上传会话的鉴权边界；通过返回空串，否则返回稳定拒绝原因。

    1. P1/P2 票据会话（auth_jti 非空）：写口三步必须复用同一张票据，
       且不允许无票据请求接管或污染已绑定票据的会话；
    2. 5888 Web 手动上传会话（auth_jti 为空）：允许无票据续传，但若携带了
       票据仍按票据一致性格局拦截。
    """
    claims = getattr(g, 'p1_claims', None)
    session_jti = str(session_data.get('auth_jti') or '')
    if not claims:
        if session_jti:
            _log_auth_denial('ticket_required', upload_id=upload_id)
            return 'ticket_required'
        return ''
    for session_key, claim_key in (
        ('auth_jti', 'jti'),
        ('auth_case_id', 'case_id'),
        ('auth_filename', 'filename'),
    ):
        if str(session_data.get(session_key) or '') != str(claims.get(claim_key) or ''):
            _log_auth_denial(
                'ticket_session_mismatch',
                jti=claims.get('jti') or '-',
                case_id=claims.get('case_id') or '-',
                upload_id=upload_id,
                field=session_key,
            )
            return 'ticket_session_mismatch'
    return ''


_WEB_CAPTCHA_FALLBACK_SECRET = None


def _web_captcha_secret():
    """派生 5888 Web 滑块验证专用密钥（与全局口令隔离，多 worker 共享）。"""
    global _WEB_CAPTCHA_FALLBACK_SECRET
    raw = P1_TICKET_SECRET or AUTH_TOKEN
    if raw:
        return hashlib.sha256(f'web-manual-captcha:{raw}'.encode()).digest()
    if _WEB_CAPTCHA_FALLBACK_SECRET is None:
        key_file = os.path.join(app.config['SESSION_STORE'], '.web_captcha_secret')
        os.makedirs(app.config['SESSION_STORE'], exist_ok=True)
        if os.path.isfile(key_file):
            with open(key_file, 'rb') as fp:
                _WEB_CAPTCHA_FALLBACK_SECRET = fp.read()
        else:
            generated = secrets.token_bytes(32)
            try:
                fd = os.open(key_file, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
                os.write(fd, generated)
                os.close(fd)
                _WEB_CAPTCHA_FALLBACK_SECRET = generated
            except FileExistsError:
                with open(key_file, 'rb') as fp:
                    _WEB_CAPTCHA_FALLBACK_SECRET = fp.read()
    return _WEB_CAPTCHA_FALLBACK_SECRET


def _client_ip():
    return (request.remote_addr or '').strip() or '127.0.0.1'


@app.before_request
def _require_auth():
    """双轨鉴权：公开路径免鉴权；带 p1.v1. 票据走严格验签；Web 手动上传需滑块令牌；读口需票据或全局 Bearer。"""
    path = request.path
    if _is_public_path(path):
        g.auth_source = 'public'
        return

    auth, scheme, basic_user, token = _extract_credential()
    is_write = _is_write_path(path)

    if token.startswith(P1_TICKET_PREFIX):
        if not P1_TICKET_SECRET:
            _log_auth_denial('p1_ticket_secret_missing')
            if is_write:
                return jsonify({'error': 'Service Unavailable',
                                'reason': 'p1_ticket_secret_missing'}), 503
            return jsonify({'error': 'Unauthorized', 'reason': 'p1_ticket_secret_missing'}), 401
        # 批量查询与跨区目录探测均面向平台后台，严禁单工单 P1 票据访问。
        if path in (BATCH_PATH, '/tickets/exists'):
            _log_auth_denial('batch_requires_global_token')
            return jsonify({'error': 'Forbidden', 'reason': 'batch_requires_global_token'}), 403
        filename = _p1_request_filename()
        claims, error_code = verify_p1_ticket(token, filename=filename)
        if claims is None:
            _log_auth_denial(error_code, filename=filename or '-')
            return jsonify({'error': 'Unauthorized', 'reason': error_code}), 401
        # 写口必须有 upload 权限（旧票据默认含 upload，但永远不含 force）。
        if is_write and 'upload' not in claims.get('permissions', []):
            _log_auth_denial(
                'upload_not_permitted', jti=claims['jti'], case_id=claims['case_id']
            )
            return jsonify({'error': 'Forbidden', 'reason': 'upload_not_permitted'}), 403
        g.p1_claims = claims
        g.auth_source = 'p1_ticket'
        app.logger.info(
            f"[P1] 票据通过: case={claims['case_id']} jti={claims['jti']} "
            f"chn={claims.get('channel') or '-'} tid={claims.get('task_id') or '-'} "
            f"path={path} filename={filename or '-'} from {request.remote_addr}")
        return

    if is_write:
        # 携带非票据凭据（如全局读口令）打写口仍拒绝，防止读口令越权写；
        if auth:
            _log_auth_denial('p1_ticket_required', scheme=scheme, header='yes')
            return jsonify({'error': 'Forbidden', 'reason': 'p1_ticket_required'}), 403
        # 5888 Web 手动上传通道：必须携带滑动拼图验证后签发的短期令牌
        web_token = (request.headers.get('X-Web-Upload-Token') or '').strip()
        if not web_token:
            _log_auth_denial('captcha_required', header='no')
            return jsonify({'error': 'Forbidden', 'reason': 'captcha_required'}), 403
        web_claims, web_err = slider_captcha.verify_web_token(
            web_token, client_ip=_client_ip(), secret=_web_captcha_secret()
        )
        if web_claims is None:
            _log_auth_denial('captcha_required', reason_detail=web_err)
            return jsonify({'error': 'Forbidden', 'reason': 'captcha_required', 'detail': web_err}), 403
        g.p1_claims = None
        g.auth_source = 'web_manual'
        return

    if not P1_TICKET_SECRET:
        if AUTH_TOKEN and token and hmac.compare_digest(token, AUTH_TOKEN):
            g.auth_source = 'global_bearer'
            return
        _log_auth_denial('p1_ticket_secret_missing')
        return jsonify({'error': 'Unauthorized', 'reason': 'p1_ticket_secret_missing'}), 401

    if AUTH_TOKEN and token and hmac.compare_digest(token, AUTH_TOKEN):
        g.auth_source = 'global_bearer'
        return

    _log_auth_denial(
        'invalid_credentials', scheme=scheme, header='yes' if auth else 'no',
        **({'user': basic_user} if basic_user else {}),
    )
    return jsonify({'error': 'Unauthorized'}), 401


@app.route('/web/captcha', methods=['GET'])
def web_captcha_challenge():
    """为 5888 首页手动上传签发滑动拼图验证题。"""
    ip = _client_ip()
    if not slider_captcha.check_rate_limit(ip, 'captcha_get'):
        return jsonify({'error': 'Too Many Requests', 'reason': 'rate_limited'}), 429
    data = slider_captcha.create_challenge(ip, _web_captcha_secret())
    return jsonify(data)


@app.route('/web/captcha/verify', methods=['POST'])
def web_captcha_verify():
    """校验滑块位置与行为轨迹，通过后签发 web_manual 短期上传令牌。"""
    ip = _client_ip()
    if not slider_captcha.check_rate_limit(ip, 'captcha_verify'):
        return jsonify({'error': 'Too Many Requests', 'reason': 'rate_limited'}), 429
    payload = request.get_json(silent=True) or {}
    challenge_token = str(payload.get('challenge_token') or '')
    try:
        x = float(payload.get('x'))
        duration_ms = int(payload.get('duration_ms') or 0)
    except (TypeError, ValueError):
        return jsonify({'error': 'Bad Request', 'reason': 'invalid_params'}), 400
    track = payload.get('track') or []
    used_dir = os.path.join(app.config['SESSION_STORE'], 'captcha_used')
    web_token, err = slider_captcha.verify_challenge_and_issue_web_token(
        challenge_token,
        x=x,
        duration_ms=duration_ms,
        track=track,
        client_ip=ip,
        secret=_web_captcha_secret(),
        used_dir=used_dir,
    )
    if web_token is None:
        return jsonify({'error': 'Forbidden', 'reason': err}), 403
    return jsonify({
        'web_token': web_token,
        'expires_in': slider_captcha.WEB_TOKEN_TTL_SECONDS,
    })


@app.route('/')
def index():
    """文件上传页面（公开）：不再注入任何全局 token。"""
    log_operation('PageAccess', 'Accessed upload page')
    return render_template('upload.html')

@app.route('/static/<path:path>')
def send_static(path):
    """提供静态文件"""
    app.logger.debug(f"Serving static file: {path}")
    return send_from_directory('static', path)

@app.route('/precheck', methods=['POST'])
def precheck_archive():
    """上传前判重：同一份包已在归档目录里时，不必再从客户侧传一遍。

    两级精度，刻意不混用：
    - 带 sha256：内容级精确判定，可以据此直接劝退；
    - 不带 sha256：只按体积给"疑似"提示（certain=false），绝不据此拒绝——
      体积相同不等于内容相同，误判的代价是客户以为日志已经传上来了。

    只读接口：不建会话、不写归档目录之外的东西；唯一副作用是补齐摘要缓存。
    """
    filename = (request.form.get('filename') or '').strip()
    size_text = (request.form.get('file_size') or '').strip()
    declared = (request.form.get('sha256') or '').strip().lower()
    mtime_text = (request.form.get('client_mtime') or '').strip()

    if not validate_filename(filename):
        return jsonify({'error': 'Invalid filename'}), 400
    case_ok, case_mode, case_reason = validate_case_id(filename)
    if not case_ok:
        _log_guard('case_id_rejected', file=filename, mode=case_mode,
                   reason=case_reason, metric='case_reject_total')
        return jsonify({'error': 'Invalid case id', 'reason': case_reason}), 400
    # 携带票据时必须与本次产物名逐字节一致；Web 手动无票据通道跳过票据核对。
    claims = getattr(g, 'p1_claims', None)
    if claims and (claims.get('filename') != filename or claims.get('case_id') != case_id_of(filename)):
            _log_auth_denial(
                'ticket_filename_mismatch', jti=claims.get('jti') or '-',
                case_id=claims.get('case_id') or '-', filename=filename,
            )
            return jsonify({'error': 'Forbidden', 'reason': 'ticket_filename_mismatch'}), 403
    if declared and not re.fullmatch(r'[0-9a-f]{64}', declared):
        return jsonify({'error': 'Invalid sha256'}), 400
    try:
        file_size = int(size_text)
    except (TypeError, ValueError):
        file_size = 0

    client_mtime = None
    if mtime_text:
        try:
            # 前端传毫秒（Date.getTime()），统一转 int 比较
            client_mtime = int(float(mtime_text))
        except (TypeError, ValueError):
            client_mtime = None

    # 续传探测（只读）：已经传过一部分的同名同大小文件，直接把已收分片告诉前端，
    # 让它只补缺失片。这条信息与"归档是否已存在"是两个独立维度，都要返回。
    resume = None
    if file_size > 0:
        _pending = find_resumable_session(filename, file_size, client_mtime)
        if _pending:
            resume = resume_payload(_pending)

    case_dir = os.path.join(UPLOAD_FOLDER, filename[: -len('.zip')])
    if not os.path.isdir(case_dir):
        return jsonify({'found': False, 'match': None, 'certain': False, 'resume': resume})

    if declared:
        hit = archive_index.find_duplicate(case_dir, declared)
        if hit:
            app.logger.info(
                f"预检命中(sha256): file={filename} 已存在={hit['stored_name']} "
                f"from {request.remote_addr}"
            )
            return jsonify({
                'found': True,
                'match': 'sha256',
                'certain': True,
                'resume': resume,
                'stored_name': hit['stored_name'],
                'size': hit['size'],
                'mtime': hit['mtime'],
            })
        return jsonify({'found': False, 'match': None, 'certain': False, 'resume': resume})

    if file_size > 0:
        candidates = archive_index.find_by_size(case_dir, file_size)
        if candidates:
            latest = max(candidates, key=lambda item: item['mtime'])
            app.logger.info(
                f"预检疑似(按体积): file={filename} size={file_size} "
                f"候选={len(candidates)} from {request.remote_addr}"
            )
            return jsonify({
                'found': True,
                'match': 'size',
                'certain': False,
                'resume': resume,
                'stored_name': latest['stored_name'],
                'size': latest['size'],
                'mtime': latest['mtime'],
                'candidates': len(candidates),
            })
    return jsonify({'found': False, 'match': None, 'certain': False, 'resume': resume})


def _resolve_upload_source():
    """上传来源完全由票据 claims 的通道派生（SRC-2026-6674）。

    表单 ``upload_source`` 是客户端自报，不能作为判定依据：攻击者只要填
    ``web_manual`` 就能把一次自动化灌包伪装成人工上传。取值集合保持不变
    （p1_ticket/acli_direct/p2_relay/web_manual/unknown），只改判定方。
    """
    claims = getattr(g, 'p1_claims', None)
    channel = (claims or {}).get('channel')
    if channel == 'p1_ticket':
        return 'p1_ticket'
    if channel == 'p2_relay':
        return 'p2_relay'
    if getattr(g, 'auth_source', None) == 'web_manual':
        return 'web_manual'
    return 'unknown'


def _sanitize_task_id(raw_value):
    """按白名单清洗可选 task_id，防止日志/缓存注入异常字符。"""
    text = (raw_value or '').strip()
    if not text:
        return None
    if re.fullmatch(TASK_ID_PATTERN, text):
        return text
    return None


def _bind_session_auth(session_data, claims, declared_sha256, permissions):
    """把授权事实写进会话，供 chunk/status 一致性与合片完整性校验。

    - 票据模式（claims 非空）：由服务端从验签后的 claims 写入，客户端无法篡改；
    - Web 手动模式（claims 为空）：auth_jti 置空，仍绑定 case_id 与 filename。
    """
    safe_claims = claims or {}
    session_data['auth_jti'] = str(safe_claims.get('jti') or '')
    session_data['auth_case_id'] = str(safe_claims.get('case_id') or case_id_of(session_data.get('filename') or '') or '')
    session_data['auth_filename'] = str(safe_claims.get('filename') or session_data.get('filename') or '')
    session_data['declared_sha256'] = declared_sha256
    # 票据模式下覆盖能力严格与 force 权限一致；Web 手动模式下按本次会话权限决定。
    session_data['allow_replace'] = 'force' in permissions
    # 旧非 zip 容器要同时满足：运维显式开启环境变量 + 票据显式授权。
    session_data['allow_legacy_container'] = bool(
        claims
        and os.environ.get('ACLI_ALLOW_LEGACY_NON_ZIP', '').strip() == '1'
        and 'legacy_container' in permissions
    )
    return session_data


@app.route('/init_upload', methods=['POST'])
def init_upload():
    """初始化上传，生成上传ID"""
    try:
        # 记录请求开始
        start_time = time.time()
        app.logger.info(f"Init upload request received. Form data: {request.form}")

        # 检查请求数据
        if not request.form:
            app.logger.warning("No form data provided")
            return jsonify({'error': 'No form data provided'}), 400

        filename = (request.form.get('filename') or '').strip()
        file_size = (request.form.get('file_size') or '').strip()

        if not filename or not file_size:
            app.logger.warning(f"Missing parameters. Filename: {filename}, File size: {file_size}")
            return jsonify({'error': 'Missing filename or file_size'}), 400

        try:
            file_size = int(file_size)
        except (TypeError, ValueError) as e:
            app.logger.error(f"Invalid file_size format: {file_size}. Error: {str(e)}")
            return jsonify({'error': 'Invalid file_size format'}), 400

        # 校验总大小上限（分片上传会绕开单请求的 MAX_CONTENT_LENGTH 限制，必须在此把关）
        if file_size <= 0:
            app.logger.warning(f"Invalid file size: {file_size}")
            return jsonify({'error': 'Invalid file_size'}), 400
        if file_size > MAX_FILE_SIZE:
            app.logger.warning(f"File size {file_size} exceeds limit {MAX_FILE_SIZE}")
            return jsonify({'error': f'File size exceeds limit of {MAX_FILE_SIZE} bytes'}), 400

        if not validate_filename(filename):
            app.logger.warning(f"Invalid filename format: {filename}")
            return jsonify({'error': 'Invalid filename'}), 400

        case_ok, case_mode, case_reason = validate_case_id(filename)
        if not case_ok:
            _log_guard('case_id_rejected', file=filename, mode=case_mode,
                       reason=case_reason, metric='case_reject_total')
            return jsonify({'error': 'Invalid case id', 'reason': case_reason}), 400
        app.logger.info(
            f"[GUARD] case_id_accepted file={filename} mode={case_mode}")

        # 内容判重（2026-11-06）：客户端带 sha256 时先看目录里有没有同一份。
        # 现场到 5888 的上行实测只有 ~170KB/s，545MB 要传近一小时；而本地算一次
        # sha256 只要几十秒——差别不是"多传一次"，是四十分钟的带宽。
        # force 只在票据 perm 显式授予时才允许（见下方权限门禁）。
        claims = getattr(g, 'p1_claims', None)
        form_sha256 = (request.form.get('sha256') or '').strip().lower()
        force_requested = (request.form.get('force') or '').strip().lower() in ('1', 'true', 'yes')

        if claims:
            # 票据与文件名/工单号必须逐字节一致：before_request 只按"请求里取得到的
            # filename"绑过一次，init 这里用已通过白名单校验的 filename 再核一道。
            if claims.get('filename') != filename or claims.get('case_id') != case_id_of(filename):
                _log_auth_denial(
                    'ticket_filename_mismatch', jti=claims.get('jti') or '-',
                    case_id=claims.get('case_id') or '-', filename=filename,
                )
                return jsonify({'error': 'Forbidden', 'reason': 'ticket_filename_mismatch'}), 403

            permissions = claims.get('permissions') or []
            allow_replace = 'force' in permissions
            if force_requested and not allow_replace:
                # 表单 force=1 是客户端自报，票据没授 force 就绝不认；否则任何人
                # 都能绕过判重、把同工单规范名覆盖掉。
                _log_auth_denial(
                    'force_not_permitted', jti=claims.get('jti') or '-',
                    case_id=claims.get('case_id') or '-', filename=filename,
                )
                return jsonify({'error': 'Forbidden', 'reason': 'force_not_permitted'}), 403
            force = force_requested and allow_replace

            # 摘要服务端强制：票据里签发的期望摘要（HMAC 保护）优先，表单声明只作
            # 兜底；两者冲突即拒。绝不生成"没有摘要可校验"的会话，否则合片后
            # 无法判断落盘字节是否被换过。
            expected_sha256 = (claims.get('expected_sha256') or '').strip().lower() or None
            declared_sha256 = expected_sha256 or form_sha256
            if expected_sha256 and form_sha256 and form_sha256 != expected_sha256:
                _log_auth_denial(
                    'sha256_mismatch', jti=claims.get('jti') or '-',
                    case_id=claims.get('case_id') or '-', filename=filename,
                )
                return jsonify({'error': 'Forbidden', 'reason': 'sha256_mismatch'}), 403
            if not declared_sha256 or not re.fullmatch(r'[0-9a-f]{64}', declared_sha256):
                _log_guard('sha256_required', file=filename, metric='sha256_reject_total')
                return jsonify({'error': 'sha256_required'}), 400
        else:
            # 5888 Web 手动上传免票据通道：HTTP 下浏览器无 Web Crypto，不强制前端传 sha256；
            # 若表单传了 sha256 则校验格式并在合片时核对，未传则由合片时服务端流式计算。
            if form_sha256 and not re.fullmatch(r'[0-9a-f]{64}', form_sha256):
                return jsonify({'error': 'Invalid sha256'}), 400
            declared_sha256 = form_sha256
            # Web 手动上传（已通过滑块验证）：免弹窗直接允许上传不同内容的新包，
            # 落盘时由 process_upload.py 将旧规范名自动改名加时间戳保留，新包占规范名；
            # 内容完全相同（sha256 一致）仍由下方 find_duplicate() 拦截，除非显式传 force=1。
            # 票据模式（上方 claims 分支）不受影响，仍严格要求 perm 显式授予 force。
            is_web_manual = getattr(g, 'auth_source', None) == 'web_manual'
            force = force_requested
            permissions = ['upload', 'force'] if (force or is_web_manual) else ['upload']

        # 客户端结构预检结论（2026-12-01）：上传页在传输前先看 zip 尾部是否闭合，
        # 本服务才是权威判据（收尾 verify_zip_archive）。这里只做留痕，不据此放行
        # 或拒收——判据分歧以服务端为准，客户端那层坏了也必须能传上来。
        # forced 表示"客户看到提示后仍选择上传"，属于需要能查到的审计事件。
        zip_precheck = (request.form.get('zip_precheck') or '').strip().lower()
        if not re.fullmatch(r'[a-z_]{1,32}', zip_precheck or ''):
            zip_precheck = 'unknown'
        if zip_precheck == 'forced':
            app.logger.warning(
                f"[GUARD] zip_precheck_forced file={filename} size={file_size} "
                f"from {request.remote_addr} — 客户端已判定归档结构异常，用户选择强制上传")
        else:
            app.logger.info(f"[GUARD] zip_precheck={zip_precheck} file={filename}")

        if declared_sha256 and not force:
            if not re.fullmatch(r'[0-9a-f]{64}', declared_sha256):
                return jsonify({'error': 'Invalid sha256'}), 400
            case_dir = os.path.join(UPLOAD_FOLDER, filename[: -len('.zip')])
            hit = (
                archive_index.find_duplicate(case_dir, declared_sha256)
                if os.path.isdir(case_dir)
                else None
            )
            if hit:
                app.logger.warning(
                    f"拒绝重复归档: file={filename} sha256={declared_sha256[:12]}… "
                    f"已存在={hit['stored_name']} size={hit['size']} "
                    f"from {request.remote_addr}"
                )
                return jsonify({
                    'error': 'duplicate_archive',
                    'reason': 'sha256_matched',
                    'stored_name': hit['stored_name'],
                    'size': hit['size'],
                    'mtime': hit['mtime'],
                }), 409

        # 覆盖门禁前置（避免无 force 权限的请求白传全部分片后才在 process_upload.py 拒收）：
        # 同内容重复已由上方 find_duplicate 返回 duplicate_archive；这里拦截规范名已存在
        # 且会话未获 force/覆盖授权的情况。process_upload.py 仍保留同名检查做并发兜底。
        if 'force' not in permissions:
            case_dir = os.path.join(UPLOAD_FOLDER, filename[: -len('.zip')])
            canonical_path = os.path.join(case_dir, filename)
            if os.path.exists(canonical_path):
                try:
                    st = os.stat(canonical_path)
                    existing_size = st.st_size
                    existing_mtime = st.st_mtime
                except OSError:
                    existing_size = None
                    existing_mtime = None
                _log_guard(
                    'replace_not_permitted',
                    file=filename,
                    source=_resolve_upload_source(),
                    reason='canonical_exists',
                    existing_size=existing_size,
                    metric='replace_reject_total',
                )
                return jsonify({
                    'error': 'replace_not_permitted',
                    'reason': 'canonical_exists',
                    'stored_name': filename,
                    'size': existing_size,
                    'mtime': existing_mtime,
                }), 409

        client_mtime = (request.form.get('client_mtime') or '').strip() or None
        if client_mtime is not None:
            try:
                client_mtime = str(int(float(client_mtime)))
            except (TypeError, ValueError):
                client_mtime = None

        # 断点续传（2026-11-09）：先看有没有同一文件的未完成会话。
        # 判定与新建必须串行，否则两个并发 init 会各建一个会话，等于没续上。
        with _session_index_lock():
            # 配额检查放在会话锁内：并发 init 同一工单号时必须串行判定，
            # 否则每个请求都看到"未超限"，合起来仍能把目录撑爆。
            used_bytes, quota_ok = check_case_dir_quota(filename, file_size)
            if not quota_ok:
                _log_guard('case_dir_quota_exceeded', file=filename,
                           used=used_bytes, incoming=file_size,
                           limit=MAX_CASE_DIR_BYTES, metric='quota_reject_total')
                return jsonify({'error': 'Case directory quota exceeded',
                                'limit': MAX_CASE_DIR_BYTES}), 413

            existing = None if force else find_resumable_session(
                filename, file_size, client_mtime)

            # upload_source 与 task_id 完全由票据 claims 派生：表单里的同名字段
            # 一律忽略，杜绝"填 web_manual / 假 task_id"伪造来源与任务归属。
            upload_source = _resolve_upload_source()
            task_id = _sanitize_task_id((claims or {}).get('task_id'))
            req_trace_id = _trace_id()

            if existing is not None:
                # 续传同样必须用同一张票据：否则 A 工单的票据能接着灌 B 工单
                # 已建好的会话，绕过 init 阶段的文件名绑定。
                mismatch = _session_ticket_error(existing, upload_id=existing['upload_id'])
                if mismatch:
                    return jsonify({'error': 'Forbidden', 'reason': mismatch}), 403
                # 复用已有会话：补齐字段后原样返回，前端据此只补缺失分片
                existing['client_mtime'] = existing.get('client_mtime') or client_mtime
                existing['chunk_total'] = _chunk_total_for(file_size)
                existing['status'] = existing.get('status') or 'uploading'
                if not existing.get('upload_source') or existing.get('upload_source') == 'unknown':
                    existing['upload_source'] = upload_source
                if not existing.get('task_id') and task_id:
                    existing['task_id'] = task_id
                existing['trace_id'] = existing.get('trace_id') or (req_trace_id if req_trace_id != '-' else None)
                _bind_session_auth(existing, claims, declared_sha256, permissions)
                save_upload_session(existing['upload_id'], existing)
                payload = resume_payload(existing)
                log_operation(
                    'UploadResume',
                    f"ID: {existing['upload_id']}, File: {filename}, Source: {existing.get('upload_source')}, "
                    f"已收: {len(payload['received_chunks'])}/{payload['chunk_total']}")
                app.logger.info(
                    f"Upload resumed. ID: {existing['upload_id']}, File: {filename}, "
                    f"Source: {existing.get('upload_source')}, "
                    f"已收={len(payload['received_chunks'])}/{payload['chunk_total']}")
                return jsonify({
                    'upload_id': existing['upload_id'],
                    'chunk_size': CHUNK_SIZE,
                    'resumed': True,
                    'received_chunks': payload['received_chunks'],
                    'received_bytes': payload['received_bytes'],
                    'file_size': file_size,
                    'chunk_total': payload['chunk_total'],
                })

            # 已经归档成功、但 complete 响应没回到浏览器的场景：直接收尾，
            # 不让客户把 2.6GB 再传一遍。
            if not force:
                finished = find_completed_session(filename, file_size)
                if finished is not None:
                    stored = os.path.basename(finished.get('target_path') or '')
                    log_operation(
                        'UploadAlreadyDone',
                        f"ID: {finished['upload_id']}, File: {filename}, 归档={stored}")
                    app.logger.info(
                        f"Upload already done. ID: {finished['upload_id']}, "
                        f"File: {filename}, target={finished.get('target_path')}")
                    return jsonify({
                        'already_done': True,
                        'upload_id': finished['upload_id'],
                        'stored_name': stored,
                        'target_path': finished.get('target_path'),
                        'digest': finished.get('digest'),
                    })

            upload_id = str(uuid.uuid4())
            temp_filepath = os.path.join(app.config['TEMP_FOLDER'], f"{upload_id}.part")

            # 创建会话数据
            session_data = {
                'upload_id': upload_id,
                'filename': filename,
                'temp_filepath': temp_filepath,
                'file_size': file_size,
                'uploaded_size': 0,
                'chunks': {},
                'status': 'uploading',
                'upload_source': upload_source,
                'task_id': task_id,
                'trace_id': req_trace_id if req_trace_id != '-' else None,
                'client_ip': request.remote_addr,
                # 下面三个字段是续传的定位依据，缺一个就只能退回"按名+体积"猜
                'chunk_total': _chunk_total_for(file_size),
                'client_mtime': client_mtime,
                'zip_precheck': zip_precheck,
                'start_time': start_time,
                'last_updated': datetime.now().isoformat()
            }
            _bind_session_auth(session_data, claims, declared_sha256, permissions)

            # 保存会话
            if not save_upload_session(upload_id, session_data):
                return jsonify({'error': 'Failed to initialize upload session'}), 500

        # 记录操作
        log_operation('UploadInit',
                     f"ID: {upload_id}, File: {filename}, Size: {file_size} bytes")

        app.logger.info(f"Upload initialized. ID: {upload_id}, Temp path: {temp_filepath}")

        return jsonify({
            'upload_id': upload_id,
            'chunk_size': CHUNK_SIZE,
            'resumed': False,
            'received_chunks': [],
            'received_bytes': 0,
            'file_size': file_size,
            'chunk_total': _chunk_total_for(file_size),
        })

    except Exception as e:
        app.logger.error(f"Unexpected error in init_upload: {str(e)}", exc_info=True)
        return jsonify({'error': 'Internal server error'}), 500

@app.route('/upload_chunk', methods=['POST'])
def upload_chunk():
    """上传文件分块"""
    try:
        time.time()
        app.logger.debug(f"Chunk upload request received. Form keys: {request.form.keys()}")

        # 检查必要参数
        if not request.form:
            app.logger.warning("No form data in chunk upload")
            return jsonify({'error': 'No form data provided'}), 400

        upload_id = request.form.get('upload_id')
        chunk_index = request.form.get('chunk_index')
        chunk_total = request.form.get('chunk_total')
        app.logger.debug(f"Upload parameters - upload_id: {upload_id}, chunk_index: {chunk_index}, chunk_total: {chunk_total}")

        if not all([upload_id, chunk_index, chunk_total]):
            app.logger.warning(f"Missing parameters in chunk upload. Upload ID: {upload_id}, Chunk index: {chunk_index}, Chunk total: {chunk_total}")
            return jsonify({'error': 'Missing required parameters'}), 400

        try:
            chunk_index = int(chunk_index)
            chunk_total = int(chunk_total)
        except (TypeError, ValueError) as e:
            app.logger.error(f"Invalid chunk parameters. Index: {chunk_index}, Total: {chunk_total}. Error: {str(e)}")
            return jsonify({'error': 'Invalid chunk index or total format'}), 400

        # 分片边界校验（2026-10-31）：index 必须落在 [0, chunk_total) 内。
        # 不校验的直接后果：客户端把末片算错（源包在传输期间被重新生成）时，
        # 越界分片照样落盘并被计入 chunks 数量，len(chunks)==chunk_total 会提前成立，
        # 于是在缺片的情况下触发合片 —— 产出一个"看起来成功"的坏包。
        if chunk_total <= 0 or chunk_index < 0 or chunk_index >= chunk_total:
            app.logger.warning(
                f"Invalid chunk range. upload_id={upload_id}, "
                f"index={chunk_index}, total={chunk_total}")
            return jsonify({'error': 'Invalid chunk index or total'}), 400

        if 'chunk' not in request.files:
            app.logger.warning("No chunk file in request")
            return jsonify({'error': 'No chunk file provided'}), 400

        # 加载会话（存在性 / 过期校验）
        session_data = load_upload_session(upload_id)
        if not session_data:
            app.logger.warning(f"Invalid or expired upload ID: {upload_id}")
            return jsonify({'error': 'Invalid or expired upload ID'}), 400
        # 票据必须与建会话时那张完全一致：堵住"拿别的工单票据灌 upload_id"。
        mismatch = _session_ticket_error(session_data, upload_id=upload_id)
        if mismatch:
            return jsonify({'error': 'Forbidden', 'reason': mismatch}), 403

        # 终态会话拒绝继续收分片（2026-10-31）：done 之后重复收片会再次派发合片、
        # 产出第二份归档；failed/pending 同理。这是"不删会话"带来的必要约束。
        if session_data.get('status') in ('done', 'failed', 'pending'):
            app.logger.warning(
                f"Session already in terminal state: {upload_id}, status={session_data.get('status')}")
            return jsonify({'error': f"Upload already {session_data.get('status')}",
                            'status': session_data.get('status')}), 409

        # 分片总数一致性（2026-11-09）：续传必须沿用同一套切片参数。
        # file_size 变了（重新收集导致包大小不同）时会话里的 chunk_total 对不上，
        # 继续收片只会在合片阶段报"大小不符"，不如在这里就让客户端重新 init。
        session_total = session_data.get('chunk_total') or _chunk_total_for(
            session_data.get('file_size'))
        if int(session_total) != int(chunk_total):
            app.logger.warning(
                f"Chunk total mismatch. upload_id={upload_id}, "
                f"request={chunk_total}, session={session_total}")
            return jsonify({
                'error': 'Chunk total mismatch, please re-init upload',
                'expected': int(session_total),
            }), 409

        chunk_data = request.files['chunk']

        # 保存分块到磁盘（先写临时名再 rename：同一分片被重试或多标签页并发写时，
        # 直接 save 到目标路径会留下半截文件，而会话计数已把它当成完成）
        chunk_path = os.path.join(app.config['TEMP_FOLDER'], f"{upload_id}_chunk_{chunk_index}.part")
        tmp_chunk_path = f"{chunk_path}.{uuid.uuid4().hex[:8]}.tmp"
        try:
            chunk_data.save(tmp_chunk_path)
            os.replace(tmp_chunk_path, chunk_path)
            app.logger.debug(f"Chunk {chunk_index} saved to {chunk_path}")
        except Exception as e:
            with suppress(OSError):
                os.remove(tmp_chunk_path)
            app.logger.error(f"Error saving chunk {chunk_index}: {str(e)}")
            return jsonify({'error': 'Failed to save chunk'}), 500

        # 单片大小上限（2026-10-31）：init 返回的 chunk_size 是 10MB，
        # 超过它的分片一定是客户端切错了。此处直接拒绝，比"照收再在合片时
        # 才发现大小不符"更早暴露问题，也避免单个请求无限膨胀。
        try:
            saved_chunk_size = os.path.getsize(chunk_path)
        except OSError:
            saved_chunk_size = 0
        if saved_chunk_size > CHUNK_SIZE:
            with suppress(OSError):
                os.remove(chunk_path)
            app.logger.warning(
                f"Chunk too large. upload_id={upload_id}, "
                f"index={chunk_index}, size={saved_chunk_size}, limit={CHUNK_SIZE}")
            return jsonify({'error': 'Chunk exceeds chunk_size'}), 413

        # 在文件锁内原子更新会话分片计数（根治并发竞态，见 update_session_chunk 注释）
        session_data, all_received = update_session_chunk(
            upload_id, chunk_index, chunk_path, chunk_total)
        if session_data is None:
            # 会话在保存分片期间过期或被清理
            with suppress(OSError):
                os.remove(chunk_path)
            return jsonify({'error': 'Invalid or expired upload ID'}), 400
        app.logger.debug(
            f"Chunk {chunk_index} recorded. "
            f"received={len(session_data['chunks'])}/{chunk_total}")

        # 所有分块上传完成：交给独立进程处理（合片 / MD5 / 移动归档）
        # 此处不做任何重活，立即返回，避免阻塞 gevent 事件循环导致心跳超时
        if all_received:
            try:
                session_data['status'] = 'pending'
                session_data['last_updated'] = datetime.now().isoformat()
                save_upload_session(upload_id, session_data)

                app.logger.info(f"All chunks received. Dispatching to background worker: {upload_id}")

                # start_new_session=True 让子进程脱离当前进程组，
                # 避免 gunicorn worker 重启时被连带终止
                subprocess.Popen(
                    [sys.executable, PROCESS_SCRIPT, upload_id],
                    start_new_session=True,
                    stdout=subprocess.DEVNULL,
                    stderr=subprocess.DEVNULL,
                    close_fds=True,
                )

                total_time = time.time() - session_data['start_time']
                app.logger.info(
                    f"Upload completed. ID: {upload_id}, "
                    f"File: {session_data['filename']}, "
                    f"Size: {session_data['file_size']} bytes, "
                    f"Time: {total_time:.2f} seconds, "
                    f"Avg speed: {(session_data['file_size'] / total_time / 1024):.2f} KB/s"
                )

                log_operation('UploadComplete',
                            f"ID: {upload_id}, File: {session_data['filename']}, "
                            f"Size: {session_data['file_size']} bytes, Status: pending")

                # 注意：此处不删除会话与分片，独立进程处理完成后自行清理；
                # 若进程异常退出，残留文件由 lifecycle_clean.py chunks 兜底回收
                return jsonify({'status': 'complete'})
            except Exception as e:
                app.logger.error(f"Error dispatching background worker: {str(e)}", exc_info=True)
                delete_upload_chunks(upload_id)
                return jsonify({'error': 'Failed to start processing'}), 500

        return jsonify({'status': 'chunk_uploaded'})

    except Exception as e:
        app.logger.error(f"Unexpected error in upload_chunk: {str(e)}", exc_info=True)
        try:
            failed_id = request.form.get('upload_id') if request.form else None
            if failed_id:
                delete_upload_chunks(failed_id)
        except Exception as ce:
            app.logger.error(f"清理失败上传的分片时出错: {str(ce)}")
        return jsonify({'error': 'Internal server error'}), 500



@app.route('/upload_status/<upload_id>')
def get_upload_status(upload_id):
    """获取上传状态"""
    try:
        app.logger.debug(f"Status check for upload ID: {upload_id}")

        session_data = load_upload_session(upload_id)
        if not session_data:
            app.logger.warning(f"Invalid or expired upload ID for status check: {upload_id}")
            return jsonify({'error': 'Invalid or expired upload ID'}), 404
        mismatch = _session_ticket_error(session_data, upload_id=upload_id)
        if mismatch:
            return jsonify({'error': 'Forbidden', 'reason': mismatch}), 403

        progress = (session_data['uploaded_size'] / session_data['file_size']) * 100

        app.logger.debug(
            f"Upload status. ID: {upload_id}, "
            f"Progress: {progress:.1f}%, "
            f"Uploaded: {session_data['uploaded_size']} bytes, "
            f"Total: {session_data['file_size']} bytes"
        )

        return jsonify({
            'uploaded_size': session_data['uploaded_size'],
            'file_size': session_data['file_size'],
            'progress': progress,
            # status/error（2026-10-31）：让调用方能立刻区分
            # "在传 / 处理中 / 已失败"，而不是把所有失败都等成一次超时。
            # 失败态由 process_upload.py 写回会话，会话刻意保留。
            'status': session_data.get('status') or 'uploading',
            'error': session_data.get('error'),
            # 摘要与落地信息（2026-10-31）：调用方据此校验服务端落盘字节，
            # 这是链路上唯一能证明"归档件内容正确"的锚点。
            'digest': session_data.get('digest'),
            'target_path': session_data.get('target_path'),
            'finished_at': session_data.get('finished_at'),
            # 续传核对用：服务端实际已收的分片索引与总数
            'received_chunks': sorted(int(k) for k in (session_data.get('chunks') or {})),
            'chunk_total': session_data.get('chunk_total') or _chunk_total_for(
                session_data.get('file_size')),
        })
    except Exception as e:
        app.logger.error(f"Error in status check: {str(e)}")
        return jsonify({'error': 'Internal server error'}), 500

def _safe_case_dir(case_id):
    """按路径边界安全拼接工单归档目录，防止任何目录穿越。"""
    upload_root = os.path.realpath(app.config['UPLOAD_FOLDER'])
    candidate = os.path.realpath(os.path.join(upload_root, case_id))
    if not candidate.startswith(upload_root + os.sep):
        return None
    return candidate


def _parse_utc_timestamp(value):
    """将 Unix 时间戳或 ISO 字符串统一解析为 UTC Unix 秒数。"""
    if value is None:
        return None
    try:
        if isinstance(value, str):
            parsed = datetime.fromisoformat(value.replace('Z', '+00:00'))
            if parsed.tzinfo is None:
                parsed = parsed.astimezone()
            return parsed.astimezone(UTC).timestamp()
        return float(value)
    except (TypeError, ValueError, OSError, OverflowError):
        return None


def _list_case_archives(case_id):
    """只读枚举工单目录下全部归档文件并 O(1) 结合 .digests.json 返回元数据。

    绝不触发大文件现场哈希，绝不写磁盘；按 mtime 降序排列。
    """
    case_dir = _safe_case_dir(case_id)
    if not case_dir or not os.path.isdir(case_dir):
        return []
    canonical = f'{case_id}.zip'
    cache = archive_index.load_cache(case_dir)
    items = []
    try:
        names = os.listdir(case_dir)
    except OSError:
        return []
    for name in names:
        if not (name == canonical or (name.startswith(case_id + '-') and name.endswith('.zip'))):
            continue
        path = os.path.join(case_dir, name)
        try:
            if not os.path.isfile(path):
                continue
            stat = os.stat(path)
        except OSError:
            continue
        cached = archive_index.read_cached_entry(cache, name, stat) or {}
        sha256_hex = cached.get('sha256')
        items.append({
            'stored_name': name,
            'target_path': path,
            'size': stat.st_size,
            'mtime': int(stat.st_mtime),
            'mtime_ns': stat.st_mtime_ns,
            'mtime_iso': _unix_to_utc_iso(stat.st_mtime),
            'sha256': sha256_hex,
            'upload_source': cached.get('upload_source') or 'unknown',
            'upload_id': cached.get('upload_id'),
            'task_id': cached.get('task_id'),
            'trace_id': cached.get('trace_id'),
            'finished_at': cached.get('finished_at') or _unix_to_utc_iso(stat.st_mtime),
            'archive_bind_key': archive_index.archive_bind_key(stat, sha256_hex),
        })
    items.sort(key=lambda item: (item['mtime_ns'], item['stored_name']), reverse=True)
    return items


def _scan_active_sessions_by_filename(target_filenames=None):
    """严格只读扫描 SESSION_STORE，按 filename 分组返回未过期会话列表。

    不调用 load_upload_session（避免顺手删文件）；遇到写入中的半截 JSON 直接跳过。
    """
    session_store = app.config['SESSION_STORE']
    grouped = {}
    now_ts = time.time()
    expire_sec = SESSION_EXPIRE_HOURS * 3600
    try:
        names = os.listdir(session_store)
    except OSError as exc:
        app.logger.warning(
            f'[REQ] case_status session_store_unavailable err={exc} '
            f'trace={_trace_id()} metric=case_status_scan_degraded_total'
        )
        return grouped

    for name in names:
        if not name.endswith('.json'):
            continue
        try:
            with open(os.path.join(session_store, name)) as handle:
                data = json.load(handle)
        except (OSError, ValueError):
            continue
        if not isinstance(data, dict):
            continue
        fn = data.get('filename')
        if not fn:
            continue
        if target_filenames is not None and fn not in target_filenames:
            continue
        last_ts = _parse_utc_timestamp(data.get('last_updated'))
        if last_ts is not None and (now_ts - last_ts) > expire_sec:
            continue
        grouped.setdefault(fn, []).append(data)
    return grouped


def _serialize_case_session(data, now_ts):
    """将单条会话 JSON 规范化为 /case_status 对外结构，并判定停滞状态。"""
    status = (data.get('status') or 'uploading').strip().lower()
    file_size = int(data.get('file_size') or 0)
    uploaded_size = int(data.get('uploaded_size') or 0)
    if status == 'done' and file_size > 0:
        progress = 100
    elif file_size > 0:
        progress = min(100, int(uploaded_size * 100 / file_size))
    else:
        progress = 0
    chunks = data.get('chunks')
    received_chunks = len(chunks) if isinstance(chunks, (list, dict)) else 0
    chunk_total = data.get('chunk_total') or (_chunk_total_for(file_size) if file_size > 0 else None)

    last_ts = _parse_utc_timestamp(data.get('last_updated'))
    start_ts = _parse_utc_timestamp(data.get('start_time'))
    anchor_ts = last_ts if last_ts is not None else start_ts
    idle_seconds = max(0, int(now_ts - anchor_ts)) if anchor_ts is not None else None

    stalled = idle_seconds is not None and (
        (status == 'uploading' and idle_seconds >= STALL_THRESHOLD_SECONDS)
        or (status == 'pending' and idle_seconds >= PROCESSING_STALL_THRESHOLD_SECONDS)
    )

    return {
        'upload_id': data.get('upload_id'),
        'filename': data.get('filename'),
        'status': status,
        'progress': progress,
        'uploaded_size': uploaded_size,
        'file_size': file_size,
        'received_chunks': received_chunks,
        'chunk_total': chunk_total,
        'start_time': _unix_to_utc_iso(data.get('start_time')),
        'last_updated': _unix_to_utc_iso(data.get('last_updated')),
        'finished_at': _unix_to_utc_iso(data.get('finished_at')),
        'idle_seconds': idle_seconds,
        'stalled': stalled,
        'error': data.get('error'),
        # 外部响应严禁暴露宿主机物理绝对路径，仅返回文件名与是否已落盘标记
        'stored_name': os.path.basename(data.get('target_path') or '') or None,
        'archived_on_disk': bool(data.get('target_path')),
        'digest': data.get('digest'),
        'upload_source': data.get('upload_source') or 'unknown',
        'task_id': data.get('task_id'),
        'trace_id': data.get('trace_id'),
    }


def _build_case_status_payload(case_id, raw_sessions, checked_at, now_ts):
    """组装单个工单的完整状态（全部归档 + 全部未过期会话 + 汇总统计）。"""
    archives = _list_case_archives(case_id)
    sorted_raw = sorted(
        raw_sessions,
        key=lambda item: float(item.get('start_time') or 0),
        reverse=True,
    )
    sessions = [_serialize_case_session(item, now_ts) for item in sorted_raw]

    active_upload_count = sum(1 for s in sessions if s['status'] == 'uploading')
    processing_count = sum(1 for s in sessions if s['status'] == 'pending')
    stalled_count = sum(1 for s in sessions if s['stalled'])
    failed_session_count = sum(1 for s in sessions if s['status'] == 'failed')

    # 不对外暴露磁盘绝对路径之外的内部敏感结构：archives 仅保留文件名与元信息
    public_archives = [
        {k: v for k, v in item.items() if k != 'target_path'}
        for item in archives
    ]
    return {
        'case_id': case_id,
        'checked_at': checked_at,
        'trace_id': _trace_id(),
        'archives': public_archives,
        'sessions': sessions,
        'summary': {
            'has_archive': len(public_archives) > 0,
            'archive_count': len(public_archives),
            'active_upload_count': active_upload_count,
            'processing_count': processing_count,
            'stalled_count': stalled_count,
            'failed_session_count': failed_session_count,
        },
    }


@app.route('/archive_status', methods=['GET'])
def archive_status():
    """按产物名回报归档事实，供平台核验 P1 直传是否真的落地。

    为什么必须由服务端回答：P1 链路上平台没有源包副本，acli 报"上传成功"
    是唯一证据。归档件是否存在、多大、什么时候落地，只能在落盘侧看。

    同名不覆盖时会改存 ``{工单号}-{时间戳}.zip``，因此这里取目录内最新一条
    并回传真实文件名——不能假设"文件名 == 工单号 + .zip"。
    """
    filename = (request.args.get('filename') or '').strip()
    if not validate_filename(filename):
        return jsonify({'error': 'Invalid filename'}), 400
    case_id = filename[: -len('.zip')]
    archives = _list_case_archives(case_id)

    if not archives:
        return jsonify({
            'found': False,
            'status': 'missing',
            'filename': filename,
        }), 200

    latest = archives[0]
    return jsonify({
        'found': True,
        'status': 'archived',
        'filename': filename,
        'stored_name': latest['stored_name'],
        'archived_on_disk': True,
        'size': latest['size'],
        'mtime': latest['mtime'],
        'finished_at': datetime.fromtimestamp(latest['mtime']).isoformat(),
        # O(1) 读取 .digests.json 缓存摘要，绝不现场哈希大文件
        'sha256': latest['sha256'],
        'upload_source': latest['upload_source'],
        'task_id': latest['task_id'],
        'archive_bind_key': latest['archive_bind_key'],
    }), 200


# 归档件内容清单的条目上限：只回答"包里有什么"，不把几十万条目的极端包撑爆内存。
ARCHIVE_MANIFEST_MAX_ENTRIES = 500
# 条目名回传上限：中央目录里的名字可能异常长，截断只为展示与对账，不影响计数。
ARCHIVE_MANIFEST_NAME_MAX = 256
# 允许的归档件名：规范名或同工单改存名（Q{13位}[-{14位时间戳}].zip）。
STORED_NAME_PATTERN = r'Q[0-9]{13}(?:-[0-9]{14})?\.zip'


def _resolve_archive_for_manifest(case_id, filename, stored_name, size=None, size_mode='exact'):
    """按参数定位**本次核验对应的那一份**归档件，找不到返回 None。

    第一性原理：内容清单必须与交付核验指向同一个文件。同工单会因重采留下
    ``Qxxx-时间戳.zip``，只按"最新包"取会给这次任务背书别人的包。定位顺序：

    1. 给了 ``stored_name`` → 只接受完全一致的那一个（交付时已确定文件名）；
    2. 给了 ``size`` → 只接受体积相符的那一个（交付时已确定体积，重采后旧包
       仍在目录里，靠体积能把本任务的包挑回来）；
    3. 都没给 → 退回归档目录里最新一份（仅兼容旧调用方，平台不走这条路）。
    """
    archives = _list_case_archives(case_id)
    if not archives:
        return None
    wanted = (stored_name or '').strip()
    if wanted:
        if wanted != filename and not wanted.startswith(case_id + '-'):
            return None
        for item in archives:
            if item['stored_name'] == wanted:
                return item
        return None
    if size is not None:
        # 按体积定位：同工单重采后，旧包会改存成 ``Qxxx-时间戳.zip`` 留在原地，
        # 规范名指向最新那一份。调用方带着**本任务自己的体积**来时，规范名可能
        # 已经是别人的包，必须靠体积挑回本任务那一份（实测 37 个多批次工单里
        # 每个任务都唯一命中，零歧义）。
        if size_mode == 'at_least':
            # 节点观测体积是下界（可能停在 zip 收尾前），真实归档是最接近它的
            # 那一份；差异过大说明是别的批次，因此取最小而不是最新。
            matched = [item for item in archives if int(item['size']) >= int(size)]
            return min(matched, key=lambda item: int(item['size'])) if matched else None
        matched = [item for item in archives if int(item['size']) == int(size)]
        if matched:
            return matched[0]
        # 体积对不上：归档件不是本任务的产物（或已被覆盖），如实回报，
        # 绝不退回"取最新一份"去给别的批次背书。
        return None
    return archives[0]


def _inspect_archive_entries(path):
    """只读 zip 中央目录，返回 (readable, entries, entry_count, entry_total_bytes, has_encrypted, reason)。

    物理事实：zip 的目录信息固定在文件尾，``zipfile`` 只会 seek 到 EOCD 再读
    中央目录，**不会解压任何条目**。客户包全条目加密也不影响读目录，因此这里
    不使用 ``unzip -t``：密码不对时它会把正常包报成损坏。
    """
    entries = []
    entry_count = 0
    entry_total_bytes = 0
    has_encrypted = False
    try:
        with zipfile.ZipFile(path, 'r') as zf:
            for info in zf.infolist():
                entry_count += 1
                entry_total_bytes += int(info.file_size or 0)
                if info.flag_bits & 0x1:
                    has_encrypted = True
                if len(entries) < ARCHIVE_MANIFEST_MAX_ENTRIES:
                    name = os.path.basename(info.filename or '')
                    entries.append({
                        'name': name[:ARCHIVE_MANIFEST_NAME_MAX],
                        'size': int(info.file_size or 0),
                        'compressed': int(info.compress_size or 0),
                        'encrypted': bool(info.flag_bits & 0x1),
                    })
    except (zipfile.BadZipFile, OSError) as exc:
        # 包在、但目录读不出来：如实回报 unreadable，由平台判"内容不可信"。
        return False, [], 0, 0, False, f'central_directory_unreadable: {exc}'
    return True, entries, entry_count, entry_total_bytes, has_encrypted, ''


@app.route('/archive_manifest', methods=['GET'])
def archive_manifest():
    """按产物名回报归档件的**内容事实**（条目数 / 总字节 / 条目列表）。

    为什么由 5888 回答：内容核验原先由客户机 bridge 去读 HCI 节点上的临时包，
    但 P1 直传成功后 acli 会立刻自删该包，探测必然读到"文件不存在"，于是正常
    交付被误判成"包内容无法读取"。归档件是同一份字节的持久副本，保留期内不会
    随节点清理而消失，因此这里才是内容事实的权威来源。

    边界：
    * 只读，不解压、不现场哈希（摘要取 ``.digests.json`` 缓存）；
    * 定位优先级 ``stored_name`` > ``size`` > 最新一份，前两者都是"交付时已知的
      事实"，用它们才能把本任务的包从同工单的多个批次里挑出来；
    * 找不到返回 ``200 found=false``，**不是 404**——404 留给"旧版没有该端点"，
      平台据此区分"还没同步"与"归档不存在"，避免把升级顺序问题写成坏包。
    """
    filename = (request.args.get('filename') or '').strip()
    if not validate_filename(filename):
        return jsonify({'error': 'Invalid filename'}), 400
    case_id = filename[: -len('.zip')]
    stored_name = (request.args.get('stored_name') or '').strip()
    if stored_name:
        # 改存名必须同时满足"格式白名单"和"属于同一工单"，否则 400：
        # 这类请求是调用方拼错了键，不能降级成 found=false 去诱导平台重试。
        if re.fullmatch(STORED_NAME_PATTERN, stored_name) is None:
            return jsonify({'error': 'Invalid stored_name'}), 400
        if stored_name != filename and not stored_name.startswith(case_id + '-'):
            return jsonify({'error': 'stored_name_mismatch'}), 400

    size_text = (request.args.get('size') or '').strip()
    size = None
    if size_text:
        if not size_text.isdigit() or int(size_text) <= 0:
            return jsonify({'error': 'Invalid size'}), 400
        size = int(size_text)
    size_mode = (request.args.get('size_mode') or 'exact').strip() or 'exact'
    if size_mode not in ('exact', 'at_least'):
        return jsonify({'error': 'Invalid size_mode'}), 400

    archive = _resolve_archive_for_manifest(
        case_id, filename, stored_name, size=size, size_mode=size_mode,
    )
    if archive is None:
        # 目录里明明有包、只是体积对不上：这是"另一个批次的产物"，与"归档没到"
        # 是两件事，调用方要能分开处理，所以用不同状态回报。
        case_archive_count = len(_list_case_archives(case_id))
        return jsonify({
            'found': False,
            'status': 'size_mismatch' if (case_archive_count and size is not None) else 'missing',
            'filename': filename,
            'stored_name': stored_name or None,
            'size': size,
            'archive_count': case_archive_count,
        }), 200

    readable, entries, entry_count, entry_total_bytes, has_encrypted, reason = (
        _inspect_archive_entries(archive['target_path'])
    )
    payload = {
        'found': True,
        'status': 'inspected' if readable else 'unreadable',
        'filename': filename,
        'stored_name': archive['stored_name'],
        'size': archive['size'],
        'mtime': archive['mtime'],
        'finished_at': archive['finished_at'],
        'sha256': archive['sha256'],
        'upload_source': archive['upload_source'],
        'task_id': archive['task_id'],
        'archive_bind_key': archive['archive_bind_key'],
        'readable': readable,
        'reader': 'zip central directory',
        'entry_count': entry_count,
        'entry_total_bytes': entry_total_bytes,
        'entries': entries,
        'has_encrypted': has_encrypted,
        'entries_capped': entry_count > len(entries),
    }
    if not readable:
        payload['reason'] = reason
    app.logger.info(
        f"[REQ] archive_manifest case={case_id} stored={archive['stored_name']} "
        f"size_match={'exact' if size is not None and size_mode == 'exact' else size_mode} "
        f"readable={readable} entries={entry_count} size={archive['size']} "
        f"trace={_trace_id()} metric=archive_manifest_total"
    )
    return jsonify(payload), 200


@app.route('/case_status', methods=['GET'])
def case_status():
    """完整工单状态只读查询：返回该工单的全部归档件 + 全部未过期上传会话 + 停滞判定。"""
    raw_case_id = request.args.get('case_id') or ''
    if '\r' in raw_case_id or '\n' in raw_case_id:
        return jsonify({'error': 'Invalid case_id'}), 400
    case_id = raw_case_id.strip()
    filename = f'{case_id}.zip'
    if not validate_filename(filename):
        return jsonify({'error': 'Invalid case_id'}), 400
    case_ok, case_mode, case_reason = validate_case_id(filename)
    if not case_ok:
        _log_guard('case_id_rejected', file=filename, mode=case_mode,
                   reason=case_reason, metric='case_reject_total')
        return jsonify({'error': 'Invalid case_id', 'reason': case_reason}), 400

    now_ts = time.time()
    checked_at = datetime.fromtimestamp(now_ts, tz=UTC).isoformat()
    grouped = _scan_active_sessions_by_filename({filename})
    payload = _build_case_status_payload(case_id, grouped.get(filename, []), checked_at, now_ts)
    summary = payload['summary']
    app.logger.info(
        f"[REQ] case_status case_id={case_id} archives={summary['archive_count']} "
        f"active={summary['active_upload_count']} processing={summary['processing_count']} "
        f"stalled={summary['stalled_count']} failed={summary['failed_session_count']} "
        f"trace={_trace_id()} metric=case_status_total"
    )
    return jsonify(payload), 200


@app.route('/cases/status/batch', methods=['POST'])
def cases_status_batch():
    """批量工单完整状态查询（供 HTP 后台定期对账使用，单次最多 50 个工单）。"""
    body = request.get_json(silent=True)
    if not isinstance(body, dict):
        return jsonify({'error': 'Invalid JSON payload'}), 400
    raw_ids = body.get('case_ids')
    if not isinstance(raw_ids, list) or not raw_ids:
        return jsonify({'error': 'case_ids must be a non-empty list'}), 400

    # 去重保序并逐条严格校验，任意非法即拒绝（fail-closed）
    case_ids = []
    seen = set()
    for raw in raw_ids:
        if not isinstance(raw, str) or '\r' in raw or '\n' in raw:
            return jsonify({'error': 'Invalid case_id in list'}), 400
        cid = raw.strip()
        if cid in seen:
            continue
        fn = f'{cid}.zip'
        if not validate_filename(fn):
            return jsonify({'error': f'Invalid case_id: {cid}'}), 400
        case_ok, case_mode, case_reason = validate_case_id(fn)
        if not case_ok:
            _log_guard('case_id_rejected', file=fn, mode=case_mode,
                       reason=case_reason, metric='case_reject_total')
            return jsonify({'error': f'Invalid case_id: {cid}', 'reason': case_reason}), 400
        seen.add(cid)
        case_ids.append(cid)

    if len(case_ids) > BATCH_STATUS_MAX_CASES:
        return jsonify({
            'error': f'Too many case_ids, max is {BATCH_STATUS_MAX_CASES}',
            'max_cases': BATCH_STATUS_MAX_CASES,
        }), 400

    now_ts = time.time()
    checked_at = datetime.fromtimestamp(now_ts, tz=UTC).isoformat()
    target_filenames = {f'{cid}.zip' for cid in case_ids}
    grouped = _scan_active_sessions_by_filename(target_filenames)

    items = {
        cid: _build_case_status_payload(cid, grouped.get(f'{cid}.zip', []), checked_at, now_ts)
        for cid in case_ids
    }
    app.logger.info(
        f"[REQ] cases_status_batch count={len(case_ids)} "
        f"trace={_trace_id()} metric=cases_status_batch_total"
    )
    return jsonify({
        'checked_at': checked_at,
        'trace_id': _trace_id(),
        'count': len(items),
        'items': items,
    }), 200


def _unix_to_utc_iso(value):
    """把会话时间戳统一成带 +00:00 的 UTC ISO。

    平台 ``_session_matches_generation`` 会拿它和 aware 的 ``created_at``
    比较，返回 naive 字符串会直接抛 TypeError 变成 500；旧会话里若是
    naive ISO，按 5888 本机时区解释后再转 UTC，不能粗暴补 UTC。
    """
    if value is None:
        return None
    try:
        if isinstance(value, str):
            parsed = datetime.fromisoformat(value.replace('Z', '+00:00'))
            if parsed.tzinfo is None:
                parsed = parsed.astimezone()
            return parsed.astimezone(UTC).isoformat()
        return datetime.fromtimestamp(float(value), tz=UTC).isoformat()
    except (TypeError, ValueError, OSError, OverflowError):
        return None


def _latest_archived(filename):
    """只读地找该工单最新归档件；会话被 24h reaper 清掉后靠它兜底。

    与 ``archive_status`` 同一套命名规则：同名件或 ``{工单号}-{时间戳}.zip``，
    取 mtime 最新。绝不写文件、绝不现算摘要（大包逐字节读会拖垮上传）。
    """
    case_id = filename[: -len('.zip')]
    archives = _list_case_archives(case_id)
    if not archives:
        return None
    latest = archives[0]
    return {
        'stored_name': latest['stored_name'],
        'archived_on_disk': True,
        'size': latest['size'],
        'mtime_iso': latest['mtime_iso'],
        'sha256': latest['sha256'],
    }


@app.route('/upload_progress', methods=['GET'])
def upload_progress():
    """按产物名回报 P1 直传的真实进度（平台管理端进度代理的数据源）。

    为什么单独做端点：P1 由节点 acli 自己 ``init_upload``，平台拿不到
    ``upload_id``，产物名是两侧唯一公共键；``/upload_status`` 需要
    ``upload_id``，``/archive_status`` 只有「落地/没落地」两态，都回答
    不了「传到百分之几」。

    四条硬约束：
    1. **只读**：不创建/删除会话，不删分片，不改状态。因此绝不能调用
       ``load_upload_session``——它发现会话过期会顺手删会话与分片；
    2. **代际**：同一工单可能有多轮上传，取 ``start_time`` 最新会话，并
       转成 UTC ISO，平台据此与 ``task.created_at`` 对齐，避免把上一轮
       的 100% 当成本轮；
    3. **终态不丢**：会话被 24h reaper 清掉后，归档件仍是权威事实，兜底
       回报 ``status=done`` / ``progress=100``；否则「已交付的 P1」会被
       显示成「暂无记录」，正是 Q2026111000243 那类误判的翻版；
    4. **查不到 ≠ 失败**：两者都无才返回 ``found=false`` 且 HTTP 200，
       平台显示「暂无记录」，不写交付失败。
    """
    filename = (request.args.get('filename') or '').strip()
    if not validate_filename(filename):
        return jsonify({'error': 'Invalid filename'}), 400

    session_store = app.config['SESSION_STORE']
    best = None
    try:
        for name in os.listdir(session_store):
            if not name.endswith('.json'):
                continue
            try:
                with open(os.path.join(session_store, name)) as handle:
                    data = json.load(handle)
            except (OSError, ValueError):
                # 上传进程正在原子替换，读到半截或文件消失都只跳过本条
                continue
            if not isinstance(data, dict) or data.get('filename') != filename:
                continue
            # 只读地跳过过期会话；不调用会删文件的 load_upload_session
            last = data.get('last_updated')
            try:
                if last and (datetime.now() - datetime.fromisoformat(str(last))) > timedelta(
                        hours=SESSION_EXPIRE_HOURS):
                    continue
            except (TypeError, ValueError):
                pass
            if best is None or float(data.get('start_time') or 0) > float(
                    best.get('start_time') or 0):
                best = data
    except OSError as exc:
        # 目录暂时不可读：降级成「查不到」，绝不让管理页拿到 500
        app.logger.warning(
            f'[REQ] upload_progress session_store_unavailable err={exc} '
            f'trace={_trace_id()} metric=upload_progress_scan_degraded_total')

    if best is None:
        archived = _latest_archived(filename)
        if archived is None:
            app.logger.info(
                f'[REQ] upload_progress not_found file={filename} '
                f'trace={_trace_id()} metric=upload_progress_not_found_total')
            return jsonify({'found': False, 'filename': filename}), 200
        app.logger.info(
            f'[REQ] upload_progress archived file={filename} '
            f'trace={_trace_id()} metric=upload_progress_archived_total')
        return jsonify({
            'found': True,
            'upload_id': None,
            'filename': filename,
            'status': 'done',
            'uploaded_size': archived['size'],
            'file_size': archived['size'],
            'progress': 100,
            'received_chunks': None,
            'chunk_total': None,
            'error': None,
            'stored_name': archived['stored_name'],
            'archived_on_disk': True,
            'digest': (
                {'sha256': archived['sha256'], 'size': archived['size']}
                if archived.get('sha256')
                else None
            ),
            'start_time': archived['mtime_iso'],
            'last_updated': archived['mtime_iso'],
            'finished_at': archived['mtime_iso'],
        }), 200

    file_size = int(best.get('file_size') or 0)
    uploaded_size = int(best.get('uploaded_size') or 0)
    progress = min(100, int(uploaded_size * 100 / file_size)) if file_size > 0 else 0
    chunks = best.get('chunks')
    received = len(chunks) if isinstance(chunks, (list, dict)) else 0

    app.logger.info(
        f'[REQ] upload_progress hit file={filename} status={best.get("status")} '
        f'progress={progress} trace={_trace_id()} metric=upload_progress_hit_total')
    return jsonify({
        'found': True,
        'upload_id': best.get('upload_id'),
        'filename': filename,
        'status': best.get('status'),
        'uploaded_size': uploaded_size,
        'file_size': file_size,
        'progress': progress,
        'received_chunks': received,
        'chunk_total': best.get('chunk_total'),
        'error': best.get('error'),
        'stored_name': os.path.basename(best.get('target_path') or '') or None,
        'archived_on_disk': bool(best.get('target_path')),
        'digest': best.get('digest'),
        'start_time': _unix_to_utc_iso(best.get('start_time')),
        'last_updated': best.get('last_updated'),
        'finished_at': _unix_to_utc_iso(best.get('finished_at')),
    }), 200


@app.route('/tickets/exists', methods=['GET'])
def ticket_exists():
    """只读探测已解压工单目录是否存在，供跨区域（深圳→马来）毫秒级路由使用。"""
    started = time.monotonic()
    ticket = (request.args.get('ticket') or '').strip()
    if (not ticket or ticket in ('.', '..')
            or not _SAFE_TICKET_DIR_RE.fullmatch(ticket)):
        return jsonify({'error': 'Invalid ticket parameter',
                        'trace_id': _trace_id()}), 400
    root_real = os.path.realpath(TICKETS_ROOT)
    target_real = os.path.realpath(os.path.join(root_real, ticket))
    inside = (target_real != root_real
              and target_real.startswith(root_real.rstrip(os.sep) + os.sep))
    exists = inside and os.path.isdir(target_real)
    latency_ms = int((time.monotonic() - started) * 1000)
    app.logger.info(
        f'ticket_exists_probe ticket={ticket} exists={exists} '
        f'latency_ms={latency_ms} trace={_trace_id()}'
    )
    return jsonify({
        'exists': exists,
        'ticket': ticket,
        'trace_id': _trace_id(),
    }), 200


@app.route('/healthz', methods=['GET'])
def healthz():
    """探活端点：只回报进程存活、目录可写与本次代码版本，不做任何重活。

    ``build`` 是 app.py 自身的 mtime，用来判断"这个 worker 加载的是哪一版代码"。
    为什么需要：5888 靠 ``max_requests`` 自然轮换让新代码生效，但轮换是逐个
    worker 完成的；2026-11-30 部署时 ``roll_workers.py`` 拿一个**早就存在**的
    端点做探针，在 4 个 worker 全都还是旧代码时就报了"已全部加载"。有了 build，
    验收判据不再依赖"本次新增了哪个端点"这种易错约定。
    """
    writable = all(os.access(p, os.W_OK) for p in
                   (UPLOAD_FOLDER, TEMP_FOLDER, SESSION_STORE))
    return jsonify({'status': 'ok' if writable else 'degraded',
                    'writable': writable,
                    'build': _BUILD_ID}), (200 if writable else 503)


@app.errorhandler(404)
def not_found_error(error):
    app.logger.warning(f"404 Not Found: {request.url}")
    return jsonify({'error': 'Resource not found'}), 404

@app.errorhandler(500)
def internal_error(error):
    redacted_headers = {
        k: ('***' if k.lower() in ('authorization', 'cookie', 'x-api-key') else v)
        for k, v in request.headers.items()
    }
    app.logger.error(
        f"500 Internal Server Error: {str(error)}\n"
        f"Request: {request.method} {request.url}\n"
        f"Headers: {redacted_headers}\n"
        f"Form data: {request.form}"
    )
    return jsonify({'error': 'Internal server error'}), 500

if __name__ == '__main__':
    app.logger.info("Starting upload server...")
    app.logger.info(f"Upload folder: {UPLOAD_FOLDER}")
    app.logger.info(f"Temp folder: {TEMP_FOLDER}")
    app.logger.info(f"Session store: {SESSION_STORE}")
    app.logger.info(f"Max file size: {MAX_FILE_SIZE} bytes")
    app.logger.info(f"Max case dir bytes: {MAX_CASE_DIR_BYTES} bytes")
    app.logger.info(f"Rate limits: {RATE_LIMITS} window={RATE_WINDOW_SEC}s")
    app.logger.info(
        f"Case id mode: whitelist={TICKET_WHITELIST_FILE or 'disabled'} "
        f"legacy_exempt={LEGACY_CASE_DIR_EXEMPT}")
    app.logger.info(f"Chunk size: {CHUNK_SIZE} bytes")
    app.logger.info(f"Session expire hours: {SESSION_EXPIRE_HOURS}")

    app.run(host='0.0.0.0', port=5888, debug=False)
