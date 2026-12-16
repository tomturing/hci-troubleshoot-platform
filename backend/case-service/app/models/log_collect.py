"""
日志收集任务数据模型。

设计要点：
- 任务挂在工单下（case_id 外键，ON DELETE CASCADE），与 environment 同级；
- 执行发生在 terminal_bridge，平台只保存控制面状态与制品元数据；
- ``origin_node_ip`` 不可省略：acli progress 只在该节点有效，轮询必须路由回去。
"""

from shared.database.postgres import Base
from shared.models.base import TimestampMixin, TraceableMixin
from sqlalchemy import (
    BigInteger,
    Boolean,
    Column,
    Date,
    DateTime,
    ForeignKey,
    Integer,
    LargeBinary,
    SmallInteger,
    String,
    Text,
)
from sqlalchemy.dialects.postgresql import ARRAY, INET, JSONB, UUID


class LogCollectTask(Base, TimestampMixin, TraceableMixin):
    """日志收集任务表"""

    __tablename__ = "log_collect_task"

    task_id = Column(UUID(as_uuid=True), primary_key=True, server_default="gen_random_uuid()")
    case_id = Column(String(20), ForeignKey("case.case_id", ondelete="CASCADE"), nullable=False, index=True)
    # 全平台只有一个工单号：acli log_collect -s 与产物名都直接用 case_id
    # 发起采集的节点：progress 只反映该节点的本地视图
    origin_node_ip = Column(INET, nullable=False)
    modules = Column(ARRAY(Text), nullable=False)
    date_from = Column(Date, nullable=False)
    date_to = Column(Date, nullable=False)
    ips = Column(ARRAY(Text), nullable=False)
    extra_paths = Column(ARRAY(Text), nullable=True)
    remote_url = Column(Text, nullable=True)
    status = Column(String(16), nullable=False, default="pending")
    progress = Column(SmallInteger, nullable=False, default=0)
    arch = Column(String(16), nullable=True)
    acli_version = Column(String(32), nullable=True)
    upload_mode = Column(String(16), nullable=True)
    archive_path = Column(Text, nullable=True)
    archive_size = Column(BigInteger, nullable=True)
    archive_sha256 = Column(String(64), nullable=True)
    # 平台对象索引：仅 P2 有值，P1 为 NULL（平台不留副本）。
    # 与 archive_* 解耦：archive_path 在 P1 是节点绝对路径、在 P2 是对象 key，
    # 语义混用导致"平台有没有留包"只能进容器 ls。
    object_key = Column(Text, nullable=True)
    object_size = Column(BigInteger, nullable=True)
    object_sha256 = Column(String(64), nullable=True)
    # P2 段①：从 HCI 拉取到客户 PC 的进度，rsync/SFTP 断点续传依据
    pull_offset_bytes = Column(BigInteger, nullable=True)
    pull_sha256 = Column(String(64), nullable=True)
    # P2 段③：日志服务器（5888）分块上传的续传状态，必须逐块写入
    relay_upload_id = Column(Text, nullable=True)
    relay_chunk_index = Column(Integer, nullable=True)
    relay_chunk_total = Column(Integer, nullable=True)
    relay_restarts = Column(Integer, nullable=False, default=0, server_default="0")
    relay_chunk_size = Column(Integer, nullable=True)
    # 当前（或最近一次）代传尝试轮次：`_run_with_retry` 每轮开始写一次。
    # 与 relay_restarts 的区别：restarts 记的是"会话被丢弃重建"次数，attempt 记的是
    # "整轮重试"次数——用户问"到底试了几次"时，答案是后者。
    relay_attempt = Column(Integer, nullable=False, default=0, server_default="0")
    # 最近一次失败原因（含瞬时失败）。终态成功时清空：成功任务挂一条历史错误只会误导排障。
    relay_last_error = Column(Text, nullable=True)
    relay_last_error_at = Column(DateTime(timezone=True), nullable=True)
    # 代传状态与任务主状态机解耦：主状态反映业务阶段，relay_status 反映归档结果
    relay_status = Column(String(16), nullable=False, default="none", server_default="'none'")
    relay_updated_at = Column(DateTime(timezone=True), nullable=True)
    # 交付状态与采集状态正交：status 说"采集走到哪一步"，delivery_status 说"产物是否真到了平台"。
    # 二者混用一个字段会重演 2026-10-27 的假完成——节点报 completed 就写 completed，
    # 而平台侧一个字节都没有。补交付必须能独立记录、独立重试。
    delivery_status = Column(String(16), nullable=False, default="none", server_default="'none'")
    delivery_started_at = Column(DateTime(timezone=True), nullable=True)
    delivery_finished_at = Column(DateTime(timezone=True), nullable=True)
    delivery_attempts = Column(Integer, nullable=False, default=0, server_default="0")
    delivery_error = Column(Text, nullable=True)
    # 端到端完整性结论：verified = 节点源包摘要与平台合并结果一致（有基线且相符）；
    # unverified = 没拿到基线，只做了传输层校验，不得对外宣称"完整性已校验"。
    # 校验失败不是一种状态：它表现为 complete 返回 4xx，制品不会落库。
    integrity_state = Column(
        String(16), nullable=False, default="unverified", server_default="'unverified'"
    )
    # 清理：平台只标记与告警，绝不自动删除，也不提供删除 API
    cleanup_state = Column(String(16), nullable=False, default="none", server_default="'none'")
    cleanup_reason = Column(String(64), nullable=True)
    cleanup_ack_by = Column(String(64), nullable=True)
    cleanup_ack_at = Column(DateTime(timezone=True), nullable=True)
    archive_deleted = Column(Boolean, nullable=False, default=False, server_default="false")
    archive_deleted_at = Column(DateTime(timezone=True), nullable=True)
    archive_deleted_by = Column(String(64), nullable=True)
    # 自定义场景（acli -c）：只追加路径，不替代 modules（config.modules 永不生效）。
    # 三个字段缺一不可：id+revision 证明"用的哪一版"，sha256 证明"下发的就是这一版"。
    custom_scenario_id = Column(UUID(as_uuid=True), nullable=True)
    custom_scenario_revision = Column(Integer, nullable=True)
    config_path = Column(Text, nullable=True)
    config_sha256 = Column(String(64), nullable=True)
    path_count = Column(Integer, nullable=True)
    # 下发前预检未命中的路径：非空意味着"这次可能少收"，必须让用户看见。
    preflight_missing = Column(JSONB, nullable=True)
    # spc 场景：清单是节点本地文件，bridge 逐台覆写后再下发。
    # 必须落库"写了哪几台、备份叫什么、还原了没有"——否则事后无法判断
    # 节点上残留的是平台清单还是原件，也无法知道哪台需要人工兜底。
    spc_slot = Column(String(32), nullable=True)
    spc_sha256 = Column(String(64), nullable=True)
    spc_hosts = Column(JSONB, nullable=True)
    # 本次下发的全部槽位；多槽位时终态与平台兜底还原必须逐槽位重放。
    spc_slots = Column(JSONB, nullable=True)
    restore_status = Column(String(16), nullable=False, default="none", server_default="'none'")
    # 脚本下发证据：与 spc_* 同构，但目录与还原动作独立（script/<code>）。
    # 空表示本次没有覆写任何脚本（用节点原件或自由输入路径）。
    script_codes = Column(JSONB, nullable=True)
    script_sha256 = Column(JSONB, nullable=True)
    script_hosts = Column(JSONB, nullable=True)
    script_restore_status = Column(String(16), nullable=False, default="none", server_default="'none'")
    # 三域状态机扩展字段：来源（含 log-server 手工上传补录）、S1-S6 显式阶段与跨改名稳定的归档物理绑定键
    task_source = Column(String(32), nullable=False, default="platform", server_default="'platform'")
    current_stage = Column(String(8), nullable=True)
    archive_bind_key = Column(String(128), nullable=True)
    detail = Column(JSONB, nullable=False, default=dict)
    error_code = Column(String(64), nullable=True)
    error_message = Column(Text, nullable=True)
    created_by = Column(String(255), nullable=False)
    finished_at = Column(DateTime(timezone=True), nullable=True)

    def __repr__(self) -> str:
        return f"<LogCollectTask(task_id={self.task_id}, case_id={self.case_id}, status={self.status})>"


class CaseLogCollectClient(Base, TimestampMixin, TraceableMixin):
    """工单日志收集客户端登记表：记录全部对接客户端并标记唯一生效客户端。"""

    __tablename__ = "case_log_collect_client"

    id = Column(UUID(as_uuid=True), primary_key=True, server_default="gen_random_uuid()")
    case_id = Column(String(20), ForeignKey("case.case_id", ondelete="CASCADE"), nullable=False, index=True)
    client_id = Column(String(255), nullable=False)
    client_epoch = Column(Integer, nullable=False, default=1, server_default="1")
    is_active = Column(Boolean, nullable=False, default=False, server_default="false")
    ssh_host = Column(String(128), nullable=True)
    ssh_port = Column(Integer, nullable=True)
    ssh_user = Column(String(64), nullable=True)
    bridge_version = Column(String(64), nullable=True)
    user_agent = Column(Text, nullable=True)
    client_ip = Column(INET, nullable=True)
    takeover_reason = Column(String(64), nullable=True)
    last_seen_at = Column(DateTime(timezone=True), nullable=False, server_default="now()")

    def __repr__(self) -> str:
        return (
            f"<CaseLogCollectClient(case_id={self.case_id}, client_id={self.client_id}, "
            f"is_active={self.is_active}, epoch={self.client_epoch})>"
        )


class LogCollectCustomScenario(Base):
    """日志收集自定义场景（acli ``-c``）。

    第一性原理：``-c`` 的物理形态是"节点上的一个 JSON 文件"，平台唯一能写节点文件
    的通道是 bridge 的 SSH 会话。因此场景必须先在平台侧结构化保存，下发时再序列化。

    版本化是硬要求：场景被任务引用后，编辑必须生成新 ``revision``（复合主键），
    否则历史工单"当时收的是什么"会被后来的编辑永久抹掉。
    """

    __tablename__ = "log_collect_custom_scenario"

    scenario_id = Column(UUID(as_uuid=True), primary_key=True, server_default="gen_random_uuid()")
    revision = Column(Integer, primary_key=True, nullable=False, default=1)
    code = Column(String(32), nullable=False)
    label = Column(String(64), nullable=False)
    summary = Column(String(200), nullable=True)
    applies_to = Column(String(200), nullable=True)
    # 结构化路径项：[{path, category, note}]；下发时只取 path 拼逗号串。
    # 刻意不在库里存"下发的 JSON 原文"：平台模型与 acli 契约解耦，序列化只发生一处。
    items = Column(JSONB, nullable=False, default=list)
    item_count = Column(Integer, nullable=False, default=0, server_default="0")
    config_sha256 = Column(String(64), nullable=True)
    config_bytes = Column(Integer, nullable=True)
    source = Column(String(16), nullable=False, default="visual", server_default="'visual'")
    enabled = Column(Boolean, nullable=False, default=True, server_default="true")
    sort_order = Column(Integer, nullable=False, default=100, server_default="100")

    def __repr__(self) -> str:
        return f"<LogCollectCustomScenario(code={self.code}, revision={self.revision})>"


class LogCollectDefaultScenario(Base):
    """默认场景清单覆写（按 acli 模块）。

    平台只存"被改过的模块"：没改过的模块用随镜像发布的清单快照，
    恢复默认即删除本行。``module_code`` 同时是节点上被覆写的清单文件名，
    因此必须与 acli ``-m`` 白名单一致（由 service 层校验）。
    """

    __tablename__ = "log_collect_default_scenario"

    module_code = Column(String(32), primary_key=True)
    revision = Column(Integer, nullable=False, default=1)
    items = Column(JSONB, nullable=False, default=list)
    # 唯一调用链：把覆写保存动作与之后的下发/还原事件串成一条可检索链路。
    trace_id = Column(String(64), nullable=True)

    def __repr__(self) -> str:
        return f"<LogCollectDefaultScenario(module={self.module_code}, revision={self.revision})>"


class LogCollectScript(Base):
    """日志收集「收集脚本」库（script_catalog 的覆写 + 平台新增）。

    第一性原理与默认场景一致：随镜像发布的 ``data/script_catalog`` 是平台默认快照，
    本表只存"被改过的脚本"和"平台新增脚本"，恢复默认即删除该 code 的全部行。

    与默认场景的唯一差别是版本必须留原文：默认场景用 ``module_code`` 单主键只留
    最新一版，脚本被任务引用后必须能回答"当时节点上跑的是哪一版脚本内容"，因此用
    ``(script_id, arch, revision)`` 复合主键，每次保存新增一行，历史永久可回放。

    ``arch`` 是同名脚本的架构维度：HCI 同时有 x86_64（含海光 C86）与 aarch64，
    同一个脚本名必须能同时持有两个架构的二进制。为什么架构进版本键而不是进 code：
    节点上 acli 只按 ``script/<code>`` 读文件，把架构拼进文件名会让场景清单里的
    path 写死成某个架构；而单主键下两份二进制会互相覆盖。
    """

    __tablename__ = "log_collect_script"

    script_id = Column(UUID(as_uuid=True), primary_key=True, server_default="gen_random_uuid()")
    revision = Column(Integer, primary_key=True, nullable=False, default=1)
    # any = 与架构无关（文本脚本）；x86_64 / aarch64 = 架构专属二进制变体。
    arch = Column(String(16), primary_key=True, nullable=False, default="any", server_default="any")
    # 落盘文件名，也是 spc 条目 action=script 的 path；创建后不可改。
    code = Column(String(64), nullable=False)
    name = Column(String(64), nullable=False)
    interpreter = Column(String(16), nullable=False, default="bash", server_default="bash")
    # bytea：ELF 含 NUL 与非 UTF-8 字节，text 列存不下。
    content = Column(LargeBinary, nullable=False)
    content_sha256 = Column(String(64), nullable=False)
    content_bytes = Column(Integer, nullable=False, default=0, server_default="0")
    # 正文是二进制：只能导入、不可在线编辑，下发必须走 cat+stdin 通道。
    binary = Column(Boolean, nullable=False, default=False, server_default="false")
    change_note = Column(String(200), nullable=True)
    source = Column(String(16), nullable=False, default="manual", server_default="'manual'")
    enabled = Column(Boolean, nullable=False, default=True, server_default="true")
    sort_order = Column(Integer, nullable=False, default=100, server_default="100")
    trace_id = Column(String(64), nullable=True)
    created_by = Column(String(255), nullable=False, default="system", server_default="'system'")
    created_at = Column(DateTime(timezone=True), nullable=False, server_default="now()")

    def __repr__(self) -> str:
        return f"<LogCollectScript(code={self.code}, arch={self.arch}, revision={self.revision})>"
