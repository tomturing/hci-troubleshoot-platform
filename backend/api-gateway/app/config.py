"""
API Gateway Configuration
"""

from pydantic import ConfigDict
from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    """配置类"""

    # 服务配置
    SERVICE_NAME: str = "api-gateway"
    SERVICE_PORT: int = 8000
    LOG_LEVEL: str = "INFO"

    # Redis配置
    REDIS_URL: str = "redis://redis:6379/0"

    # PostgreSQL数据库配置
    DATABASE_URL: str = "postgresql+asyncpg://hci_admin:dev_password_123@postgres:5432/hci_troubleshoot"

    # CORS 允许的来源（逗号分隔，支持环境变量覆盖）
    ALLOWED_ORIGINS: str = "http://localhost:3001,http://localhost:3002"

    # 下游服务地址
    CASE_SERVICE_URL: str = "http://case-service:8001"
    CONVERSATION_SERVICE_URL: str = "http://conversation-service:8002"
    SCHEDULER_SERVICE_URL: str = "http://scheduler-service:8003"
    KB_SERVICE_URL: str = "http://kb-service:8004"
    AGENT_SERVICE_URL: str = "http://agent-service:8005"
    HCI_SIM_URL: str = "http://hci-sim.hci-sim-dev.svc:8080"
    HCI_SIM_CONTROL_TOKEN: str = ""
    HCI_SIM_COMPILER_ACTOR_ID: str = "bundle-factory-compiler"
    HCI_SIM_EXPERT_EDITOR_ACTOR_ID: str = "bundle-factory-expert-editor"
    HCI_SIM_EXPERT_REVIEWER_ACTOR_ID: str = "bundle-factory-expert-reviewer"
    HCI_SIM_SECURITY_ACTOR_ID: str = "bundle-factory-security"
    HCI_SIM_PUBLISHER_ACTOR_ID: str = "bundle-factory-publisher"
    DIAGNOSIS_SERVICE_URL: str = "http://diagnosis-service:8008"
    # === DSH（DeepSeek Harness）诊断入口 ===
    # DSH 部署在独立 namespace，故此处必须用完整 Service FQDN，
    # 不能用短名（短名依赖 Pod 的 DNS search 列表，跨 namespace 解析不稳定）。
    DSH_SERVICE_URL: str = "http://dsh.hci-dsh.svc.cluster.local:8080"
    # 对外暴露的子路径，需与 DSH chart 的 ingress.path 及 --public-url 保持一致
    DSH_PUBLIC_PATH: str = "/dsh/"
    # DSH-V2：与旧诊断实例使用不同的 Service、路径和会话空间。
    DSH_OFFLINE_SERVICE_URL: str = "http://dsh-offline.hci-dsh.svc.cluster.local:8080"
    DSH_OFFLINE_PUBLIC_PATH: str = "/dsh-offline/"
    # === WeKnora 知识库（独立 namespace hci-weknora） ===
    # 直连 frontend Service 而不是 app：exchange 走的是前端 nginx 的 /api 反代，
    # 与浏览器同一条链路，避免出现"浏览器能通、网关换不到 token"的错位。
    WEKNORA_SERVICE_URL: str = "http://frontend.hci-weknora.svc.cluster.local:80"
    # 对外子路径，必须与 admin-ui nginx 的 location 及 UI 构建期
    # VITE_BASE_PATH 严格一致（weknora/ui/Dockerfile）。
    WEKNORA_PUBLIC_PATH: str = "/weknora/"
    # 以下三项由 chart 从集群 Secret 注入；未配置时问答入口返回 null（不是错误）。
    WEKNORA_EMBED_CHANNEL_ID: str = ""
    WEKNORA_EMBED_PUBLISH_TOKEN: str = ""
    # 必须与渠道白名单一致，且含端口（浏览器实际地址）。
    WEKNORA_EMBED_ORIGIN: str = ""
    DIAGNOSIS_IDENTITY_MODE: str = "internal"
    # internal 模式下网关代表浏览器调用方重签内部身份时使用的租户标识。
    # 必须与 chart `diagnosisService.internalIdentity.tenantId` 保持一致，
    # 否则浏览器发起的诊断请求会被下游判为租户上下文非法（422）。
    DIAGNOSIS_INTERNAL_TENANT_ID: str = "hci-platform"

    # 内部服务间 API 鉴权 Token；同时用作出口身份签名的 HMAC 密钥
    # （见 shared/security/signature.py），必须与 conversation-service 同值。
    # 生产部署由 helm secrets.internalApiToken 注入，源码默认值仅用于本地开发。
    INTERNAL_API_TOKEN: str = "hci-dev-internal-token"

    # 服务端签发身份 Cookie（P0 修复：防客户端自报 client_id / 越权）
    # 密钥复用 INTERNAL_API_TOKEN，避免新增必须同步的配置项。
    IDENTITY_COOKIE_NAME: str = "hci_client_id"
    IDENTITY_COOKIE_SECURE: bool = False  # 生产 HTTPS 环境应设为 True

    # === 统一认证（阶段1：网关验签 auth-service 签发的 RS256 JWT）===
    # auth-service 的 JWKS 公钥端点；网关缓存公钥验签，auth-service 短暂不可用不影响已登录用户
    AUTH_JWKS_URL: str = "http://auth-service:8007/.well-known/jwks.json"
    # auth-service 控制面地址；网关转发 /api/platform-auth/*（登录等）到此服务
    AUTH_SERVICE_URL: str = "http://auth-service:8007"
    AUTH_JWT_ISSUER: str = "hci-auth-service"
    AUTH_JWT_AUD_ADMIN: str = "hci-admin"
    # admin 路径强制登录签发的 JWT：默认 true，共享内部令牌不再赋予 admin 身份，
    # 避免环境重建漏配 Secret 时静默回退成公开默认值后门。
    AUTHN_ENFORCE_ADMIN: bool = True
    # admin JWT 验签成功、下游未自报租户时，网关重签身份使用的租户标识（与下游信任模型一致）
    AUTH_DEFAULT_TENANT_ID: str = "hci-platform"
    # JWT 验签时钟偏移容忍（秒）
    AUTH_JWT_CLOCK_SKEW_SECONDS: int = 60

    # === 终端 SSH 配置 ===
    TERMINAL_ALLOW_INSECURE_HOSTS: bool = False
    TERMINAL_KNOWN_HOSTS_FILE: str = "~/.ssh/known_hosts"
    TERMINAL_CLEANUP_INTERVAL_SECONDS: int = 60

    @property
    def cors_origins(self) -> list:
        """解析 CORS 允许的来源列表"""
        return [o.strip() for o in self.ALLOWED_ORIGINS.split(",") if o.strip()]

    model_config = ConfigDict(env_file=".env", case_sensitive=True, extra="ignore")


settings = Settings()
