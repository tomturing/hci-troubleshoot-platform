"""
Case Service Configuration
"""

from pydantic import ConfigDict
from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    """配置类"""

    # 服务配置
    SERVICE_NAME: str = "case-service"
    SERVICE_PORT: int = 8001
    LOG_LEVEL: str = "INFO"

    # 数据库配置
    DATABASE_URL: str = "postgresql+asyncpg://hci_admin:dev_password_123@postgres:5432/hci_troubleshoot"

    # Redis配置 (可选，用于缓存)
    REDIS_URL: str = "redis://redis:6379/0"

    # KB Service 配置（Case 关闭时推送摘要，异步 fire-and-forget）
    KB_SERVICE_URL: str = "http://kb-service:8004"
    INTERNAL_API_TOKEN: str = "hci-dev-internal-token"
    KB_PUSH_ENABLED: bool = True  # 环境变量 KB_PUSH_ENABLED=false 可禁用

    # 日志收集制品存储（P2 段②：客户 PC → 平台 分块上传）
    # 单任务 2–20 GiB，使用本地共享卷；平台不做自动清理，容量告警由前端展示。
    LOG_COLLECT_STORAGE_ROOT: str = "/var/lib/log-collect"
    # 分片大小必须按「单请求耗时」反推，而不是按内存效率反推。
    #
    # 第一性原理：一个分片 = 一次 PUT = 一次完整的网关读窗口。网关（Traefik）
    # 读完整个请求（含 body）的时限默认只有 60s，客户侧上行常见 0.3–4 MB/s，
    # 于是 32 MiB 分片在 0.5 MB/s 链路上需要 64s —— 请求必然被网关掐断，
    # 表现为「平台返回 HTTP 502」，且重试永远停在同一片（Q2026102801062：
    # 72/103 片后再无进展，每轮 attempt 精确耗时 3×60s）。8 MiB 把单请求
    # 窗口压到 16–32s，即使网关超时未放宽也不会必然失败。
    # 代价是分片数 ×4（3.4 GB 包 103 → 409 片），只增加 HTTP 往返次数；
    # 服务端按文件逐片落盘、合并仍是流式，不产生额外内存或磁盘峰值。
    LOG_COLLECT_CHUNK_SIZE_BYTES: int = 8 * 1024 * 1024
    LOG_COLLECT_MAX_ARCHIVE_BYTES: int = 25 * 1024 * 1024 * 1024  # 25 GiB
    LOG_COLLECT_UPLOAD_TOKEN_TTL_HOURS: int = 24
    # 数据面 token 签名密钥；留空时由 INTERNAL_API_TOKEN 派生，避免新增必填配置。
    LOG_COLLECT_UPLOAD_SECRET: str = ""

    # P2 段③：平台代传日志服务器（与 acli 插件一致，插件只认官方域名白名单）。
    LOG_COLLECT_RELAY_URL: str = "https://acli.sangfor.com.cn:5888"
    LOG_COLLECT_RELAY_ENABLED: bool = True
    # 5888 的 ACLI_UPLOAD_TOKEN。留空 = 对方未启用鉴权（当前现网），此时不发认证头。
    # 切换顺序（不可颠倒）：先给本项配置真实值并部署平台侧 → 再在 5888 上设置
    # ACLI_UPLOAD_TOKEN 并重启。反过来会让所有代传立刻 401。
    LOG_COLLECT_RELAY_TOKEN: str = ""
    # 代传租约：running 状态必须靠心跳续租，超时即视为「执行者已死」可被抢占。
    # 心跳由独立协程发送，所以单个 300s 分片超时期间也在续租；本值只需覆盖
    # 「进程已死但没人写终态」的判定窗口。默认 120s 对应 30s 心跳。
    LOG_COLLECT_RELAY_STALE_SECONDS: int = 120
    # 代传并发闸门：每个在途代传在内存里持有 1 个整片（约 10 MiB，由 5888 的
    # init_upload 决定，不能改小），叠加 httpx 的 multipart 缓冲，并发数直接
    # 决定进程 RSS 峰值。2026-11-06 Q2026110600940（9.59 GiB / 982 片）在无上限
    # 并发下把 case-service 撑到 OOMKilled，重启的两秒里网关回 503，前端据此
    # 把一次最终成功的归档判成 failed。默认 3：配合 1 GiB 配额留足余量。
    LOG_COLLECT_RELAY_MAX_CONCURRENCY: int = 3

    # P1 直传票据（2026-11-03）：5888 启用 ACLI_UPLOAD_TOKEN 后，节点 acli 的
    # 直传（P1）因为没有认证头而被 401 全量打回。acli 1.0.0 起支持
    # `-L|--url-header`，可由 bridge 注入请求头，所以平台改为签发 per-task
    # 短期票据，5888 只验签、不回查平台。
    #
    # 留空 = 票据能力未启用：P1 必须自动降级为 P2，**不能**把无凭据的直传放出去
    # （那等于让 5888 再吃一次 401，用户看到的是"上传失败"）。
    # 与 5888 的 ACLI_P1_TICKET_SECRET 必须是同一个值；切换顺序：
    # 先在两处都配上 → 再让前端/ bridge 开始下发票据，反过来只是继续走旧路径。
    LOG_COLLECT_P1_TICKET_SECRET: str = ""
    # 票据有效期要盖住「采集 30 分钟 + 上传 2 小时」的最坏情况，同时短到
    # 泄露后无法长期复用。12 小时与 P1 采集窗口同量级。
    LOG_COLLECT_P1_TICKET_TTL_HOURS: int = 12
    # HTP 与 log-server 定期状态对账周期与批量上限（每 30s 刷新全量非结束工单）
    LOG_COLLECT_RECONCILE_INTERVAL_SECONDS: int = 30
    LOG_COLLECT_RECONCILE_BATCH_SIZE: int = 50
    LOG_COLLECT_RECONCILE_LOOKBACK_DAYS: int = 7
    # 管理端「当天 / 近 N 天」按自然日切分，必须有一个明确的业务时区：
    # 库内存 UTC，界面按浏览器本地时间展示，二者不能互相推断。
    # 2026-12-03 现场：按滚动 24h 解释「当天」，下午打开会把昨天下午的任务算进来。
    LOG_COLLECT_QUERY_TIMEZONE: str = "Asia/Shanghai"

    # DSH 诊断会话归档：只读挂载 DSH 容器内 $DSH_HOME/sessions 的副本。
    # 目录不存在时（未部署 DSH / 未配挂载）静默跳过，不能让工单详情接口因此 500。
    DSH_SESSIONS_DIR: str = "/var/lib/hci/dsh-sessions"
    DSH_SESSIONS_INGEST_ENABLED: bool = True
    # 单次请求最多扫多少个会话文件：文件按 mtime 倒序，新会话优先；
    # 上限的意义是给「首次访问一个全新部署」设一个可预期的耗时天花板。
    DSH_SESSIONS_MAX_FILES: int = 60
    # 单个会话解压后的正文上限。DSH 会话实测 0.1–3 MB，16 MiB 足够覆盖长会话，
    # 又能避免一个异常文件把内存吃穿。
    DSH_SESSIONS_MAX_BYTES: int = 16 * 1024 * 1024
    # 后台增量入库间隔。为什么必须有后台节拍：会话入库此前只在「打开某个工单的
    # 诊断记录」时才发生，日志收集列表页读的是同一张表，却从不触发扫描 ——
    # 于是「最近会话活动」会停在最后一次有人点开详情的那一刻（实测 stale 三周）。
    # 60s 是列表自动刷新（10s）与扫描成本（增量 0.3s / 冷启动十几秒）的折中。
    DSH_SESSIONS_INGEST_INTERVAL_SECONDS: float = 60.0
    # 后台扫描上限刻意大于请求内扫描（60）：列表要覆盖「近 N 天有日志任务的工单」，
    # 只扫最新 60 个文件时实测 130 个工单仅 27 个能匹配到会话；放到 400 后到 58 个。
    # 400 个文件的冷启动实测约 27s，热态下绝大多数文件走 size/mtime 跳过。
    DSH_SESSIONS_BACKGROUND_MAX_FILES: int = 400

    # ── acli 插件（链路收口 v2.0）──────────────────────────────────────────────
    # 服务端不持有 bridge 地址与 SSH 凭据；旧下发链路已随 D1 删除，
    # 插件到达节点由客户侧 acli_sync 第二阶段持短期只读票据拉取 manifest 驱动。
    # 插件包存储（沿用诊断服务「持久卷 objects/」范式）：目录不存在时
    # package 端点 fail-closed 回 404 package_source_undefined，不影响
    # manifest 内联文件收敛路径。
    ACLI_PLUGIN_PACKAGE_ROOT: str = "/var/lib/acli-plugins/objects"
    # 票据有效期上限：盖住一次阶段二（拉 manifest + 逐包下载）即可，
    # 短到泄露后无法长期复用；签发时强制收敛到 (0, 本值]。
    ACLI_PLUGIN_TICKET_TTL_SECONDS: int = 600
    model_config = ConfigDict(env_file=".env", case_sensitive=True, extra="ignore")


settings = Settings()
