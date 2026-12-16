
-- ============================================================
-- 说明：本文件是 HCI 数据库的声明式期望状态（Desired Schema）
-- 由 Atlas 工具管理，开发者修改此文件后运行 atlas migrate diff 生成迁移
-- 注意：不包含 schema_migrations 表（dbmate 工具表，已废弃）
--       也不包含 atlas_schema_revisions 表（Atlas 自动管理）
-- ============================================================

-- ============================================================
-- HCI 智能排障平台数据库 Schema
-- 完整的数据库表结构定义，包含所有表、字段、索引、外键的详细注释。v6.2 设计修正：恢复 diagnostic_item 表（conversation 子实体，与 message/tool_result 同构）；移除 conversation.hypothesis/react_state（JSONB blob 反模式）
-- Version : 6.6
-- Updated : 2026-07-29
-- ============================================================

-- 数据库类型: PostgreSQL 15

-- 设计原则:
--   trace_id: 所有业务表含 trace_id VARCHAR(64)，采用 W3C traceparent 格式
--   timestamps: 核心业务表通过触发器统一维护 created_at/updated_at（均带时区）
--   cascade_delete: 外键链路 user → case → conversation → message 均使用 ON DELETE CASCADE
--   redundancy: message.case_id 等为冗余字段，写入时同步，查询时免跨表
--   jsonb_flexibility: 不确定结构的扩展字段统一用 JSONB
--   vector_search: 通过 pgvector 扩展支持 1536 维向量，用于知识库语义检索和意图识别

-- ============================================================
-- 扩展（由 postgres init SQL 管理，不在此处声明）
-- 依赖：uuid-ossp, pgcrypto, pg_trgm, vector
-- 见 deploy/helm/hci-platform/templates/postgres/init-configmap.yaml
-- 注意：Atlas Community 不支持在 schema 文件中声明 extensions（需要 atlas login）
-- ============================================================

-- ============================================================
-- 自定义 ENUM 类型
-- ============================================================
CREATE TYPE case_status AS ENUM ('created', 'confirmed', 'in_progress', 'resolved', 'closed', 'cancelled');

CREATE TYPE diagnosis_session_status AS ENUM (
    'created',
    'plan_ready',
    'collecting',
    'uploading',
    'assessing',
    'diagnosing',
    'supplement_required',
    'review_pending',
    'published',
    'closed',
    'failed',
    'cancelled',
    'deletion_pending',
    'deleted'
);

CREATE TYPE message_role AS ENUM ('user', 'assistant', 'system', 'command', 'tool_call', 'tool_result');
-- tool_call: AI 发起的工具调用请求（含 tool_calls JSON）
-- tool_result: 工具执行结果（通过 tool_call_id 关联对应的 tool_call 消息）




-- ============================================================
-- 表结构
-- ============================================================

-- ------------------------------------------------------------
-- 表: user  [模块: case-service]
-- 说明: 用户表 — 存储平台用户身份信息，当前版本以'临时用户'为主（前端自动生成 client_id，无需登录）
-- 用途: case-service 在接收新工单请求时，先 UPSERT user 表（以 client_id 为唯一键），再创建 case。临时用户通过 client_id（前端持久化到 localStorage）跨会话关联历史工单
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS "user" (
    user_id uuid NOT NULL DEFAULT gen_random_uuid(),
    client_id varchar(255) NOT NULL UNIQUE,
    username varchar(100),
    email varchar(255),
    user_type varchar(20) NOT NULL DEFAULT 'temporary',
    metadata jsonb DEFAULT '{}'::jsonb,
    created_at timestamptz DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamptz DEFAULT CURRENT_TIMESTAMP,
    last_login_at timestamptz,
    trace_id varchar(64),
    CONSTRAINT user_pkey PRIMARY KEY (user_id)
);

COMMENT ON TABLE "user" IS '用户表 — 存储平台用户身份信息，当前版本以''临时用户''为主（前端自动生成 client_id，无需登录）';
COMMENT ON COLUMN "user".user_id IS '系统内部主键，全局唯一，不暴露给前端';
COMMENT ON COLUMN "user".client_id IS '前端生成并持久化的唯一标识（UUID v4 格式），UNIQUE 约束，UPSERT 的幂等键；前端刷新/重开后只要 localStorage 未清除即可关联历史工单';
COMMENT ON COLUMN "user".username IS '用户显示名，临时用户默认为空，认证用户可填写';
COMMENT ON COLUMN "user".email IS '邮箱，可选；用于未来通知功能';
COMMENT ON COLUMN "user".user_type IS '用户类型枚举：temporary（临时用户，无需登录）/ authenticated（认证用户，预留）';
COMMENT ON COLUMN "user".metadata IS '扩展元数据，存储不在固定字段中的用户属性（如设备信息、语言偏好等）';
COMMENT ON COLUMN "user".created_at IS '首次创建时间，由 TimestampMixin 注入，只读';
COMMENT ON COLUMN "user".updated_at IS '最后更新时间，由触发器 update_user_updated_at 自动维护，禁止手动更新';
COMMENT ON COLUMN "user".last_login_at IS '最后登录/活跃时间，临时用户每次建立 WebSocket 连接时更新';
COMMENT ON COLUMN "user".trace_id IS '创建该用户的请求追踪 ID（W3C traceparent），用于问题溯源';

-- 索引: user
-- P1-1: idx_user_client_id 已移除（client_id 有 UNIQUE 约束，隐含 B-tree 索引，无需重复创建）
-- O-001: idx_user_trace_id 已移除（链路追踪通过 Tempo/日志查找，不走数据库）
-- 用户类型统计（低基数，按需保留用于分析查询）
CREATE INDEX IF NOT EXISTS idx_user_type ON "user" (user_type);


-- ------------------------------------------------------------
-- 表: customer  [模块: case-service]
-- 说明: 客户表 — 存储购买 HCI 产品的客户公司信息，是工单的可选关联实体（与 user 表完全独立：user=端侧登录身份，customer=HCI 产品购买方）
-- 用途: 运营人员手动导入或通过数据管道同步客户档案（对应公司/单位级别，非用户个人）。case.customer_id 选填，关联后可按客户维度统计工单量、SLA、产品版本故障分布。联系人信息等 PII 字段按需通过 metadata 扩展或由外部 CRM 系统管理
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS customer (
    customer_id uuid NOT NULL DEFAULT gen_random_uuid(),
    code varchar(64) UNIQUE,
    name varchar(200) NOT NULL,
    short_name varchar(100),
    product_version varchar(50),
    region varchar(100),
    industry varchar(100),
    metadata jsonb DEFAULT '{}'::jsonb,
    created_at timestamptz DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamptz DEFAULT CURRENT_TIMESTAMP,
    trace_id varchar(64),
    CONSTRAINT customer_pkey PRIMARY KEY (customer_id)
);

COMMENT ON TABLE customer IS '客户表 — 存储购买 HCI 产品的客户公司信息，是工单的可选关联实体（与 user 表完全独立：user=端侧登录身份，customer=HCI 产品购买方）';
COMMENT ON COLUMN customer.customer_id IS '客户主键，全局唯一，系统内部使用';
COMMENT ON COLUMN customer.code IS '客户编码（幂等键），对应外部系统客户 ID，用于数据导入去重；手动新增未指定编码时可为 NULL';
COMMENT ON COLUMN customer.name IS '客户全称（公司名称），工单列表展示时显示';
COMMENT ON COLUMN customer.short_name IS '客户简称，前端空间不足时优先展示';
COMMENT ON COLUMN customer.product_version IS '客户购买的 HCI 产品版本（如 HCI 6.x / HCI 7.x），用于分版本统计故障分布';
COMMENT ON COLUMN customer.region IS '客户所在区域（如华南、华北、华东）';
COMMENT ON COLUMN customer.industry IS '客户所属行业（如金融、医疗、政务、教育）';
COMMENT ON COLUMN customer.metadata IS '扩展元数据，存储合同编号、销售负责人等非固定属性';
COMMENT ON COLUMN customer.created_at IS '创建时间';
COMMENT ON COLUMN customer.updated_at IS '最后更新时间，触发器自动维护';
COMMENT ON COLUMN customer.trace_id IS '创建该客户记录的请求追踪 ID（W3C traceparent）';

-- 索引: customer
-- 客户名称模糊查询
CREATE INDEX IF NOT EXISTS idx_customer_name ON customer (name);
-- 编码精确查询（数据导入幂等）—— 由表级 UNIQUE(code) 的唯一索引承担，无需额外普通索引
-- 产品版本维度统计
CREATE INDEX IF NOT EXISTS idx_customer_product_version ON customer (product_version);
-- 区域维度统计
CREATE INDEX IF NOT EXISTS idx_customer_region ON customer (region);

-- 触发器: 自动刷新 updated_at

-- ------------------------------------------------------------
-- 表: case  [模块: case-service]
-- 说明: 工单表 — 排障工单是整个平台的核心业务实体，记录一次完整的客户问题从提交到关闭的全生命周期
-- 用途: 前端提交问题描述 → case-service 创建 case → conversation-service 创建 conversation。用户发送 /close 命令 → case-service 更新 status = closed
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS "case" (
    case_id varchar(20) NOT NULL,
    user_id uuid NOT NULL,
    client_id varchar(255) NOT NULL,
    customer_id uuid,
    title varchar(500) NOT NULL,
    description text,
    status case_status NOT NULL DEFAULT 'created',
    priority varchar(20) DEFAULT 'medium',
    category varchar(100),
    assistant_type varchar(50) NOT NULL DEFAULT 'openclaw',
    metadata jsonb DEFAULT '{}'::jsonb,
    created_at timestamptz DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamptz DEFAULT CURRENT_TIMESTAMP,
    confirmed_at timestamptz,
    resolved_at timestamptz,
    closed_at timestamptz,
    close_reason varchar(20),
    CONSTRAINT case_close_reason_check CHECK ((close_reason)::text = ANY ((ARRAY['user_command'::character varying, 'timeout'::character varying, 'abandon'::character varying, 'admin_close'::character varying])::text[])),
    trace_id varchar(64),
    CONSTRAINT fk_case_user_id FOREIGN KEY (user_id) REFERENCES "user" (user_id) ON DELETE CASCADE,
    CONSTRAINT fk_case_customer_id FOREIGN KEY (customer_id) REFERENCES customer (customer_id) ON DELETE SET NULL,
    CONSTRAINT case_pkey PRIMARY KEY (case_id),
    -- 工单号格式与自动生成规则一致：Q + 8 位日期 + 5 位序号。
    -- 允许用户指定该号（API 层限 5 位）；库层放宽到 6 位，避免同日序号溢出 99999 时
    -- 自动生成与 CHECK 互相打架。
    CONSTRAINT ck_case_id_format CHECK (case_id ~ '^Q[0-9]{8}[0-9]{5,6}$')
);

COMMENT ON TABLE "case" IS '工单表 — 排障工单是整个平台的核心业务实体，记录一次完整的客户问题从提交到关闭的全生命周期';
COMMENT ON COLUMN "case".case_id IS '业务可读工单号，格式 Q{YYYYMMDD}{NNNNN}，由数据库函数 generate_case_id() 在服务层调用生成，当天序号从 00001 开始自增；不使用 UUID 是为了人工沟通友好';
COMMENT ON COLUMN "case".user_id IS '关联 user.user_id，ON DELETE CASCADE，删除用户时级联删除所有工单';
COMMENT ON COLUMN "case".client_id IS '冗余字段，复制自 user.client_id，用于无 JOIN 快速查询''某客户端的所有工单''';
COMMENT ON COLUMN "case".customer_id IS '关联客户，选填（工单创建时可不指定）；ON DELETE SET NULL，删除客户档案不影响历史工单数据';
COMMENT ON COLUMN "case".title IS '工单标题，由前端提交时截取问题描述前 500 字符，或由 AI 自动生成摘要';
COMMENT ON COLUMN "case".description IS '问题完整描述，前端第一条消息内容，可为 NULL（后续消息补充）';
COMMENT ON COLUMN "case".status IS '工单生命周期状态枚举：created（创建瞬间，毫秒级驻留）/ confirmed（已确认，AI 对话进行中，主要工作状态）/ in_progress（升级为人工处理，预留）/ resolved（问题已解决待用户确认，预留）/ closed（终态）/ cancelled（预留）';
COMMENT ON COLUMN "case".priority IS '优先级：low / medium / high / urgent；当前由人工设置，未来可由 AI 自动评级';
COMMENT ON COLUMN "case".category IS '故障分类（如 vm/storage/network/cluster/backup），由前端选择或 AI 自动分类后回填';
COMMENT ON COLUMN "case".assistant_type IS 'AI 助手类型标识，当前值为 openclaw；预留多助手切换能力（如 LearningClaw/ProductionClaw 分流）';
COMMENT ON COLUMN "case".metadata IS '扩展元数据，如附件 URL、打标结果、人工备注等';
COMMENT ON COLUMN "case".created_at IS '工单创建时间';
COMMENT ON COLUMN "case".updated_at IS '最后更新时间，触发器自动维护';
COMMENT ON COLUMN "case".confirmed_at IS '状态变为 confirmed 的时间戳；当前版本创建后自动确认（毫秒级），是计算''响应时效''的起点';
COMMENT ON COLUMN "case".resolved_at IS '状态变为 resolved 的时间戳（预留字段，当前版本未使用）';
COMMENT ON COLUMN "case".closed_at IS '状态变为 closed 的时间戳，closed_at - confirmed_at 为工单处理时长';
COMMENT ON COLUMN "case".close_reason IS '关闭原因：user_command=用户主动关闭 / timeout=超时 / abandon=用户放弃 / admin_close=管理员关闭；被动信号轨道核心数据，权重 20% 的综合质量评分来源';
COMMENT ON COLUMN "case".trace_id IS '创建工单的请求 trace ID';

-- 索引: case
-- 用户工单查询
CREATE INDEX IF NOT EXISTS idx_case_user_id ON "case" (user_id);
-- O-R01: idx_case_client_id 已移除（被复合索引 idx_case_client_status(client_id,status) 完全覆盖）
-- 状态过滤
CREATE INDEX IF NOT EXISTS idx_case_status ON "case" (status);
-- 时间排序
CREATE INDEX IF NOT EXISTS idx_case_created_at ON "case" (created_at DESC);
-- 链路追踪
CREATE INDEX IF NOT EXISTS idx_case_trace_id ON "case" (trace_id);
-- 分类统计
CREATE INDEX IF NOT EXISTS idx_case_category ON "case" (category);
-- 复合索引：查询某客户端的活跃工单
CREATE INDEX IF NOT EXISTS idx_case_client_status ON "case" (client_id, status);
-- 助手类型统计
CREATE INDEX IF NOT EXISTS idx_case_assistant_type ON "case" (assistant_type);
-- 客户维度工单查询
CREATE INDEX IF NOT EXISTS idx_case_customer_id ON "case" (customer_id) WHERE customer_id IS NOT NULL;

-- ------------------------------------------------------------
-- 表: diagnosis_session  [模块: diagnosis-service]
-- 说明: 离线诊断会话根实体 — 关联工单、租户、故障上下文和诊断生命周期
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS diagnosis_session (
    session_id uuid NOT NULL DEFAULT gen_random_uuid(),
    case_id varchar(20) NOT NULL,
    tenant_id varchar(128) NOT NULL,
    created_by varchar(128) NOT NULL,
    assigned_to varchar(128),
    product_line varchar(32) NOT NULL DEFAULT 'HCI',
    selected_scenario varchar(100) NOT NULL,
    selected_category varchar(100),
    resolved_category varchar(100),
    incident_start_time timestamptz NOT NULL,
    incident_end_time timestamptz NOT NULL,
    incident_timezone varchar(64) NOT NULL,
    affected_objects jsonb NOT NULL DEFAULT '[]'::jsonb,
    impact_scope varchar(64) NOT NULL,
    incident_status varchar(32) NOT NULL,
    recent_change_description text,
    experimental boolean NOT NULL DEFAULT false,
    status diagnosis_session_status NOT NULL DEFAULT 'created',
    resume_status diagnosis_session_status,
    supplement_count integer NOT NULL DEFAULT 0,
    legal_hold boolean NOT NULL DEFAULT false,
    version integer NOT NULL DEFAULT 1,
    idempotency_key varchar(128) NOT NULL,
    request_hash varchar(64) NOT NULL,
    failure_code varchar(64),
    failure_message text,
    trace_id varchar(64) NOT NULL,
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT diagnosis_session_pkey PRIMARY KEY (session_id),
    CONSTRAINT fk_diagnosis_session_case_id
        FOREIGN KEY (case_id) REFERENCES "case" (case_id) ON DELETE RESTRICT,
    CONSTRAINT uq_diagnosis_session_tenant_idempotency
        UNIQUE (tenant_id, idempotency_key),
    CONSTRAINT ck_diagnosis_session_version CHECK (version >= 1),
    CONSTRAINT ck_diagnosis_session_supplement_count CHECK (supplement_count BETWEEN 0 AND 1),
    CONSTRAINT ck_diagnosis_session_incident_window CHECK (incident_end_time >= incident_start_time)
);

COMMENT ON TABLE diagnosis_session IS '离线诊断会话根实体，保存租户、工单、故障上下文、状态机和幂等信息';
COMMENT ON COLUMN diagnosis_session.session_id IS '诊断会话 UUID';
COMMENT ON COLUMN diagnosis_session.case_id IS '关联工单号，删除工单前必须先处理诊断会话';
COMMENT ON COLUMN diagnosis_session.tenant_id IS '由已验证内部调用方或正式身份提供方给出的租户标识，不接受浏览器直接伪造';
COMMENT ON COLUMN diagnosis_session.created_by IS '由已验证内部调用方或正式身份提供方给出的操作者标识';
COMMENT ON COLUMN diagnosis_session.assigned_to IS '当前负责离线诊断审核和处置的工程师标识';
COMMENT ON COLUMN diagnosis_session.selected_scenario IS '用户选择的产品化故障场景';
COMMENT ON COLUMN diagnosis_session.selected_category IS '初始 KBD 分类，可由场景映射生成';
COMMENT ON COLUMN diagnosis_session.resolved_category IS '诊断完成后归属的 KBD 分类，仅由诊断过程写入';
COMMENT ON COLUMN diagnosis_session.affected_objects IS '受影响对象快照，仅保存标识和必要展示字段';
COMMENT ON COLUMN diagnosis_session.status IS '诊断会话当前状态';
COMMENT ON COLUMN diagnosis_session.resume_status IS '进入 failed 前的状态，重试时只能恢复到该状态';
COMMENT ON COLUMN diagnosis_session.supplement_count IS '自动补充采集次数，P0 最大为 1';
COMMENT ON COLUMN diagnosis_session.legal_hold IS '会话级 Legal Hold（法务保全）；新上传 Bundle 自动继承';
COMMENT ON COLUMN diagnosis_session.version IS '乐观锁版本号，每次状态或业务变更递增';
COMMENT ON COLUMN diagnosis_session.idempotency_key IS '租户范围内的创建请求幂等键';
COMMENT ON COLUMN diagnosis_session.request_hash IS '创建请求规范化后的 SHA-256，用于检测幂等键复用冲突';
COMMENT ON COLUMN diagnosis_session.trace_id IS '创建会话的 W3C Trace ID';

CREATE INDEX IF NOT EXISTS idx_diagnosis_session_tenant_case
    ON diagnosis_session (tenant_id, case_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_diagnosis_session_tenant_status
    ON diagnosis_session (tenant_id, status, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_diagnosis_session_trace_id
    ON diagnosis_session (trace_id);

-- ------------------------------------------------------------
-- 表: collection_profile_definition  [模块: diagnosis-service]
-- 说明: Collection Profile 当前事实源，审批后发布不可变动态资源修订版本
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS collection_profile_definition (
    profile_id varchar(128) NOT NULL,
    profile_json jsonb NOT NULL DEFAULT '{}'::jsonb,
    managed_by varchar(32) NOT NULL DEFAULT 'manual',
    generation_metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
    semantic_version varchar(64) NOT NULL,
    review_status varchar(16) NOT NULL DEFAULT 'draft',
    is_enabled boolean NOT NULL DEFAULT false,
    approved_by varchar(128),
    approved_at timestamptz,
    rejection_reason text,
    lock_version integer NOT NULL DEFAULT 1,
    trace_id varchar(64) NOT NULL,
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT collection_profile_definition_pkey PRIMARY KEY (profile_id),
    CONSTRAINT ck_collection_profile_definition_managed_by
        CHECK ((managed_by)::text = ANY ((ARRAY['manual'::varchar, 'kbd_sync'::varchar])::text[])),
    CONSTRAINT ck_collection_profile_definition_lock_version CHECK (lock_version >= 1),
    CONSTRAINT ck_collection_profile_definition_review_status
        CHECK (
            (review_status)::text = ANY (
                (ARRAY['draft'::varchar, 'approved'::varchar, 'rejected'::varchar])::text[]
            )
        )
);

COMMENT ON TABLE collection_profile_definition IS
    'Collection Profile（采集画像）事实源，维护草稿、审批、禁用和乐观锁状态';
COMMENT ON COLUMN collection_profile_definition.profile_json IS
    '当前可编辑画像定义；批准时发布到 dynamic_resource_revision 不可变修订版本';
COMMENT ON COLUMN collection_profile_definition.managed_by IS 'manual=人工治理；kbd_sync=只能由 KBD 同步批次治理';
COMMENT ON COLUMN collection_profile_definition.generation_metadata IS '同步生成时冻结的 Tool/KBD 来源修订信息';
COMMENT ON COLUMN collection_profile_definition.review_status IS '审批状态：draft/approved/rejected';
COMMENT ON COLUMN collection_profile_definition.lock_version IS 'If-Match 乐观锁版本';
COMMENT ON COLUMN collection_profile_definition.trace_id IS '最近一次定义或审批变更的 W3C Trace ID';

CREATE INDEX IF NOT EXISTS idx_collection_profile_definition_review
    ON collection_profile_definition (review_status, is_enabled, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_collection_profile_definition_trace_id
    ON collection_profile_definition (trace_id);

-- ------------------------------------------------------------
-- 表: collection_plan  [模块: diagnosis-service]
-- 说明: 采集画像按诊断会话上下文展开后的不可变采集计划
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS collection_plan (
    plan_id uuid NOT NULL DEFAULT gen_random_uuid(),
    session_id uuid NOT NULL,
    tenant_id varchar(128) NOT NULL,
    created_by varchar(128) NOT NULL,
    plan_sequence integer NOT NULL DEFAULT 0,
    plan_revision integer NOT NULL DEFAULT 1,
    profile_name varchar(128) NOT NULL,
    profile_revision integer NOT NULL,
    profile_version varchar(64) NOT NULL,
    profile_checksum varchar(128) NOT NULL,
    product_version varchar(64) NOT NULL,
    kbd_ruleset_snapshot jsonb NOT NULL DEFAULT '[]'::jsonb,
    kbd_ruleset_checksum varchar(64) NOT NULL DEFAULT '',
    context_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
    required_permissions jsonb NOT NULL DEFAULT '[]'::jsonb,
    sensitive_data_types jsonb NOT NULL DEFAULT '[]'::jsonb,
    unresolved_variables jsonb NOT NULL DEFAULT '[]'::jsonb,
    estimated_size_mb numeric(12,2) NOT NULL DEFAULT 0,
    estimated_duration_seconds integer NOT NULL DEFAULT 0,
    status varchar(16) NOT NULL DEFAULT 'ready',
    idempotency_key varchar(128) NOT NULL,
    request_hash varchar(64) NOT NULL,
    trace_id varchar(64) NOT NULL,
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT collection_plan_pkey PRIMARY KEY (plan_id),
    CONSTRAINT fk_collection_plan_session_id
        FOREIGN KEY (session_id) REFERENCES diagnosis_session (session_id) ON DELETE CASCADE,
    CONSTRAINT uq_collection_plan_tenant_idempotency UNIQUE (tenant_id, idempotency_key),
    CONSTRAINT uq_collection_plan_session_sequence_revision UNIQUE (session_id, plan_sequence, plan_revision),
    CONSTRAINT ck_collection_plan_sequence CHECK (plan_sequence BETWEEN 0 AND 1),
    CONSTRAINT ck_collection_plan_revision CHECK (plan_revision >= 1),
    CONSTRAINT ck_collection_plan_estimated_size CHECK (estimated_size_mb >= 0),
    CONSTRAINT ck_collection_plan_estimated_duration CHECK (estimated_duration_seconds >= 0),
    CONSTRAINT ck_collection_plan_status
        CHECK ((status)::text = ANY ((ARRAY['ready'::varchar, 'superseded'::varchar])::text[]))
);

COMMENT ON TABLE collection_plan IS '由 Collection Profile（采集画像）和诊断上下文确定性展开的不可变采集计划';
COMMENT ON COLUMN collection_plan.plan_sequence IS '采集轮次：0=初始采集，1=P0 唯一一次补充采集';
COMMENT ON COLUMN collection_plan.plan_revision IS '同一采集轮次的计划修订号；重生成时递增，旧计划进入 superseded';
COMMENT ON COLUMN collection_plan.profile_revision IS '生成计划时使用的 collection_profile 动态资源修订版本';
COMMENT ON COLUMN collection_plan.profile_checksum IS '生成计划时使用的画像内容校验和';
COMMENT ON COLUMN collection_plan.context_snapshot IS '条件采集判断所用上下文快照';
COMMENT ON COLUMN collection_plan.kbd_ruleset_snapshot IS '生成计划时冻结的 KBD 修订版本、哈希和证据要求摘要';
COMMENT ON COLUMN collection_plan.kbd_ruleset_checksum IS 'KBD 规则集快照稳定 SHA-256，用于识别计划是否过时';
COMMENT ON COLUMN collection_plan.required_permissions IS '执行全部采集项所需权限并集';
COMMENT ON COLUMN collection_plan.sensitive_data_types IS '可能采集的敏感数据类型并集';
COMMENT ON COLUMN collection_plan.unresolved_variables IS '生成计划时尚未解析的变量';
COMMENT ON COLUMN collection_plan.trace_id IS '计划生成请求的 W3C Trace ID';

CREATE INDEX IF NOT EXISTS idx_collection_plan_tenant_session
    ON collection_plan (tenant_id, session_id, plan_sequence, plan_revision DESC);
CREATE UNIQUE INDEX IF NOT EXISTS uq_collection_plan_ready_sequence
    ON collection_plan (session_id, plan_sequence) WHERE status = 'ready';
CREATE INDEX IF NOT EXISTS idx_collection_plan_trace_id
    ON collection_plan (trace_id);

-- ------------------------------------------------------------
-- 表: collection_plan_item  [模块: diagnosis-service]
-- 说明: 采集计划中已展开目标和绝对时间窗的执行项
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS collection_plan_item (
    item_id uuid NOT NULL DEFAULT gen_random_uuid(),
    plan_id uuid NOT NULL,
    sequence integer NOT NULL,
    collector_id varchar(128) NOT NULL,
    collector_revision integer,
    collector_version varchar(64),
    collector_checksum varchar(128),
    display_name varchar(255) NOT NULL,
    required_level varchar(32) NOT NULL,
    activation_state varchar(16) NOT NULL DEFAULT 'active',
    target jsonb NOT NULL DEFAULT '{}'::jsonb,
    time_window jsonb NOT NULL DEFAULT '{}'::jsonb,
    collector_parameters jsonb NOT NULL DEFAULT '{}'::jsonb,
    condition_snapshot jsonb,
    reason text NOT NULL,
    expected_size_mb numeric(12,2) NOT NULL DEFAULT 0,
    timeout_seconds integer NOT NULL,
    required_permissions jsonb NOT NULL DEFAULT '[]'::jsonb,
    sensitive_data_types jsonb NOT NULL DEFAULT '[]'::jsonb,
    trace_id varchar(64) NOT NULL,
    CONSTRAINT collection_plan_item_pkey PRIMARY KEY (item_id),
    CONSTRAINT fk_collection_plan_item_plan_id
        FOREIGN KEY (plan_id) REFERENCES collection_plan (plan_id) ON DELETE CASCADE,
    CONSTRAINT uq_collection_plan_item_sequence UNIQUE (plan_id, sequence),
    CONSTRAINT ck_collection_plan_item_sequence CHECK (sequence >= 1),
    CONSTRAINT ck_collection_plan_item_expected_size CHECK (expected_size_mb >= 0),
    CONSTRAINT ck_collection_plan_item_timeout CHECK (timeout_seconds BETWEEN 1 AND 86400),
    CONSTRAINT ck_collection_plan_item_required_level
        CHECK (
            (required_level)::text = ANY (
                (ARRAY[
                    'mandatory'::varchar,
                    'recommended'::varchar,
                    'conditional'::varchar,
                    'deep_dive'::varchar
                ])::text[]
            )
        ),
    CONSTRAINT ck_collection_plan_item_activation_state
        CHECK ((activation_state)::text = ANY ((ARRAY['active'::varchar, 'deferred'::varchar])::text[]))
);

COMMENT ON TABLE collection_plan_item IS 'Collection Plan（采集计划）执行项，保存 Collector、目标、时间窗和安全声明';
COMMENT ON COLUMN collection_plan_item.collector_id IS 'Collector（采集器）稳定标识';
COMMENT ON COLUMN collection_plan_item.collector_revision IS '计划生成时冻结的 Collector 不可变修订版本';
COMMENT ON COLUMN collection_plan_item.collector_checksum IS '计划生成时冻结的 Collector 内容校验和';
COMMENT ON COLUMN collection_plan_item.required_level IS '必要性：mandatory/recommended/conditional/deep_dive';
COMMENT ON COLUMN collection_plan_item.activation_state IS '执行状态：active=进入当前采集器，deferred=保留为一次补采候选';
COMMENT ON COLUMN collection_plan_item.target IS '已展开采集目标；缺失节点时保存 source_node 变量占位符';
COMMENT ON COLUMN collection_plan_item.time_window IS '基于故障窗口计算出的绝对采集时间范围';
COMMENT ON COLUMN collection_plan_item.collector_parameters IS '由已发布采集画像固化的 Collector 参数快照；制品生成时优先于临时请求参数，防止采集语义漂移';
COMMENT ON COLUMN collection_plan_item.condition_snapshot IS 'conditional 采集项的受控条件快照';
COMMENT ON COLUMN collection_plan_item.trace_id IS '计划生成请求的 W3C Trace ID';

-- (plan_id, sequence) 查询由 uq_collection_plan_item_sequence 唯一索引承担，不再重复建普通索引
CREATE INDEX IF NOT EXISTS idx_collection_plan_item_trace_id
    ON collection_plan_item (trace_id);

-- ------------------------------------------------------------
-- 表: collector_definition  [模块: diagnosis-service]
-- 说明: 安全 Collector 当前事实源，审批后发布到动态资源不可变 revision
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS collector_definition (
    collector_id varchar(128) NOT NULL,
    display_name varchar(255) NOT NULL,
    description text NOT NULL,
    platform varchar(32) NOT NULL,
    executor varchar(32) NOT NULL,
    command_template text NOT NULL,
    parameter_schema jsonb NOT NULL DEFAULT '{}'::jsonb,
    risk_level varchar(32) NOT NULL DEFAULT 'read_only',
    timeout_seconds integer NOT NULL,
    max_output_mb numeric(10,2) NOT NULL,
    supported_product_versions jsonb NOT NULL DEFAULT '[]'::jsonb,
    output_contract jsonb NOT NULL DEFAULT '{}'::jsonb,
    managed_by varchar(32) NOT NULL DEFAULT 'manual',
    generation_metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
    semantic_version varchar(64) NOT NULL,
    review_status varchar(16) NOT NULL DEFAULT 'draft',
    is_enabled boolean NOT NULL DEFAULT false,
    approved_by varchar(128),
    approved_at timestamptz,
    rejection_reason text,
    lock_version integer NOT NULL DEFAULT 1,
    trace_id varchar(64) NOT NULL,
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT collector_definition_pkey PRIMARY KEY (collector_id),
    CONSTRAINT ck_collector_definition_managed_by
        CHECK ((managed_by)::text = ANY ((ARRAY['manual'::varchar, 'kbd_sync'::varchar])::text[])),
    CONSTRAINT ck_collector_definition_lock_version CHECK (lock_version >= 1),
    CONSTRAINT ck_collector_definition_timeout CHECK (timeout_seconds BETWEEN 1 AND 3600),
    -- vm_console_capture 专用执行器允许最高 16MB 控制台截图；其余执行器保持 ≤4MB。
    CONSTRAINT ck_collector_definition_output_size CHECK (
        (executor = 'vm_console_capture' AND max_output_mb > 0 AND max_output_mb <= 16)
        OR (executor <> 'vm_console_capture' AND max_output_mb > 0 AND max_output_mb <= 4)
    ),
    CONSTRAINT ck_collector_definition_platform
        CHECK ((platform)::text = ANY ((ARRAY['linux'::varchar, 'hci_api'::varchar, 'manual'::varchar])::text[])),
    CONSTRAINT ck_collector_definition_executor
        CHECK ((executor)::text = ANY ((ARRAY['shell'::varchar, 'http'::varchar, 'manual'::varchar, 'vm_console_capture'::varchar])::text[])),
    -- controlled_interaction（受控 Guest 交互：近黑唤醒 sendkey down）仅限 vm_console_capture。
    CONSTRAINT ck_collector_definition_risk CHECK (
        risk_level = 'read_only'
        OR (risk_level = 'controlled_interaction' AND executor = 'vm_console_capture')
    ),
    CONSTRAINT ck_collector_definition_review_status
        CHECK (
            (review_status)::text = ANY (
                (ARRAY['draft'::varchar, 'approved'::varchar, 'rejected'::varchar])::text[]
            )
        )
);

COMMENT ON TABLE collector_definition IS 'Collector Registry（采集器注册表）事实源，维护草稿、审批、禁用和乐观锁状态';
COMMENT ON COLUMN collector_definition.collector_id IS 'Collector（采集器）稳定标识，与 Collection Plan 引用一致';
COMMENT ON COLUMN collector_definition.command_template IS '固定命令模板；参数占位符必须独占命令 token';
COMMENT ON COLUMN collector_definition.parameter_schema IS 'Collector 参数 JSON Schema，必须禁止 additionalProperties';
COMMENT ON COLUMN collector_definition.risk_level IS 'read_only（只读）；controlled_interaction 仅限 vm_console_capture 执行器（近黑唤醒 sendkey down 属受控 Guest 交互，须运行时人工确认）';
COMMENT ON COLUMN collector_definition.output_contract IS '输出 schema_id、media_type 和 output_path';
COMMENT ON COLUMN collector_definition.managed_by IS 'manual=人工治理；kbd_sync=只能由 KBD 同步批次治理';
COMMENT ON COLUMN collector_definition.generation_metadata IS '同步生成时冻结的 Tool/KBD 来源修订信息';
COMMENT ON COLUMN collector_definition.review_status IS '审批状态：draft/approved/rejected';
COMMENT ON COLUMN collector_definition.lock_version IS 'If-Match 乐观锁版本';
COMMENT ON COLUMN collector_definition.trace_id IS '最近一次定义或审批变更的 W3C Trace ID';

CREATE INDEX IF NOT EXISTS idx_collector_definition_review
    ON collector_definition (review_status, is_enabled, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_collector_definition_trace_id
    ON collector_definition (trace_id);

-- ------------------------------------------------------------
-- 表: collector_artifact  [模块: diagnosis-service]
-- 说明: 按采集计划和目标节点实时生成的已签名结构化采集器制品
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS collector_artifact (
    artifact_id uuid NOT NULL DEFAULT gen_random_uuid(),
    session_id uuid NOT NULL,
    collection_plan_id uuid NOT NULL,
    tenant_id varchar(128) NOT NULL,
    created_by varchar(128) NOT NULL,
    target_key varchar(255) NOT NULL DEFAULT 'all',
    artifact_type varchar(32) NOT NULL DEFAULT 'structured_collector',
    schema_version varchar(32) NOT NULL DEFAULT '1.2',
    file_name varchar(255) NOT NULL,
    content_text text NOT NULL,
    artifact_sha256 varchar(64) NOT NULL,
    signature_algorithm varchar(32) NOT NULL,
    signature_base64 text NOT NULL,
    signing_key_id varchar(128) NOT NULL,
    public_key_base64 text NOT NULL,
    public_key_fingerprint varchar(64) NOT NULL,
    signed_at timestamptz NOT NULL,
    expires_at timestamptz NOT NULL,
    manifest_json jsonb NOT NULL DEFAULT '{}'::jsonb,
    status varchar(16) NOT NULL DEFAULT 'ready',
    revoked_at timestamptz,
    revoked_by varchar(128),
    revocation_reason varchar(500),
    revoked_trace_id varchar(64),
    idempotency_key varchar(128) NOT NULL,
    request_hash varchar(64) NOT NULL,
    trace_id varchar(64) NOT NULL,
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT collector_artifact_pkey PRIMARY KEY (artifact_id),
    CONSTRAINT fk_collector_artifact_session_id
        FOREIGN KEY (session_id) REFERENCES diagnosis_session (session_id) ON DELETE CASCADE,
    CONSTRAINT fk_collector_artifact_plan_id
        FOREIGN KEY (collection_plan_id) REFERENCES collection_plan (plan_id) ON DELETE RESTRICT,
    CONSTRAINT uq_collector_artifact_tenant_idempotency UNIQUE (tenant_id, idempotency_key),
    CONSTRAINT uq_collector_artifact_plan_target UNIQUE (collection_plan_id, target_key),
    CONSTRAINT ck_collector_artifact_status
        CHECK ((status)::text = ANY ((ARRAY['ready'::varchar, 'expired'::varchar, 'revoked'::varchar])::text[])),
    CONSTRAINT ck_collector_artifact_expiry CHECK (expires_at > signed_at),
    CONSTRAINT ck_collector_artifact_revocation_reason
        CHECK (revocation_reason IS NULL OR revocation_reason ~ '^[a-z][a-z0-9_]{0,63}$')
);

COMMENT ON TABLE collector_artifact IS 'Collector Artifact（采集器制品）元数据和结构化执行清单，使用 Ed25519 分离式签名';
COMMENT ON COLUMN collector_artifact.target_key IS '多节点场景的目标节点；all 表示单节点或全局制品';
COMMENT ON COLUMN collector_artifact.content_text IS '不可变结构化执行清单 JSON，后续对象存储接入后可迁移为对象引用';
COMMENT ON COLUMN collector_artifact.artifact_sha256 IS '制品原始字节 SHA-256';
COMMENT ON COLUMN collector_artifact.signature_base64 IS 'Ed25519 Detached Signature（分离式签名）Base64';
COMMENT ON COLUMN collector_artifact.public_key_base64 IS 'Ed25519 原始公钥 Base64，须结合可信第二通道核对指纹';
COMMENT ON COLUMN collector_artifact.public_key_fingerprint IS 'Ed25519 原始公钥 SHA-256 指纹';
COMMENT ON COLUMN collector_artifact.manifest_json IS '计划、画像、Collector revision 和签名元数据快照';
COMMENT ON COLUMN collector_artifact.revoked_at IS '平台撤销制品的时间；写入后进入签名吊销清单';
COMMENT ON COLUMN collector_artifact.revoked_by IS '执行撤销的可信操作者标识';
COMMENT ON COLUMN collector_artifact.revocation_reason IS '机器可读撤销原因码，不包含客户敏感数据';
COMMENT ON COLUMN collector_artifact.revoked_trace_id IS '撤销操作的 W3C Trace ID';
COMMENT ON COLUMN collector_artifact.trace_id IS '制品生成请求的 W3C Trace ID';

CREATE INDEX IF NOT EXISTS idx_collector_artifact_tenant_session
    ON collector_artifact (tenant_id, session_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_collector_artifact_expires_at
    ON collector_artifact (expires_at) WHERE status = 'ready';
CREATE INDEX IF NOT EXISTS idx_collector_artifact_tenant_revoked
    ON collector_artifact (tenant_id, revoked_at, artifact_id) WHERE status = 'revoked';
CREATE INDEX IF NOT EXISTS idx_collector_artifact_trace_id
    ON collector_artifact (trace_id);

-- ------------------------------------------------------------
-- 表: collector_artifact_item  [模块: diagnosis-service]
-- 说明: 制品内每个计划项解析到的 Collector 不可变修订版本
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS collector_artifact_item (
    item_id uuid NOT NULL DEFAULT gen_random_uuid(),
    artifact_id uuid NOT NULL,
    plan_item_id uuid NOT NULL,
    sequence integer NOT NULL,
    collector_id varchar(128) NOT NULL,
    collector_revision integer NOT NULL,
    collector_checksum varchar(128) NOT NULL,
    rendered_command text NOT NULL,
    output_contract jsonb NOT NULL DEFAULT '{}'::jsonb,
    timeout_seconds integer NOT NULL,
    max_output_bytes integer NOT NULL,
    trace_id varchar(64) NOT NULL,
    CONSTRAINT collector_artifact_item_pkey PRIMARY KEY (item_id),
    CONSTRAINT fk_collector_artifact_item_artifact_id
        FOREIGN KEY (artifact_id) REFERENCES collector_artifact (artifact_id) ON DELETE CASCADE,
    CONSTRAINT fk_collector_artifact_item_plan_item_id
        FOREIGN KEY (plan_item_id) REFERENCES collection_plan_item (item_id) ON DELETE RESTRICT,
    CONSTRAINT uq_collector_artifact_item_sequence UNIQUE (artifact_id, sequence),
    CONSTRAINT ck_collector_artifact_item_sequence CHECK (sequence >= 1)
);

COMMENT ON TABLE collector_artifact_item IS 'Collector Artifact 中计划项、Collector revision、命令和输出契约的审计快照';
COMMENT ON COLUMN collector_artifact_item.collector_revision IS '生成制品时使用的 Collector 动态资源修订版本';
COMMENT ON COLUMN collector_artifact_item.rendered_command IS '通过参数 Schema 校验并 Shell 转义后的最终只读命令';
COMMENT ON COLUMN collector_artifact_item.trace_id IS '制品生成请求的 W3C Trace ID';

-- (artifact_id, sequence) 查询由 uq_collector_artifact_item_sequence 唯一索引承担，不再重复建普通索引
CREATE INDEX IF NOT EXISTS idx_collector_artifact_item_plan_item
    ON collector_artifact_item (plan_item_id);
CREATE INDEX IF NOT EXISTS idx_collector_artifact_item_trace_id
    ON collector_artifact_item (trace_id);

-- ------------------------------------------------------------
-- 表: diagnosis_upload_session  [模块: diagnosis-service]
-- 说明: 诊断证据包分片直传会话；控制面只签发地址和确认结果，不转发大文件
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS diagnosis_upload_session (
    upload_id uuid NOT NULL DEFAULT gen_random_uuid(),
    session_id uuid NOT NULL,
    tenant_id varchar(128) NOT NULL,
    created_by varchar(128) NOT NULL,
    source_ip inet,
    bundle_type varchar(16) NOT NULL,
    parent_bundle_id uuid,
    collection_plan_id uuid NOT NULL,
    collector_artifact_id uuid NOT NULL,
    file_name varchar(255) NOT NULL,
    media_type varchar(100) NOT NULL,
    total_size_bytes bigint NOT NULL,
    expected_sha256 varchar(64) NOT NULL,
    chunk_size_bytes integer NOT NULL,
    part_count integer NOT NULL,
    uploaded_parts jsonb NOT NULL DEFAULT '{}'::jsonb,
    object_key text NOT NULL,
    upload_token_hash varchar(64) NOT NULL,
    status varchar(16) NOT NULL DEFAULT 'initiated',
    expires_at timestamptz NOT NULL,
    completed_at timestamptz,
    idempotency_key varchar(128) NOT NULL,
    request_hash varchar(64) NOT NULL,
    trace_id varchar(64) NOT NULL,
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT diagnosis_upload_session_pkey PRIMARY KEY (upload_id),
    CONSTRAINT fk_diagnosis_upload_session_session_id
        FOREIGN KEY (session_id) REFERENCES diagnosis_session (session_id) ON DELETE CASCADE,
    CONSTRAINT fk_diagnosis_upload_session_plan_id
        FOREIGN KEY (collection_plan_id) REFERENCES collection_plan (plan_id) ON DELETE RESTRICT,
    CONSTRAINT fk_diagnosis_upload_session_artifact_id
        FOREIGN KEY (collector_artifact_id) REFERENCES collector_artifact (artifact_id) ON DELETE RESTRICT,
    CONSTRAINT uq_diagnosis_upload_tenant_idempotency UNIQUE (tenant_id, idempotency_key),
    CONSTRAINT ck_diagnosis_upload_bundle_type
        CHECK (
            (bundle_type)::text = ANY (
                (ARRAY['initial'::varchar, 'supplement'::varchar, 'verification'::varchar])::text[]
            )
        ),
    CONSTRAINT ck_diagnosis_upload_status
        CHECK (
            (status)::text = ANY (
                (ARRAY[
                    'initiated'::varchar,
                    'uploading'::varchar,
                    'completing'::varchar,
                    'completed'::varchar,
                    'aborted'::varchar,
                    'expired'::varchar,
                    'failed'::varchar
                ])::text[]
            )
        ),
    -- 存量审计行可能来自旧版 2 GiB 契约；新请求由 API/运行时统一限制为 512 MiB。
    CONSTRAINT ck_diagnosis_upload_size CHECK (total_size_bytes > 0 AND total_size_bytes <= 2147483648),
    CONSTRAINT ck_diagnosis_upload_parts CHECK (part_count BETWEEN 1 AND 10000)
);

COMMENT ON TABLE diagnosis_upload_session IS 'Upload Session（上传会话），支持诊断证据包分片直传、续传、幂等完成和过期清理';
COMMENT ON COLUMN diagnosis_upload_session.upload_token_hash IS '直传令牌仅保存 SHA-256，明文只在创建响应返回一次';
COMMENT ON COLUMN diagnosis_upload_session.uploaded_parts IS '已确认分片号到 size/sha256 的映射，不保存分片正文';
COMMENT ON COLUMN diagnosis_upload_session.object_key IS '对象存储隔离区键，不是可公开访问 URL';
COMMENT ON COLUMN diagnosis_upload_session.trace_id IS '创建上传会话的 W3C Trace ID';

CREATE INDEX IF NOT EXISTS idx_diagnosis_upload_session_tenant_session
    ON diagnosis_upload_session (tenant_id, session_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_diagnosis_upload_session_expiry
    ON diagnosis_upload_session (expires_at)
    WHERE ((status)::text = ANY ((ARRAY['initiated'::varchar, 'uploading'::varchar])::text[]));
CREATE INDEX IF NOT EXISTS idx_diagnosis_upload_session_trace_id
    ON diagnosis_upload_session (trace_id);

-- ------------------------------------------------------------
-- 表: diagnostic_evidence_bundle  [模块: diagnosis-service]
-- 说明: 原始诊断证据包及隔离处理结果
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS diagnostic_evidence_bundle (
    bundle_id uuid NOT NULL DEFAULT gen_random_uuid(),
    session_id uuid NOT NULL,
    upload_id uuid NOT NULL,
    tenant_id varchar(128) NOT NULL,
    uploaded_by varchar(128) NOT NULL,
    bundle_type varchar(16) NOT NULL,
    parent_bundle_id uuid,
    collection_plan_id uuid NOT NULL,
    collector_artifact_id uuid NOT NULL,
    object_key text NOT NULL,
    size_bytes bigint NOT NULL,
    sha256 varchar(64) NOT NULL,
    schema_version varchar(32),
    manifest_json jsonb,
    encryption_metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
    processing_status varchar(16) NOT NULL DEFAULT 'uploaded',
    security_results jsonb NOT NULL DEFAULT '{}'::jsonb,
    security_review_status varchar(16) NOT NULL DEFAULT 'open',
    security_reviewed_by varchar(128),
    security_reviewed_at timestamptz,
    security_review_note text,
    failure_code varchar(64),
    failure_message text,
    retention_until timestamptz NOT NULL,
    legal_hold boolean NOT NULL DEFAULT false,
    deleted_at timestamptz,
    version integer NOT NULL DEFAULT 1,
    trace_id varchar(64) NOT NULL,
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT diagnostic_evidence_bundle_pkey PRIMARY KEY (bundle_id),
    CONSTRAINT fk_diagnostic_evidence_bundle_session_id
        FOREIGN KEY (session_id) REFERENCES diagnosis_session (session_id) ON DELETE CASCADE,
    CONSTRAINT fk_diagnostic_evidence_bundle_upload_id
        FOREIGN KEY (upload_id) REFERENCES diagnosis_upload_session (upload_id) ON DELETE RESTRICT,
    CONSTRAINT fk_diagnostic_evidence_bundle_parent_id
        FOREIGN KEY (parent_bundle_id) REFERENCES diagnostic_evidence_bundle (bundle_id) ON DELETE RESTRICT,
    CONSTRAINT uq_diagnostic_evidence_bundle_upload UNIQUE (upload_id),
    CONSTRAINT uq_diagnostic_evidence_bundle_business
        UNIQUE (tenant_id, session_id, bundle_type, sha256),
    CONSTRAINT ck_diagnostic_evidence_bundle_type
        CHECK (
            (bundle_type)::text = ANY (
                (ARRAY['initial'::varchar, 'supplement'::varchar, 'verification'::varchar])::text[]
            )
        ),
    CONSTRAINT ck_diagnostic_evidence_bundle_status
        CHECK (
            (processing_status)::text = ANY (
                (ARRAY[
                    'uploaded'::varchar,
                    'quarantined'::varchar,
                    'scanning'::varchar,
                    'extracting'::varchar,
                    'assessing'::varchar,
                    'ready'::varchar,
                    'rejected'::varchar,
                    'failed'::varchar,
                    'deletion_pending'::varchar,
                    'deleted'::varchar
                ])::text[]
            )
        ),
    CONSTRAINT ck_diagnostic_evidence_bundle_security_review
        CHECK (
            (security_review_status)::text = ANY (
                (ARRAY['open'::varchar, 'acknowledged'::varchar, 'cleared'::varchar])::text[]
            )
        ),
    CONSTRAINT ck_diagnostic_evidence_bundle_version CHECK (version >= 1)
);

COMMENT ON TABLE diagnostic_evidence_bundle IS 'Diagnostic Evidence Bundle（诊断证据包）权威记录，原始正文保存在对象存储';
COMMENT ON COLUMN diagnostic_evidence_bundle.manifest_json IS '通过安全校验后的 manifest.json，不信任上传请求中的副本';
COMMENT ON COLUMN diagnostic_evidence_bundle.security_results IS 'magic、路径、符号链接、恶意文件、数量、大小和哈希校验明细';
COMMENT ON COLUMN diagnostic_evidence_bundle.security_review_status IS '拒绝包安全事件的管理处置状态：待处理、已确认、已清除';
COMMENT ON COLUMN diagnostic_evidence_bundle.encryption_metadata IS 'AES-256-GCM 信封加密算法、KMS key_id 和密钥封装元数据，不保存明文数据密钥';
COMMENT ON COLUMN diagnostic_evidence_bundle.trace_id IS '完成上传请求及异步处理关联的 W3C Trace ID';

CREATE INDEX IF NOT EXISTS idx_diagnostic_evidence_bundle_tenant_session
    ON diagnostic_evidence_bundle (tenant_id, session_id, created_at);
CREATE INDEX IF NOT EXISTS idx_diagnostic_evidence_bundle_processing
    ON diagnostic_evidence_bundle (processing_status, updated_at);
CREATE INDEX IF NOT EXISTS idx_diagnostic_evidence_bundle_retention
    ON diagnostic_evidence_bundle (retention_until) WHERE legal_hold = false AND deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_diagnostic_evidence_bundle_trace_id
    ON diagnostic_evidence_bundle (trace_id);

-- ------------------------------------------------------------
-- 表: diagnosis_processing_job  [模块: diagnosis-worker]
-- 说明: 隔离 Worker 持久化任务，支持崩溃恢复和入口幂等
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS diagnosis_processing_job (
    task_id uuid NOT NULL DEFAULT gen_random_uuid(),
    tenant_id varchar(128) NOT NULL,
    session_id uuid NOT NULL,
    bundle_id uuid NOT NULL,
    job_type varchar(32) NOT NULL DEFAULT 'process_bundle',
    status varchar(16) NOT NULL DEFAULT 'pending',
    attempts integer NOT NULL DEFAULT 0,
    max_attempts integer NOT NULL DEFAULT 3,
    locked_by varchar(128),
    locked_at timestamptz,
    available_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    failure_code varchar(64),
    failure_message text,
    trace_id varchar(64) NOT NULL,
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT diagnosis_processing_job_pkey PRIMARY KEY (task_id),
    CONSTRAINT fk_diagnosis_processing_job_session_id
        FOREIGN KEY (session_id) REFERENCES diagnosis_session (session_id) ON DELETE CASCADE,
    CONSTRAINT fk_diagnosis_processing_job_bundle_id
        FOREIGN KEY (bundle_id) REFERENCES diagnostic_evidence_bundle (bundle_id) ON DELETE CASCADE,
    CONSTRAINT uq_diagnosis_processing_job_bundle_type UNIQUE (bundle_id, job_type),
    CONSTRAINT ck_diagnosis_processing_job_status
        CHECK (
            (status)::text = ANY (
                (ARRAY['pending'::varchar, 'running'::varchar, 'succeeded'::varchar, 'failed'::varchar])::text[]
            )
        ),
    CONSTRAINT ck_diagnosis_processing_job_attempts CHECK (attempts >= 0 AND max_attempts BETWEEN 1 AND 10)
);

COMMENT ON TABLE diagnosis_processing_job IS 'Diagnosis Worker（诊断工作进程）任务表，使用 SKIP LOCKED 领取并恢复超时任务';
COMMENT ON COLUMN diagnosis_processing_job.locked_at IS 'running 超时后由 recover_stuck_tasks 恢复为 pending';
COMMENT ON COLUMN diagnosis_processing_job.trace_id IS '跨控制面和异步任务传播的 W3C Trace ID';

CREATE INDEX IF NOT EXISTS idx_diagnosis_processing_job_dispatch
    ON diagnosis_processing_job (status, available_at, created_at);
CREATE INDEX IF NOT EXISTS idx_diagnosis_processing_job_trace_id
    ON diagnosis_processing_job (trace_id);

-- ------------------------------------------------------------
-- 表: evidence_item  [模块: diagnosis-service]
-- 说明: 只追加、不可变的标准化证据项
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS evidence_item (
    evidence_id uuid NOT NULL DEFAULT gen_random_uuid(),
    tenant_id varchar(128) NOT NULL,
    session_id uuid NOT NULL,
    bundle_id uuid NOT NULL,
    collection_plan_item_id uuid,
    collector_id varchar(128) NOT NULL,
    source_path text NOT NULL,
    source_object jsonb NOT NULL DEFAULT '{}'::jsonb,
    evidence_status varchar(32) NOT NULL,
    media_type varchar(100) NOT NULL,
    sensitivity varchar(32) NOT NULL DEFAULT 'internal',
    collected_start timestamptz,
    collected_end timestamptz,
    source_timezone varchar(64),
    clock_offset_ms integer NOT NULL DEFAULT 0,
    size_bytes bigint NOT NULL,
    sha256 varchar(64) NOT NULL,
    object_ref text NOT NULL,
    structured_data jsonb,
    quality varchar(16) NOT NULL DEFAULT 'medium',
    failure_reason text,
    trace_id varchar(64) NOT NULL,
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT evidence_item_pkey PRIMARY KEY (evidence_id),
    CONSTRAINT fk_evidence_item_session_id
        FOREIGN KEY (session_id) REFERENCES diagnosis_session (session_id) ON DELETE CASCADE,
    CONSTRAINT fk_evidence_item_bundle_id
        FOREIGN KEY (bundle_id) REFERENCES diagnostic_evidence_bundle (bundle_id) ON DELETE CASCADE,
    CONSTRAINT fk_evidence_item_plan_item_id
        FOREIGN KEY (collection_plan_item_id) REFERENCES collection_plan_item (item_id) ON DELETE RESTRICT,
    CONSTRAINT uq_evidence_item_bundle_source UNIQUE (bundle_id, source_path),
    CONSTRAINT ck_evidence_item_status
        CHECK (
            (evidence_status)::text = ANY (
                (ARRAY[
                    'available'::varchar,
                    'missing'::varchar,
                    'collection_failed'::varchar,
                    'out_of_time_range'::varchar,
                    'not_applicable'::varchar,
                    'skipped_by_user'::varchar,
                    'unreadable'::varchar
                ])::text[]
            )
        ),
    CONSTRAINT ck_evidence_item_quality
        CHECK ((quality)::text = ANY ((ARRAY['high'::varchar, 'medium'::varchar, 'low'::varchar])::text[]))
);

COMMENT ON TABLE evidence_item IS 'Evidence Item（不可变证据项）；新包只追加记录，不覆盖历史证据';
COMMENT ON COLUMN evidence_item.object_ref IS '对象存储键与包内路径引用，不是公开下载地址';
COMMENT ON COLUMN evidence_item.structured_data IS '有界结构化结果或文本预览，不保存全量大日志';
COMMENT ON COLUMN evidence_item.trace_id IS '标准化任务的 W3C Trace ID';

CREATE INDEX IF NOT EXISTS idx_evidence_item_tenant_session
    ON evidence_item (tenant_id, session_id, collector_id, created_at);
-- (bundle_id, source_path) 查询由 uq_evidence_item_bundle_source 唯一索引承担，不再重复建普通索引
CREATE INDEX IF NOT EXISTS idx_evidence_item_trace_id
    ON evidence_item (trace_id);

-- ------------------------------------------------------------
-- 表: offline_signal_collector_mapping  [模块: diagnosis-service]
-- 说明: 将 KBD 在线 acquire.tool 映射为离线 Collector
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS offline_signal_collector_mapping (
    mapping_id uuid NOT NULL DEFAULT gen_random_uuid(),
    source_kbd_id bigint,
    source_kbd_revision integer,
    source_signal_id varchar(128),
    execution_contract_checksum varchar(64),
    acquire_tool varchar(64) NOT NULL,
    category_scope varchar(100) NOT NULL DEFAULT '*',
    command_scope varchar(128) NOT NULL DEFAULT '*',
    collector_id varchar(128) NOT NULL,
    query_type varchar(32) NOT NULL DEFAULT 'command_output',
    field_mapping jsonb NOT NULL DEFAULT '{}'::jsonb,
    priority integer NOT NULL DEFAULT 100,
    is_enabled boolean NOT NULL DEFAULT true,
    lock_version integer NOT NULL DEFAULT 1,
    trace_id varchar(64) NOT NULL,
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT offline_signal_collector_mapping_pkey PRIMARY KEY (mapping_id),
    CONSTRAINT fk_offline_signal_collector_mapping_collector_id
        FOREIGN KEY (collector_id) REFERENCES collector_definition (collector_id) ON DELETE RESTRICT,
    CONSTRAINT ck_offline_signal_collector_mapping_query_type
        CHECK (
            (query_type)::text = ANY (
                (ARRAY[
                    'log'::varchar,
                    'json'::varchar,
                    'command_output'::varchar,
                    'metric'::varchar,
                    'evidence_status'::varchar
                ])::text[]
            )
        ),
    CONSTRAINT ck_offline_signal_collector_mapping_priority CHECK (priority BETWEEN 0 AND 10000),
    CONSTRAINT ck_offline_signal_collector_mapping_lock_version CHECK (lock_version >= 1),
    CONSTRAINT ck_offline_signal_collector_mapping_exact_source CHECK (
        (source_kbd_id IS NULL AND source_kbd_revision IS NULL
         AND source_signal_id IS NULL AND execution_contract_checksum IS NULL)
        OR
        (source_kbd_id > 0 AND source_kbd_revision > 0
         AND source_signal_id IS NOT NULL
         AND execution_contract_checksum ~ '^[0-9a-f]{64}$')
    )
);

COMMENT ON TABLE offline_signal_collector_mapping IS
    'Offline Signal Mapping（离线信号映射），将精确 KBD Revision + Signal ID 映射为只读 Collector';
COMMENT ON COLUMN offline_signal_collector_mapping.source_kbd_id IS
    '来源 KBD 资源标识；为空表示只保留审计兼容、不得进入新计划的历史模糊映射';
COMMENT ON COLUMN offline_signal_collector_mapping.source_kbd_revision IS '来源 KBD 动态资源修订';
COMMENT ON COLUMN offline_signal_collector_mapping.source_signal_id IS '来源 KBD 修订内的稳定 Signal ID';
COMMENT ON COLUMN offline_signal_collector_mapping.execution_contract_checksum IS
    'Shared Acquisition Compiler（共享采集编译器）输出执行语义的 SHA-256';
COMMENT ON COLUMN offline_signal_collector_mapping.category_scope IS
    '分类代码或 *；精确分类优先于通配配置';
COMMENT ON COLUMN offline_signal_collector_mapping.command_scope IS
    'acquire.args.command 或 *；精确命令优先于通配配置';
COMMENT ON COLUMN offline_signal_collector_mapping.field_mapping IS
    '在线字段到离线结构化证据字段的声明式映射，不允许脚本表达式';
COMMENT ON COLUMN offline_signal_collector_mapping.trace_id IS '配置变更的 W3C Trace ID';

CREATE INDEX IF NOT EXISTS idx_offline_signal_mapping_lookup
    ON offline_signal_collector_mapping (
        source_kbd_id, source_kbd_revision, source_signal_id, is_enabled, priority, collector_id
    );
CREATE UNIQUE INDEX IF NOT EXISTS uq_offline_signal_mapping_exact_source_collector
    ON offline_signal_collector_mapping (
        source_kbd_id, source_kbd_revision, source_signal_id,
        execution_contract_checksum, collector_id
    )
    WHERE source_kbd_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_offline_signal_mapping_trace_id
    ON offline_signal_collector_mapping (trace_id);

-- ------------------------------------------------------------
-- 表: offline_resource_sync_state  [模块: diagnosis-service]
-- 说明: KBD 到 Collector/Profile 增量同步的唯一游标
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS offline_resource_sync_state (
    state_key varchar(32) NOT NULL DEFAULT 'kbd',
    last_kbd_revision_id bigint NOT NULL DEFAULT 0,
    last_tool_revision_id bigint NOT NULL DEFAULT 0,
    last_batch_id uuid,
    lock_version integer NOT NULL DEFAULT 1,
    updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    trace_id varchar(64) NOT NULL,
    CONSTRAINT offline_resource_sync_state_pkey PRIMARY KEY (state_key),
    CONSTRAINT ck_offline_resource_sync_state_cursor CHECK (
        last_kbd_revision_id >= 0 AND last_tool_revision_id >= 0
    ),
    CONSTRAINT ck_offline_resource_sync_state_lock_version CHECK (lock_version >= 1)
);

COMMENT ON TABLE offline_resource_sync_state IS
    'Offline Resource Sync（离线资源同步）增量游标；发布批次成功后推进，回滚最新批次时恢复';
COMMENT ON COLUMN offline_resource_sync_state.last_kbd_revision_id IS
    '已成功同步的最大 KBD dynamic_resource_revision.id，禁止使用时间戳充当游标';
COMMENT ON COLUMN offline_resource_sync_state.last_tool_revision_id IS
    '已成功同步的最大 Tool dynamic_resource_revision.id；工具模板变更同样触发增量同步';

-- ------------------------------------------------------------
-- 表: offline_resource_sync_batch  [模块: diagnosis-service]
-- 说明: 一次 KBD 增量预检、发布或回滚的可追溯批次
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS offline_resource_sync_batch (
    batch_id uuid NOT NULL DEFAULT gen_random_uuid(),
    base_cursor bigint NOT NULL,
    target_cursor bigint NOT NULL,
    base_tool_cursor bigint NOT NULL DEFAULT 0,
    target_tool_cursor bigint NOT NULL DEFAULT 0,
    sync_mode varchar(16) NOT NULL DEFAULT 'incremental',
    status varchar(24) NOT NULL DEFAULT 'candidate',
    requested_by varchar(128) NOT NULL,
    approved_by varchar(128),
    rollback_by varchar(128),
    approval_reason text,
    rollback_reason text,
    kbd_change_count integer NOT NULL DEFAULT 0,
    tool_change_count integer NOT NULL DEFAULT 0,
    collector_change_count integer NOT NULL DEFAULT 0,
    profile_change_count integer NOT NULL DEFAULT 0,
    mapping_change_count integer NOT NULL DEFAULT 0,
    summary_json jsonb NOT NULL DEFAULT '{}'::jsonb,
    validation_json jsonb NOT NULL DEFAULT '[]'::jsonb,
    error_json jsonb NOT NULL DEFAULT '{}'::jsonb,
    trace_id varchar(64) NOT NULL,
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    published_at timestamptz,
    rolled_back_at timestamptz,
    updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT offline_resource_sync_batch_pkey PRIMARY KEY (batch_id),
    CONSTRAINT ck_offline_resource_sync_batch_cursor CHECK (
        base_cursor >= 0 AND target_cursor >= base_cursor
        AND base_tool_cursor >= 0 AND target_tool_cursor >= base_tool_cursor
    ),
    CONSTRAINT ck_offline_resource_sync_batch_counts CHECK (
        kbd_change_count >= 0 AND tool_change_count >= 0 AND collector_change_count >= 0
        AND profile_change_count >= 0 AND mapping_change_count >= 0
    ),
    CONSTRAINT ck_offline_resource_sync_batch_mode
        CHECK ((sync_mode)::text = ANY ((ARRAY['incremental'::varchar, 'full'::varchar])::text[])),
    CONSTRAINT ck_offline_resource_sync_batch_status
        CHECK (
            (status)::text = ANY (
                (ARRAY[
                    'candidate'::varchar,
                    'published'::varchar,
                    'rejected'::varchar,
                    'failed'::varchar,
                    'rolled_back'::varchar,
                    'rollback_failed'::varchar,
                    'superseded'::varchar
                ])::text[]
            )
        )
);

COMMENT ON TABLE offline_resource_sync_batch IS
    'KBD 驱动 Collector/Profile 同步批次；保存输入游标、差异摘要、校验、发布和回滚结果';
COMMENT ON COLUMN offline_resource_sync_batch.validation_json IS
    '同步候选安全校验与覆盖率校验结果；失败项同样永久保留';
COMMENT ON COLUMN offline_resource_sync_batch.error_json IS
    '预检、发布或回滚失败的结构化错误摘要，不保存密钥或客户证据正文';

CREATE INDEX IF NOT EXISTS idx_offline_resource_sync_batch_created
    ON offline_resource_sync_batch (created_at DESC, batch_id DESC);
CREATE INDEX IF NOT EXISTS idx_offline_resource_sync_batch_status
    ON offline_resource_sync_batch (status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_offline_resource_sync_batch_trace
    ON offline_resource_sync_batch (trace_id);

-- ------------------------------------------------------------
-- 表: offline_resource_sync_change  [模块: diagnosis-service]
-- 说明: 同步批次内每项资源的前后版本和候选差异
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS offline_resource_sync_change (
    change_id uuid NOT NULL DEFAULT gen_random_uuid(),
    batch_id uuid NOT NULL,
    resource_type varchar(32) NOT NULL,
    resource_name varchar(128) NOT NULL,
    change_type varchar(16) NOT NULL,
    status varchar(20) NOT NULL DEFAULT 'candidate',
    source_kbd_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
    source_kbd_revisions jsonb NOT NULL DEFAULT '[]'::jsonb,
    source_tool_revisions jsonb NOT NULL DEFAULT '[]'::jsonb,
    before_revision integer,
    after_revision integer,
    before_governance_json jsonb NOT NULL DEFAULT '{}'::jsonb,
    candidate_governance_json jsonb NOT NULL DEFAULT '{}'::jsonb,
    before_json jsonb,
    candidate_json jsonb,
    after_json jsonb,
    validation_json jsonb NOT NULL DEFAULT '[]'::jsonb,
    trace_id varchar(64) NOT NULL,
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT offline_resource_sync_change_pkey PRIMARY KEY (change_id),
    CONSTRAINT fk_offline_resource_sync_change_batch
        FOREIGN KEY (batch_id) REFERENCES offline_resource_sync_batch (batch_id) ON DELETE CASCADE,
    CONSTRAINT uq_offline_resource_sync_change_resource UNIQUE (batch_id, resource_type, resource_name),
    CONSTRAINT ck_offline_resource_sync_change_type
        CHECK (
            (resource_type)::text = ANY (
                (ARRAY['collector'::varchar, 'collection_profile'::varchar, 'signal_mapping'::varchar])::text[]
            )
        ),
    CONSTRAINT ck_offline_resource_sync_change_action
        CHECK (
            (change_type)::text = ANY (
                (ARRAY['create'::varchar, 'update'::varchar, 'disable'::varchar, 'noop'::varchar])::text[]
            )
        ),
    CONSTRAINT ck_offline_resource_sync_change_status
        CHECK (
            (status)::text = ANY (
                (ARRAY[
                    'candidate'::varchar,
                    'published'::varchar,
                    'failed'::varchar,
                    'rolled_back'::varchar,
                    'skipped'::varchar
                ])::text[]
            )
        )
);

COMMENT ON TABLE offline_resource_sync_change IS
    '同步批次资源差异；before/candidate/after 快照用于审核、问题定位和确定性回滚';
COMMENT ON COLUMN offline_resource_sync_change.before_governance_json IS
    '变更前的 managed_by/generation_metadata 治理快照，确保回滚不只恢复 active revision';

-- (batch_id, resource_type, resource_name) 查询由 uq_offline_resource_sync_change_resource 唯一索引承担，不再重复建普通索引

-- ------------------------------------------------------------
-- 表: offline_resource_sync_event  [模块: diagnosis-service]
-- 说明: 每次同步相关动作与结果的追加式审计日志
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS offline_resource_sync_event (
    event_id uuid NOT NULL DEFAULT gen_random_uuid(),
    batch_id uuid NOT NULL,
    event_sequence integer NOT NULL,
    action varchar(32) NOT NULL,
    result varchar(16) NOT NULL,
    actor_id varchar(128) NOT NULL,
    details_json jsonb NOT NULL DEFAULT '{}'::jsonb,
    trace_id varchar(64) NOT NULL,
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT offline_resource_sync_event_pkey PRIMARY KEY (event_id),
    CONSTRAINT fk_offline_resource_sync_event_batch
        FOREIGN KEY (batch_id) REFERENCES offline_resource_sync_batch (batch_id) ON DELETE RESTRICT,
    CONSTRAINT uq_offline_resource_sync_event_sequence UNIQUE (batch_id, event_sequence),
    CONSTRAINT ck_offline_resource_sync_event_sequence CHECK (event_sequence >= 1),
    CONSTRAINT ck_offline_resource_sync_event_action
        CHECK (
            (action)::text = ANY (
                (ARRAY['preview'::varchar, 'publish'::varchar, 'reject'::varchar, 'rollback'::varchar])::text[]
            )
        ),
    CONSTRAINT ck_offline_resource_sync_event_result
        CHECK (
            (result)::text = ANY (
                (ARRAY['started'::varchar, 'succeeded'::varchar, 'failed'::varchar])::text[]
            )
        )
);

COMMENT ON TABLE offline_resource_sync_event IS
    '追加式同步审计事件；每次预检、发布、拒绝和回滚的开始及结果均留痕，禁止更新或删除';

-- (batch_id, event_sequence) 查询由 uq_offline_resource_sync_event_sequence 唯一索引承担，不再重复建普通索引
CREATE INDEX IF NOT EXISTS idx_offline_resource_sync_event_trace
    ON offline_resource_sync_event (trace_id);

-- ------------------------------------------------------------
-- 表: evidence_assessment  [模块: diagnosis-service]
-- 说明: 版本化完整性和充分性评估
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS evidence_assessment (
    assessment_id uuid NOT NULL DEFAULT gen_random_uuid(),
    tenant_id varchar(128) NOT NULL,
    session_id uuid NOT NULL,
    bundle_ids jsonb NOT NULL,
    profile_snapshot jsonb NOT NULL,
    input_hash varchar(64) NOT NULL,
    algorithm_version varchar(32) NOT NULL,
    completeness_score integer NOT NULL,
    mandatory_total integer NOT NULL,
    mandatory_available integer NOT NULL,
    missing_evidence jsonb NOT NULL DEFAULT '[]'::jsonb,
    diagnosable_scope jsonb NOT NULL DEFAULT '[]'::jsonb,
    non_diagnosable_scope jsonb NOT NULL DEFAULT '[]'::jsonb,
    ready_for_diagnosis boolean NOT NULL,
    calculation_details jsonb NOT NULL DEFAULT '{}'::jsonb,
    trace_id varchar(64) NOT NULL,
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT evidence_assessment_pkey PRIMARY KEY (assessment_id),
    CONSTRAINT fk_evidence_assessment_session_id
        FOREIGN KEY (session_id) REFERENCES diagnosis_session (session_id) ON DELETE CASCADE,
    CONSTRAINT uq_evidence_assessment_session_input UNIQUE (session_id, input_hash),
    CONSTRAINT ck_evidence_assessment_score CHECK (completeness_score BETWEEN 0 AND 100),
    CONSTRAINT ck_evidence_assessment_mandatory CHECK (
        mandatory_total >= 0 AND mandatory_available BETWEEN 0 AND mandatory_total
    )
);

COMMENT ON TABLE evidence_assessment IS 'Evidence Assessment（证据评估），保存 Bundle 集合、画像、算法版本和逐项计算明细';
CREATE INDEX IF NOT EXISTS idx_evidence_assessment_tenant_session
    ON evidence_assessment (tenant_id, session_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_evidence_assessment_trace_id
    ON evidence_assessment (trace_id);

-- ------------------------------------------------------------
-- 表: diagnosis_run / signal_evaluation / diagnosis_candidate
-- 说明: 每次初始包或补采包合并后产生不可变诊断运行和判定明细
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS diagnosis_run (
    run_id uuid NOT NULL DEFAULT gen_random_uuid(),
    tenant_id varchar(128) NOT NULL,
    session_id uuid NOT NULL,
    assessment_id uuid NOT NULL,
    run_sequence integer NOT NULL,
    status varchar(16) NOT NULL DEFAULT 'running',
    selected_category varchar(100),
    resolved_category varchar(100),
    run_manifest jsonb NOT NULL,
    run_manifest_sha256 varchar(64) NOT NULL,
    conclusion_policy_version varchar(32) NOT NULL,
    matcher_version varchar(32) NOT NULL,
    agent_version varchar(32) NOT NULL,
    model_version varchar(64),
    trace_id varchar(64) NOT NULL,
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    completed_at timestamptz,
    CONSTRAINT diagnosis_run_pkey PRIMARY KEY (run_id),
    CONSTRAINT fk_diagnosis_run_session_id
        FOREIGN KEY (session_id) REFERENCES diagnosis_session (session_id) ON DELETE CASCADE,
    CONSTRAINT fk_diagnosis_run_assessment_id
        FOREIGN KEY (assessment_id) REFERENCES evidence_assessment (assessment_id) ON DELETE RESTRICT,
    CONSTRAINT uq_diagnosis_run_session_sequence UNIQUE (session_id, run_sequence),
    CONSTRAINT uq_diagnosis_run_session_manifest UNIQUE (session_id, run_manifest_sha256),
    CONSTRAINT ck_diagnosis_run_status
        CHECK ((status)::text = ANY ((ARRAY['running'::varchar, 'completed'::varchar, 'failed'::varchar])::text[])),
    CONSTRAINT ck_diagnosis_run_sequence CHECK (run_sequence BETWEEN 1 AND 2)
);

COMMENT ON TABLE diagnosis_run IS 'Diagnosis Run（诊断运行），每次分析保存不可变 Run Manifest（运行清单）';
COMMENT ON COLUMN diagnosis_run.run_manifest IS 'Profile、Plan、Collector、Bundle、KBD、matcher、Agent、模型和报告策略快照';
CREATE INDEX IF NOT EXISTS idx_diagnosis_run_tenant_session
    ON diagnosis_run (tenant_id, session_id, run_sequence DESC);
CREATE INDEX IF NOT EXISTS idx_diagnosis_run_trace_id
    ON diagnosis_run (trace_id);

CREATE TABLE IF NOT EXISTS signal_evaluation (
    evaluation_id uuid NOT NULL DEFAULT gen_random_uuid(),
    run_id uuid NOT NULL,
    signal_id varchar(255) NOT NULL,
    state varchar(16) NOT NULL,
    reason text NOT NULL,
    required_for_conclusion boolean NOT NULL DEFAULT false,
    evidence_status varchar(32) NOT NULL,
    evidence_refs jsonb NOT NULL DEFAULT '[]'::jsonb,
    matcher_snapshot jsonb,
    trace_id varchar(64) NOT NULL,
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT signal_evaluation_pkey PRIMARY KEY (evaluation_id),
    CONSTRAINT fk_signal_evaluation_run_id
        FOREIGN KEY (run_id) REFERENCES diagnosis_run (run_id) ON DELETE CASCADE,
    CONSTRAINT uq_signal_evaluation_run_signal UNIQUE (run_id, signal_id),
    CONSTRAINT ck_signal_evaluation_state
        CHECK ((state)::text = ANY ((ARRAY['MATCHED'::varchar, 'NOT_MATCHED'::varchar, 'UNKNOWN'::varchar])::text[]))
);

COMMENT ON TABLE signal_evaluation IS 'Signal Evaluation（信号评估）；缺失、失败和不可读证据只能产生 UNKNOWN';
CREATE INDEX IF NOT EXISTS idx_signal_evaluation_run
    ON signal_evaluation (run_id, state);

CREATE TABLE IF NOT EXISTS diagnosis_candidate (
    candidate_id uuid NOT NULL DEFAULT gen_random_uuid(),
    run_id uuid NOT NULL,
    kbd_id bigint,
    support_id varchar(20),
    title text NOT NULL,
    category_id varchar(32),
    score numeric(7,6) NOT NULL,
    matched_count integer NOT NULL DEFAULT 0,
    not_matched_count integer NOT NULL DEFAULT 0,
    unknown_count integer NOT NULL DEFAULT 0,
    signal_coverage numeric(7,6) NOT NULL DEFAULT 0,
    kbd_snapshot jsonb NOT NULL,
    trace_id varchar(64) NOT NULL,
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT diagnosis_candidate_pkey PRIMARY KEY (candidate_id),
    CONSTRAINT fk_diagnosis_candidate_run_id
        FOREIGN KEY (run_id) REFERENCES diagnosis_run (run_id) ON DELETE CASCADE,
    CONSTRAINT uq_diagnosis_candidate_run_kbd UNIQUE (run_id, kbd_id),
    CONSTRAINT ck_diagnosis_candidate_score CHECK (score BETWEEN 0 AND 1)
);

COMMENT ON TABLE diagnosis_candidate IS 'KBD 候选快照，按 Signal 覆盖、UNKNOWN 比例、版本和对象范围排序';
CREATE INDEX IF NOT EXISTS idx_diagnosis_candidate_run_score
    ON diagnosis_candidate (run_id, score DESC);

-- ------------------------------------------------------------
-- 表: supplement_plan / diagnosis_report / diagnosis_report_revision
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS supplement_plan (
    supplement_plan_id uuid NOT NULL DEFAULT gen_random_uuid(),
    tenant_id varchar(128) NOT NULL,
    session_id uuid NOT NULL,
    run_id uuid NOT NULL,
    reason text NOT NULL,
    collection_items jsonb NOT NULL,
    expected_size_mb numeric(12,2) NOT NULL DEFAULT 0,
    expected_duration_minutes integer NOT NULL DEFAULT 0,
    status varchar(16) NOT NULL DEFAULT 'ready',
    trace_id varchar(64) NOT NULL,
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT supplement_plan_pkey PRIMARY KEY (supplement_plan_id),
    CONSTRAINT fk_supplement_plan_session_id
        FOREIGN KEY (session_id) REFERENCES diagnosis_session (session_id) ON DELETE CASCADE,
    CONSTRAINT fk_supplement_plan_run_id
        FOREIGN KEY (run_id) REFERENCES diagnosis_run (run_id) ON DELETE RESTRICT,
    CONSTRAINT uq_supplement_plan_session UNIQUE (session_id),
    CONSTRAINT ck_supplement_plan_status
        CHECK (
            (status)::text = ANY (
                (ARRAY['ready'::varchar, 'collecting'::varchar, 'completed'::varchar, 'cancelled'::varchar])::text[]
            )
        )
);

COMMENT ON TABLE supplement_plan IS 'Supplement Plan（补充采集计划），P0 每个诊断会话最多一条';

CREATE TABLE IF NOT EXISTS diagnosis_report (
    report_id uuid NOT NULL DEFAULT gen_random_uuid(),
    tenant_id varchar(128) NOT NULL,
    session_id uuid NOT NULL,
    run_id uuid NOT NULL,
    report_sequence integer NOT NULL,
    diagnosis_level varchar(16) NOT NULL,
    summary text NOT NULL,
    resolved_domain varchar(100),
    primary_hypothesis text,
    confidence numeric(5,4) NOT NULL,
    supporting_evidence jsonb NOT NULL DEFAULT '[]'::jsonb,
    counter_evidence jsonb NOT NULL DEFAULT '[]'::jsonb,
    excluded_causes jsonb NOT NULL DEFAULT '[]'::jsonb,
    missing_evidence jsonb NOT NULL DEFAULT '[]'::jsonb,
    recommended_recovery jsonb NOT NULL DEFAULT '[]'::jsonb,
    risk_and_rollback jsonb NOT NULL DEFAULT '[]'::jsonb,
    root_cause_validation jsonb NOT NULL DEFAULT '[]'::jsonb,
    supplement_plan_id uuid,
    matched_kbds jsonb NOT NULL DEFAULT '[]'::jsonb,
    publish_status varchar(24) NOT NULL DEFAULT 'draft',
    conclusion_policy_version varchar(32) NOT NULL,
    report_schema_version varchar(32) NOT NULL,
    version integer NOT NULL DEFAULT 1,
    trace_id varchar(64) NOT NULL,
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT diagnosis_report_pkey PRIMARY KEY (report_id),
    CONSTRAINT fk_diagnosis_report_session_id
        FOREIGN KEY (session_id) REFERENCES diagnosis_session (session_id) ON DELETE CASCADE,
    CONSTRAINT fk_diagnosis_report_run_id
        FOREIGN KEY (run_id) REFERENCES diagnosis_run (run_id) ON DELETE RESTRICT,
    CONSTRAINT fk_diagnosis_report_supplement_plan_id
        FOREIGN KEY (supplement_plan_id) REFERENCES supplement_plan (supplement_plan_id) ON DELETE SET NULL,
    CONSTRAINT uq_diagnosis_report_run UNIQUE (run_id),
    CONSTRAINT uq_diagnosis_report_session_sequence UNIQUE (session_id, report_sequence),
    CONSTRAINT ck_diagnosis_report_level
        CHECK (
            (diagnosis_level)::text = ANY (
                (ARRAY[
                    'Confirmed'::varchar,
                    'Probable'::varchar,
                    'Suspected'::varchar,
                    'Insufficient'::varchar,
                    'Conflicted'::varchar
                ])::text[]
            )
        ),
    CONSTRAINT ck_diagnosis_report_status
        CHECK (
            (publish_status)::text = ANY (
                (ARRAY[
                    'draft'::varchar,
                    'review_pending'::varchar,
                    'engineer_confirmed'::varchar,
                    'customer_published'::varchar,
                    'rejected'::varchar,
                    'superseded'::varchar
                ])::text[]
            )
        ),
    CONSTRAINT ck_diagnosis_report_confidence CHECK (confidence BETWEEN 0 AND 1),
    CONSTRAINT ck_diagnosis_report_version CHECK (version >= 1)
);

COMMENT ON TABLE diagnosis_report IS 'Diagnosis Report（诊断报告），每次 Run 只追加新版本，默认 draft';
COMMENT ON COLUMN diagnosis_report.supporting_evidence IS '必须引用 Evidence Item（不可变证据项）的 evidence_ref';
CREATE INDEX IF NOT EXISTS idx_diagnosis_report_tenant_session
    ON diagnosis_report (tenant_id, session_id, report_sequence DESC);
CREATE INDEX IF NOT EXISTS idx_diagnosis_report_publish_status
    ON diagnosis_report (publish_status, updated_at DESC);

CREATE TABLE IF NOT EXISTS diagnosis_report_revision (
    revision_id uuid NOT NULL DEFAULT gen_random_uuid(),
    report_id uuid NOT NULL,
    action varchar(32) NOT NULL,
    actor_id varchar(128) NOT NULL,
    actor_roles jsonb NOT NULL,
    reason text NOT NULL,
    before_snapshot jsonb NOT NULL,
    after_snapshot jsonb NOT NULL,
    trace_id varchar(64) NOT NULL,
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT diagnosis_report_revision_pkey PRIMARY KEY (revision_id),
    CONSTRAINT fk_diagnosis_report_revision_report_id
        FOREIGN KEY (report_id) REFERENCES diagnosis_report (report_id) ON DELETE CASCADE
);

COMMENT ON TABLE diagnosis_report_revision IS '报告审核、编辑、发布和驳回的不可变审计记录，保存修改前后快照及原因';
CREATE INDEX IF NOT EXISTS idx_diagnosis_report_revision_report
    ON diagnosis_report_revision (report_id, created_at);
CREATE INDEX IF NOT EXISTS idx_diagnosis_report_revision_trace_id
    ON diagnosis_report_revision (trace_id);

CREATE TABLE IF NOT EXISTS diagnosis_legal_hold_audit (
    audit_id uuid NOT NULL DEFAULT gen_random_uuid(),
    tenant_id varchar(128) NOT NULL,
    session_id uuid NOT NULL,
    action varchar(16) NOT NULL,
    actor_id varchar(128) NOT NULL,
    reason text NOT NULL,
    affected_bundle_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
    trace_id varchar(64) NOT NULL,
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT diagnosis_legal_hold_audit_pkey PRIMARY KEY (audit_id),
    CONSTRAINT fk_diagnosis_legal_hold_audit_session_id
        FOREIGN KEY (session_id) REFERENCES diagnosis_session (session_id) ON DELETE CASCADE,
    CONSTRAINT ck_diagnosis_legal_hold_audit_action
        CHECK ((action)::text = ANY ((ARRAY['applied'::varchar, 'released'::varchar])::text[]))
);

COMMENT ON TABLE diagnosis_legal_hold_audit IS
    'Legal Hold（法务保全）不可变审计；解除人不得与最近一次设置人相同';
CREATE INDEX IF NOT EXISTS idx_diagnosis_legal_hold_audit_session
    ON diagnosis_legal_hold_audit (tenant_id, session_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_diagnosis_legal_hold_audit_trace_id
    ON diagnosis_legal_hold_audit (trace_id);

-- ------------------------------------------------------------
-- 表: diagnosis_deletion_job  [模块: diagnosis-worker]
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS diagnosis_deletion_job (
    deletion_id uuid NOT NULL DEFAULT gen_random_uuid(),
    tenant_id varchar(128) NOT NULL,
    session_id uuid NOT NULL,
    requested_by varchar(128) NOT NULL,
    status varchar(24) NOT NULL DEFAULT 'deletion_pending',
    attempts integer NOT NULL DEFAULT 0,
    deletion_results jsonb NOT NULL DEFAULT '{}'::jsonb,
    failure_message text,
    trace_id varchar(64) NOT NULL,
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT diagnosis_deletion_job_pkey PRIMARY KEY (deletion_id),
    CONSTRAINT fk_diagnosis_deletion_job_session_id
        FOREIGN KEY (session_id) REFERENCES diagnosis_session (session_id) ON DELETE CASCADE,
    CONSTRAINT uq_diagnosis_deletion_job_session UNIQUE (session_id),
    CONSTRAINT ck_diagnosis_deletion_job_status
        CHECK (
            (status)::text = ANY (
                (ARRAY['deletion_pending'::varchar, 'deleted'::varchar, 'deletion_failed'::varchar])::text[]
            )
        )
);

COMMENT ON TABLE diagnosis_deletion_job IS '删除原始包、结构化证据、缓存和临时副本的异步审计任务；Legal Hold 时禁止创建';
CREATE INDEX IF NOT EXISTS idx_diagnosis_deletion_job_status
    ON diagnosis_deletion_job (status, updated_at);

-- ------------------------------------------------------------
-- 表: diagnosis_management_audit  [模块: diagnosis-service]
-- 说明: 管理端跨会话读取与处置操作的不可变访问审计
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS diagnosis_management_audit (
    audit_id uuid NOT NULL DEFAULT gen_random_uuid(),
    tenant_id varchar(128) NOT NULL,
    actor_id varchar(128) NOT NULL,
    actor_roles jsonb NOT NULL DEFAULT '[]'::jsonb,
    action varchar(64) NOT NULL,
    resource_type varchar(64) NOT NULL,
    resource_id varchar(128),
    session_id uuid,
    result varchar(16) NOT NULL DEFAULT 'success',
    details jsonb NOT NULL DEFAULT '{}'::jsonb,
    trace_id varchar(64) NOT NULL,
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT diagnosis_management_audit_pkey PRIMARY KEY (audit_id),
    CONSTRAINT fk_diagnosis_management_audit_session_id
        FOREIGN KEY (session_id) REFERENCES diagnosis_session (session_id) ON DELETE SET NULL,
    CONSTRAINT ck_diagnosis_management_audit_result
        CHECK ((result)::text = ANY ((ARRAY['success'::varchar, 'denied'::varchar, 'failed'::varchar])::text[]))
);

COMMENT ON TABLE diagnosis_management_audit IS
    'Diagnosis Management（诊断管理）跨会话读取、转派、重试、终止和安全处置的不可变访问审计';
COMMENT ON COLUMN diagnosis_management_audit.actor_roles IS '执行动作时可信身份中的角色快照';
COMMENT ON COLUMN diagnosis_management_audit.details IS '不含证据正文和凭据的有界操作上下文';
COMMENT ON COLUMN diagnosis_management_audit.trace_id IS '管理访问请求的 W3C Trace ID';

CREATE INDEX IF NOT EXISTS idx_diagnosis_management_audit_tenant_time
    ON diagnosis_management_audit (tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_diagnosis_management_audit_session
    ON diagnosis_management_audit (session_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_diagnosis_management_audit_trace
    ON diagnosis_management_audit (trace_id);


-- ------------------------------------------------------------
-- 表: environment  [模块: case-service]
-- 说明: 环境信息表 — 存储前端采集的 HCI 现场环境数据，JSONB 全量存储
-- 用途: 存储前端采集的 HCI 现场环境数据（如集群版本、主机配置、网络拓扑等），JSONB 全量存储
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS environment (
    environment_id uuid NOT NULL DEFAULT gen_random_uuid(),
    case_id varchar(20) NOT NULL,
    env_type varchar(50) NOT NULL,
    env_data jsonb NOT NULL,
    collected_at timestamptz DEFAULT CURRENT_TIMESTAMP,
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    trace_id varchar(64),
    CONSTRAINT fk_environment_case_id FOREIGN KEY (case_id) REFERENCES "case" (case_id) ON DELETE CASCADE,
    CONSTRAINT environment_pkey PRIMARY KEY (environment_id)
);

COMMENT ON TABLE environment IS '环境信息表 — 存储前端采集的 HCI 现场环境数据，JSONB 全量存储';
COMMENT ON COLUMN environment.environment_id IS '环境信息主键，全局唯一';
COMMENT ON COLUMN environment.case_id IS '关联工单，ON DELETE CASCADE';
COMMENT ON COLUMN environment.env_type IS '环境类型（如 cluster/host/vm/network/alert/task）';
COMMENT ON COLUMN environment.env_data IS '环境数据，JSONB 全量存储，结构根据 env_type 不同而变化';
COMMENT ON COLUMN environment.collected_at IS '数据采集时间（可空，由客户端传入）';
COMMENT ON COLUMN environment.created_at IS '记录创建时间';
COMMENT ON COLUMN environment.updated_at IS '记录更新时间';
COMMENT ON COLUMN environment.trace_id IS '采集请求 trace ID';

-- 索引: environment
-- 工单环境查询
CREATE INDEX IF NOT EXISTS idx_environment_case_id ON environment (case_id);
-- 类型过滤
CREATE INDEX IF NOT EXISTS idx_environment_type ON environment (env_type);
-- 时间排序（collected_at 可空，NULLS LAST 确保 NULL 不排在最前）
CREATE INDEX IF NOT EXISTS idx_environment_collected_at ON environment (collected_at DESC NULLS LAST);
-- JSONB 内容检索
CREATE INDEX IF NOT EXISTS idx_environment_data_gin ON environment USING GIN (env_data);
-- O-001: idx_environment_trace_id 已移除（环境表链路追踪通过日志/Tempo 查找，不走 DB）

-- 2026-10-26 (v7.52): assistant_evaluation 表已整表删除。
-- 依据：该评分体系从未落地运行（写入/读取链路已于 2026-10-25 跨三个服务删除，
-- 前端评分卡一并移除），实库 0 行、代码零引用。表结构、17 条列注释、
-- 5 个索引与 conversation 外键全部移除。历史结构见 docs/solution/数据库设计.md 旧版。

-- ------------------------------------------------------------
-- 表: conversation  [模块: conversation-service]
-- 说明: 对话会话表 — 记录一次与 AI 助手的对话会话。一个工单可以有多个 conversation（用户断开后重连会创建新的 conversation）
-- 用途: 用户首次发消息时创建 conversation，并获取 Scheduler 分配的 AI Pod ID。SSE 流式对话期间，AI 推理完成后异步更新 message_count（由 DB 触发器维护）
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS conversation (
    conversation_id uuid NOT NULL DEFAULT gen_random_uuid(),
    case_id varchar(20) NOT NULL,
    pod_id varchar(100),
    assistant_type varchar(50) NOT NULL DEFAULT 'openclaw',
    diagnostic_stage varchar(5) NOT NULL DEFAULT 'S0',
    category_id varchar(64),
    category_l1 varchar(100),
    category_l2 varchar(200),
    started_at timestamptz DEFAULT CURRENT_TIMESTAMP,
    ended_at timestamptz,
    message_count integer DEFAULT 0,
    metadata jsonb DEFAULT '{}'::jsonb,
    pending_confirm jsonb,
    pending_resolution jsonb,
    repeat_question_count integer NOT NULL DEFAULT 0,
    trace_id varchar(64),
    sop_document_id integer,
    resolved_kbd_entry_id bigint,
    CONSTRAINT fk_conversation_case_id FOREIGN KEY (case_id) REFERENCES "case" (case_id) ON DELETE CASCADE,
    -- D-006: 防止非法阶段值写入（状态机只允许 S0-S6）
    CONSTRAINT chk_conversation_diagnostic_stage CHECK ((diagnostic_stage)::text = ANY ((ARRAY['S0'::character varying, 'S1'::character varying, 'S2'::character varying, 'S3'::character varying, 'S4'::character varying, 'S5'::character varying, 'S6'::character varying])::text[])),
    CONSTRAINT conversation_pkey PRIMARY KEY (conversation_id)
);

COMMENT ON TABLE conversation IS '对话会话表 — 记录一次与 AI 助手的对话会话。一个工单可以有多个 conversation（用户断开后重连会创建新的 conversation）';
COMMENT ON COLUMN conversation.conversation_id IS '会话主键，全局唯一';
COMMENT ON COLUMN conversation.case_id IS '关联工单，ON DELETE CASCADE';
COMMENT ON COLUMN conversation.pod_id IS 'Scheduler Service 分配的 AI 助手 Pod 标识（如 openclaw-pod-abc123），用于追踪本次对话由哪个 Pod 服务';
COMMENT ON COLUMN conversation.assistant_type IS 'AI 助手类型，与 case.assistant_type 保持一致，冗余存储便于直接在 conversation 维度统计';
COMMENT ON COLUMN conversation.diagnostic_stage IS '当前诊断阶段（状态机标记），初始为 S0：S0=意图识别 / S1=SOP 关联 / S2=假设生成 / S3=验证步骤 / S4=根因分析 / S5=解决方案 / S6=完结。由 conversation-service AI 响应解析后更新，禁止前端直接写入';
COMMENT ON COLUMN conversation.category_id IS 'S0 意图识别确认的故障分类编码，关联 kb_category.code；S0 完成后写入，后续阶段用于 SOP 检索和工具定义过滤';
COMMENT ON COLUMN conversation.category_l1 IS '冗余字段：确认分类的 L1 技术域名称（如''虚拟机''），避免前端展示时 JOIN kb_category';
COMMENT ON COLUMN conversation.category_l2 IS '冗余字段：确认分类的 L2 问题名称（如''虚拟机开机失败''），前端展示当前问题类别';
COMMENT ON COLUMN conversation.started_at IS '会话开始时间';
COMMENT ON COLUMN conversation.ended_at IS '会话结束时间（用户关闭工单或 Pod 回收时写入）';
COMMENT ON COLUMN conversation.message_count IS '只读字段，由触发器 update_conversation_message_count 在 message 表 INSERT/DELETE 时自动维护；代码层只读，禁止手动修改';
COMMENT ON COLUMN conversation.metadata IS '扩展字段，存储 case_title/case_description（供 Pod 分配时注入环境变量）、context_info（S0 意图识别环境上下文）等';
COMMENT ON COLUMN conversation.pending_confirm IS '待用户确认的工具调用快照，格式：{"audit_id":"...","tool_name":"vm_migrate","risk":"medium","cmd":"..."}。仅 risk_level>=2 且等待确认期间有值，用户确认/拒绝/超时后清空（NULL）。前端 SSE 事件驱动，此字段作为断线重连时的恢复锚点';
COMMENT ON COLUMN conversation.pending_resolution IS '等待用户选择诊断去向的一次性交互快照；包含 kind、request_id、trace_id 和场景状态，选择后原子清空。兼容 S6 A/B/C 与 SOP 继续/转 KBD';
COMMENT ON COLUMN conversation.repeat_question_count IS '用户重复提问次数，由 conversation-service 实时统计（Jaccard 相似度 >= 0.6 判定为重复）';
COMMENT ON COLUMN conversation.trace_id IS '创建会话的请求 trace ID';
COMMENT ON COLUMN conversation.sop_document_id IS 'S1 阶段按 category_id 命中的 SOP 文档 ID（FK → sop_document.id）；NULL 表示该分类无对应 SOP 或尚未到达 S1。每个 case 的首个到达 S1 的 conversation 写入此字段，断线重连产生的重复 conversation 不覆盖已写入值';
COMMENT ON COLUMN conversation.resolved_kbd_entry_id IS 'S4 根因确认后，AI 推断该 case 对应的 KBD 叶节点 ID（FK → kbd_entry.id）；NULL 表示新问题未收录或尚未到达 S4。admin-UI 可手动修正（修正时重新计算相关 hit_count）';

-- 索引: conversation
-- 工单会话查询由 idx_conversation_case_started (case_id, started_at DESC) 的最左前缀承担
-- Pod 维度统计
CREATE INDEX IF NOT EXISTS idx_conversation_pod_id ON conversation (pod_id);
-- 助手类型统计
CREATE INDEX IF NOT EXISTS idx_conversation_assistant_type ON conversation (assistant_type);
-- 时间排序
CREATE INDEX IF NOT EXISTS idx_conversation_started_at ON conversation (started_at DESC);
-- 链路追踪
CREATE INDEX IF NOT EXISTS idx_conversation_trace_id ON conversation (trace_id);
-- 复合索引：按工单查会话
CREATE INDEX IF NOT EXISTS idx_conversation_case_started ON conversation (case_id, started_at DESC);
-- 诊断阶段过滤（统计各阶段卡点比例）
CREATE INDEX IF NOT EXISTS idx_conversation_diagnostic_stage ON conversation (diagnostic_stage) WHERE diagnostic_stage IS NOT NULL;
-- 故障分类维度统计
CREATE INDEX IF NOT EXISTS idx_conversation_category_id ON conversation (category_id) WHERE category_id IS NOT NULL;
-- 有重复提问的会话过滤（质量分析）
CREATE INDEX IF NOT EXISTS idx_conversation_repeat_question ON conversation (repeat_question_count) WHERE repeat_question_count > 0;
-- SOP 命中维度统计（S1 后填充）
CREATE INDEX IF NOT EXISTS idx_conversation_sop_document_id ON conversation (sop_document_id) WHERE sop_document_id IS NOT NULL;
-- KBD 叶节点命中统计（S4 后填充）
CREATE INDEX IF NOT EXISTS idx_conversation_resolved_kbd_entry_id ON conversation (resolved_kbd_entry_id) WHERE resolved_kbd_entry_id IS NOT NULL;

-- 注意事项:
--   * message_count 禁止代码层手动递增（会导致双重计数）
--   * 禁止在 SSE 流程中使用请求作用域 Session（idle in transaction 期间持锁）
--   * diagnostic_stage 由 AI 响应解析后更新，初始为 NULL（S0 前）
--   * category_id 在 S0 确认后写入且不再修改，是后续 SOP 检索和工具注入的锚点
--   * conversation 行只保留轻量元数据：阶段标记、分类冗余、待确认快照
--   * 诊断结论（假设/验证步骤/根因/方案）持久化在 diagnostic_item 表，Prompt 构建时按 conversation_id + stage 查询
--   * ReAct 推理草稿（思考链、中间观察）存活在内存 AgentState 中，不持久化，重连时从 diagnostic_item 恢复

-- ------------------------------------------------------------
-- 表: message  [模块: conversation-service]
-- 说明: 消息表 — 存储对话中所有消息，是多轮对话上下文的持久化来源。每轮对话前 AI 从此表读取完整历史，因为 AI 模型本身无状态
-- 用途: 用户发送消息 → 先 INSERT role=user 消息（同步，独立 session）。读取历史 → SELECT 当前 conversation 的所有消息，按 created_at ASC 排序组装 messages[] 传给 AI。AI 回复结束 → BackgroundTask 异步 INSERT role=assistant 消息
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS message (
    message_id uuid NOT NULL DEFAULT gen_random_uuid(),
    conversation_id uuid NOT NULL,
    case_id varchar(20) NOT NULL,
    "role" message_role NOT NULL,
    content text NOT NULL,
    command text,
    command_warning text,
    metadata jsonb DEFAULT '{}'::jsonb,
    created_at timestamptz DEFAULT CURRENT_TIMESTAMP,
    trace_id varchar(64),
    tool_call_id text,  -- role=tool_result 时关联对应的 tool_call 请求 ID（OpenAI tool_call_id 格式）
    CONSTRAINT fk_message_conversation_id FOREIGN KEY (conversation_id) REFERENCES conversation (conversation_id) ON DELETE CASCADE,
    CONSTRAINT message_pkey PRIMARY KEY (message_id)
);

COMMENT ON TABLE message IS '消息表 — 存储对话中所有消息，是多轮对话上下文的持久化来源。每轮对话前 AI 从此表读取完整历史，因为 AI 模型本身无状态';
COMMENT ON COLUMN message.message_id IS '消息主键，全局唯一';
COMMENT ON COLUMN message.conversation_id IS '关联会话，ON DELETE CASCADE';
COMMENT ON COLUMN message.case_id IS '冗余字段，复制自 conversation.case_id，用于无 JOIN 快速查询''某工单的所有消息''';
COMMENT ON COLUMN message."role" IS '消息角色枚举：user（用户消息）/ assistant（AI 回复）/ system（系统提示）/ command（命令建议）';
COMMENT ON COLUMN message.content IS '消息内容，纯文本或 Markdown 格式';
COMMENT ON COLUMN message.command IS 'AI 建议执行的命令（如 acli --formatter json vm start），仅 role=command 时填写';
COMMENT ON COLUMN message.command_warning IS '命令执行风险提示，仅 role=command 时填写';
COMMENT ON COLUMN message.metadata IS '扩展字段，如消息来源、token 统计等';
COMMENT ON COLUMN message.created_at IS '消息创建时间';
COMMENT ON COLUMN message.trace_id IS '创建消息的请求 trace ID';
COMMENT ON COLUMN message.tool_call_id IS 'role=tool_result 时填写，关联 role=tool_call 消息中的 tool_call_id（OpenAI format），用于在恢复 ReAct 上下文时成对重建工具调用历史';

-- 索引: message
-- 会话消息查询
CREATE INDEX IF NOT EXISTS idx_message_conversation_id ON message (conversation_id);
-- 工单消息查询
-- O-R02: idx_message_case_id 已移除（被复合索引 idx_message_case_created(case_id,created_at) 完全覆盖）
-- 时间排序
CREATE INDEX IF NOT EXISTS idx_message_created_at ON message (created_at DESC);
-- 角色过滤
CREATE INDEX IF NOT EXISTS idx_message_role ON message ("role");
-- 链路追踪
CREATE INDEX IF NOT EXISTS idx_message_trace_id ON message (trace_id);
-- 复合索引：按工单查消息
CREATE INDEX IF NOT EXISTS idx_message_case_created ON message (case_id, created_at DESC);
-- 全文检索
-- D-003: 修复全文检索语言配置，content 为中文对话内容，english 分词无效
-- 使用 simple（按标点/空格分词，无需扩展），如生产环境安装了 zhparser 可改为 'chinese'
CREATE INDEX IF NOT EXISTS idx_message_content_search ON message USING GIN (to_tsvector('simple', content));

-- 触发器: 自动维护 conversation.message_count（message 表已建立，此处注册触发器）

-- ------------------------------------------------------------
-- 表: diagnostic_item  [模块: conversation-service]
-- 说明: 诊断条目表 — conversation 的子实体，与 message 同构（1 个 conversation → N 个诊断条目）。存储 S2-S5 各阶段产生的结构化结论：假设（hypothesis）/ 验证步骤（verification_step）/ 根因（root_cause）/ 解决方案（solution）。解决 BUG-06：原 conversation.hypothesis JSONB blob 导致 Pod 重启假设全丢、并发更新竞态、无法独立查询等问题
-- 用途: S2 生成假设时 INSERT 多条 type=hypothesis 记录；S3 生成验证步骤时 INSERT 多条 type=verification_step 记录；S4 确认根因时 INSERT 1 条 type=root_cause 记录；S5 生成方案时 INSERT 1-2 条 type=solution 记录。Prompt 构建时：SELECT * FROM diagnostic_item WHERE conversation_id=X AND type='hypothesis' ORDER BY seq 替代 conversation.hypothesis JSONB 解析
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS diagnostic_item (
    id uuid NOT NULL DEFAULT gen_random_uuid(),
    conversation_id uuid NOT NULL,
    stage varchar(5) NOT NULL,
    "type" varchar(30) NOT NULL,
    seq smallint NOT NULL DEFAULT 0,
    content jsonb NOT NULL DEFAULT '{}'::jsonb,
    probability real,
    status varchar(20) NOT NULL DEFAULT 'pending',
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    trace_id varchar(64),
    CONSTRAINT fk_diagnostic_item_conversation_id FOREIGN KEY (conversation_id) REFERENCES conversation (conversation_id) ON DELETE CASCADE,
    -- D-004: 防止重复 (conversation_id, type, seq) 组合导致 Prompt 构建混乱
    CONSTRAINT uq_diagnostic_item_conv_type_seq UNIQUE (conversation_id, "type", seq),
    -- D-006: 数据有效性约束
    CONSTRAINT chk_diagnostic_item_probability CHECK (probability IS NULL OR (probability >= 0 AND probability <= 1)),
    CONSTRAINT chk_diagnostic_item_stage CHECK ((stage)::text = ANY ((ARRAY['S2'::character varying, 'S3'::character varying, 'S4'::character varying, 'S5'::character varying])::text[])),
    CONSTRAINT diagnostic_item_pkey PRIMARY KEY (id)
);

COMMENT ON TABLE diagnostic_item IS '诊断条目表 — conversation 的子实体，与 message 同构（1 个 conversation → N 个诊断条目）。存储 S2-S5 各阶段产生的结构化结论：假设（hypothesis）/ 验证步骤（verification_step）/ 根因（root_cause）/ 解决方案（solution）。解决 BUG-06：原 conversation.hypothesis JSONB blob 导致 Pod 重启假设全丢、并发更新竞态、无法独立查询等问题';
COMMENT ON COLUMN diagnostic_item.id IS '诊断条目主键，全局唯一';
COMMENT ON COLUMN diagnostic_item.conversation_id IS '关联会话，ON DELETE CASCADE';
COMMENT ON COLUMN diagnostic_item.stage IS '生成阶段：S2=假设生成 / S3=验证步骤 / S4=根因分析 / S5=解决方案';
COMMENT ON COLUMN diagnostic_item."type" IS '条目类型：hypothesis（根因假设，S2）/ verification_step（验证步骤，S3）/ root_cause（根因结论，S4）/ solution（解决方案，S5）/ effect_verification（S5 修复动作效果复核）';
COMMENT ON COLUMN diagnostic_item.seq IS '同会话同类型内的排序序号（从 1 开始）。hypothesis 按概率降序排列；verification_step 按执行顺序排列';
COMMENT ON COLUMN diagnostic_item.content IS '结构化内容，按 type 不同格式不同：hypothesis: {description, probability, evidence_needed}；verification_step: {action, expected_result, tool_hint}；root_cause: {description, confidence, evidence}；solution: {steps[], commands[]}';
COMMENT ON COLUMN diagnostic_item.probability IS '假设概率（0.0-1.0），仅 type=hypothesis 使用；NULL 表示不适用';
COMMENT ON COLUMN diagnostic_item.status IS '条目执行状态：pending（待处理）/ in_progress（验证中）/ confirmed（已确认/验证通过）/ rejected（已排除/验证失败）/ skipped（跳过）';
COMMENT ON COLUMN diagnostic_item.created_at IS '条目创建时间（AI 生成该假设/步骤的时间）';
COMMENT ON COLUMN diagnostic_item.updated_at IS '最后更新时间（状态变更时刷新），触发器自动维护';
COMMENT ON COLUMN diagnostic_item.trace_id IS '写入该条目的请求 trace ID';

-- 索引: diagnostic_item
-- 核心查询：按会话 + 类型 + 序号获取诊断条目（Prompt 构建路径）—— 由 uq_diagnostic_item_conv_type_seq 唯一索引承担
-- 按阶段汇总：查某会话 S2 阶段所有内容
CREATE INDEX IF NOT EXISTS idx_diagnostic_item_conv_stage ON diagnostic_item (conversation_id, stage);
-- 状态统计：如'所有会话中被排除的假设比例'
CREATE INDEX IF NOT EXISTS idx_diagnostic_item_status ON diagnostic_item ("type", status);

-- 触发器: 自动刷新 updated_at

-- 注意事项:
--   * 不存储 AI 的推理过程（思考链、中间观察），那些留在 AgentState 内存中
--   * 只存储阶段性最终结论：假设列表、验证步骤、根因、方案
--   * Pod 重启时，conversation-service 从此表恢复 DiagnosticSession.hypotheses
--   * 与 message 表完全同构的子实体模式：INSERT-only 用于生成，UPDATE 用于状态变更

-- ------------------------------------------------------------
-- 表: authorization  [模块: conversation-service]
-- 说明: 高危操作人工授权审计表 — 记录每次高危工具调用的人工确认结果
-- 用途: 记录高危/人工确认步骤的决策详情，与 tool_result 形成关联
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS "authorization" (
    auth_id varchar(36) NOT NULL,
    exec_id varchar(36) NOT NULL,
    actor varchar(100) NOT NULL,
    decision varchar(20) NOT NULL,
    tool_input_hash varchar(64) NOT NULL,
    expires_at timestamptz,
    created_at timestamptz DEFAULT now(),
    -- P0-2 修复：补充缺失的安全审计字段
    trace_id varchar(64),               -- 授权请求的 W3C traceparent，安全审计必须可追溯
    updated_at timestamptz DEFAULT now(), -- 授权状态变更时间
    CONSTRAINT authorization_pkey PRIMARY KEY (auth_id),
    -- P0-2 修复：decision 只允许 approve/deny，防止非法值写入
    CONSTRAINT chk_authorization_decision CHECK ((decision)::text = ANY ((ARRAY['approve'::character varying, 'deny'::character varying])::text[]))
);

COMMENT ON TABLE "authorization" IS '高危操作人工授权审计表 — 记录每次高危工具调用的人工确认结果';
COMMENT ON COLUMN "authorization".auth_id IS '授权记录 ID，UUID 格式';
COMMENT ON COLUMN "authorization".exec_id IS '关联工具执行记录 ID (对应 tool_result.id)';
COMMENT ON COLUMN "authorization".actor IS '执行授权确认操作的用户名';
COMMENT ON COLUMN "authorization".decision IS '授权决策：approve=批准执行 / deny=拒绝执行';
COMMENT ON COLUMN "authorization".tool_input_hash IS '被授权工具调用输入参数的哈希值，防篡改校验';
COMMENT ON COLUMN "authorization".expires_at IS '授权过期时间，超期未执行则失效';
COMMENT ON COLUMN "authorization".created_at IS '授权创建时间';
COMMENT ON COLUMN "authorization".trace_id IS 'P0-2 修复：授权创建请求的 W3C traceparent；高危授权必须可追溯到发起方';
COMMENT ON COLUMN "authorization".updated_at IS 'P0-2 修复：授权记录最后更新时间';

-- 索引：authorization
CREATE INDEX IF NOT EXISTS idx_authorization_exec_id ON "authorization" (exec_id);
CREATE INDEX IF NOT EXISTS idx_authorization_trace_id ON "authorization" (trace_id) WHERE trace_id IS NOT NULL;

-- ------------------------------------------------------------
-- 表: tool_result  [模块: conversation-service]
-- 说明: 工具执行结果表 — 记录每次 AI 调用工具（acli/scp_api）的请求参数、执行结果、风险等级和授权信息。从旧 audit_log.audit_type='tool_call' 分离，修复 BUG-03（step_no 字段缺失）
-- 用途: AI 调用工具时写入一条记录，包含工具名、参数、执行结果、耗时、风险等级；用于 CP-02 工具审计验证、高危操作追溯、工具性能 SLA 统计
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS tool_result (
    id varchar(36) NOT NULL,
    conversation_id uuid NOT NULL,
    tool_name varchar(100) NOT NULL,
    tool_type varchar(20),
    step_no smallint,
    risk_level smallint NOT NULL DEFAULT 1,
    policy varchar(20),
    authorized_by varchar(100),
    input_json jsonb DEFAULT '{}'::jsonb,
    output_json jsonb,
    error text,
    duration_ms integer,
    started_at timestamptz NOT NULL DEFAULT now(),
    completed_at timestamptz,
    trace_id varchar(64),
    status varchar(30) NOT NULL DEFAULT 'committed',
    input_hash varchar(64),
    authorization_id varchar(36),
    idempotency_key varchar(100),
    case_id varchar(20),
    retry_count smallint NOT NULL DEFAULT 0,
    exec_id varchar(64),
    artifact_id uuid,
    output_sha256 varchar(64),
    error_type varchar(64),
    bridge_trace_id varchar(64),
    updated_at timestamptz DEFAULT now(),
    CONSTRAINT fk_tool_result_conversation_id FOREIGN KEY (conversation_id) REFERENCES conversation (conversation_id) ON DELETE CASCADE,
    CONSTRAINT fk_tool_result_authorization_id FOREIGN KEY (authorization_id) REFERENCES "authorization" (auth_id) ON DELETE SET NULL,
    -- D-006: 风险等级只允许 1（只读）/ 2（需确认）/ 3（高危），NOT NULL DEFAULT 1
    CONSTRAINT chk_tool_result_risk_level CHECK (risk_level >= 1 AND risk_level <= 3),
    CONSTRAINT tool_result_pkey PRIMARY KEY (id)
);

COMMENT ON TABLE tool_result IS '工具执行结果表 — 记录每次 AI 调用工具（acli/scp_api）的请求参数、执行结果、风险等级和授权信息。从旧 audit_log.audit_type=''tool_call'' 分离，修复 BUG-03（step_no 字段缺失）';
COMMENT ON COLUMN tool_result.id IS '工具执行记录 ID，UUID 格式';
COMMENT ON COLUMN tool_result.conversation_id IS '关联会话，ON DELETE CASCADE';
COMMENT ON COLUMN tool_result.tool_name IS '工具标识名称（如 acli_vm_list / scp_get_servers），对应 tool_definition.tool_name';
COMMENT ON COLUMN tool_result.tool_type IS '工具类型：acli（CLI 命令行）/ scp_api（SCP REST 接口）';
COMMENT ON COLUMN tool_result.step_no IS '执行步骤编号（BUG-03 修复：原 tool_audit_log 缺失此字段），对应 task_plan.seq（S3 验证步骤序号）';
COMMENT ON COLUMN tool_result.risk_level IS '风险等级：1=只读查询 / 2=写操作 / 3=高危（对应 tool_definition.risk_level）';
COMMENT ON COLUMN tool_result.policy IS '执行策略：auto（自动执行）/ notify（执行并通知）/ confirm（需人工确认后执行）/ block（已拦截）';
COMMENT ON COLUMN tool_result.authorized_by IS '高危操作确认用户标识（policy=confirm 时必填，记录是谁授权了该操作）';
COMMENT ON COLUMN tool_result.input_json IS '工具调用输入参数（acli 类型为 CLI args；scp_api 类型为 HTTP 请求 body/params）';
COMMENT ON COLUMN tool_result.output_json IS '工具执行结果（acli 类型为命令输出；scp_api 类型为 HTTP 响应 body）';
COMMENT ON COLUMN tool_result.error IS '错误信息（工具调用失败时写入，成功时为 NULL）';
COMMENT ON COLUMN tool_result.duration_ms IS '执行耗时（毫秒），completed_at - started_at';
COMMENT ON COLUMN tool_result.started_at IS '工具调用开始时间';
COMMENT ON COLUMN tool_result.completed_at IS '工具调用完成时间（含失败场景）';
COMMENT ON COLUMN tool_result.trace_id IS '请求 trace ID';
COMMENT ON COLUMN tool_result.status IS '工具执行状态：proposed/executing/committed/failed/cancelled等';
COMMENT ON COLUMN tool_result.input_hash IS '工具调用输入参数的哈希值';
COMMENT ON COLUMN tool_result.authorization_id IS '关联高危授权表记录ID';
COMMENT ON COLUMN tool_result.idempotency_key IS '用于防重幂等校验的键';
COMMENT ON COLUMN tool_result.case_id IS '关联工单 ID，方便直接过滤';
COMMENT ON COLUMN tool_result.retry_count IS '工具执行重试次数（T1-4），0 表示一次成功，N 表示经过 N 次重试';
COMMENT ON COLUMN tool_result.updated_at IS '记录更新时间';

-- 索引: tool_result
-- 会话工具调用查询（CP-02 验证）
CREATE INDEX IF NOT EXISTS idx_tool_result_conversation ON tool_result (conversation_id, started_at DESC);
-- 工具名称统计与性能分析
CREATE INDEX IF NOT EXISTS idx_tool_result_tool_name ON tool_result (tool_name, started_at DESC);
-- 高危操作审计
CREATE INDEX IF NOT EXISTS idx_tool_result_risk_level ON tool_result (risk_level) WHERE risk_level >= 2;
-- 链路追踪
CREATE INDEX IF NOT EXISTS idx_tool_result_trace_id ON tool_result (trace_id) WHERE trace_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_tool_result_exec_id ON tool_result (exec_id) WHERE exec_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_tool_result_artifact_id ON tool_result (artifact_id) WHERE artifact_id IS NOT NULL;

-- ------------------------------------------------------------
-- 表: audit_log  [模块: conversation-service]
-- 说明: System Instructions 审计表 — 记录每轮对话的 Prompt 构建过程（含使用的模板版本、注入的工具列表片段、最终 Prompt token 数）。工具执行审计已移入 tool_result 表
-- 用途: 每次构建 System Instructions 时写入一条记录；payload 字段存储 {system_prompt_id, tool_count, rendered_token_count, model, case_id} 等信息，用于追踪 AI 行为来源和 Prompt 版本迭代效果
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS system_prompt (
    id serial NOT NULL,
    stage varchar(5) NOT NULL,
    name varchar(100) NOT NULL,
    description text,
    content_template text NOT NULL,
    version varchar(20) NOT NULL DEFAULT '1.0',
    is_active boolean DEFAULT true,
    created_at timestamptz DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamptz DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT system_prompt_pkey PRIMARY KEY (id),
    -- name 字段天然唯一（如 base_identity_v1、s0_intent_recognition_v1），加唯一约束以支持种子幂等加载
    CONSTRAINT system_prompt_name_key UNIQUE (name)
);

COMMENT ON TABLE system_prompt IS 'System Instructions 模板表 — 存储 S0-S6 各诊断阶段的 Prompt 模板，支持版本管理和阶段级 A/B 测试';
COMMENT ON COLUMN system_prompt.id IS '模板主键，自增';
COMMENT ON COLUMN system_prompt.stage IS '适用诊断阶段：S0/S1/S2/S3/S4/S5/S6、KBD、KEY 或 AI（统一 AI 数据后处理）或 BASE（全局基础 Prompt，各阶段共用）';
COMMENT ON COLUMN system_prompt.name IS '模板唯一名称（如 s0_intent_recognition_v2），建议格式为 {stage}_{purpose}_{version}';
COMMENT ON COLUMN system_prompt.description IS '模板说明，描述该 Prompt 的用途、设计思路和与前版本的区别';
COMMENT ON COLUMN system_prompt.content_template IS 'Prompt 模板内容，使用 {placeholder} 占位符（如 {tool_list}、{category_name}、{sop_content}、{hypothesis_list}）';
COMMENT ON COLUMN system_prompt.version IS '版本号（如 1.0 / 1.1 / 2.0），配合 is_active 实现版本管理';
COMMENT ON COLUMN system_prompt.is_active IS '是否为当前激活版本；同一 stage 同时只有一个 is_active=true 的版本被注入 Prompt';
COMMENT ON COLUMN system_prompt.created_at IS '创建时间';
COMMENT ON COLUMN system_prompt.updated_at IS '最后更新时间';

-- 索引: system_prompt
-- 按阶段查当前激活模板（核心查询）
CREATE INDEX IF NOT EXISTS idx_system_prompt_stage_active ON system_prompt (stage, is_active);
-- 版本历史查询
CREATE INDEX IF NOT EXISTS idx_system_prompt_stage_version ON system_prompt (stage, version);

-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS audit_log (
    id varchar(36) NOT NULL,
    audit_type varchar(20) NOT NULL,
    conversation_id uuid NOT NULL,
    turn_index smallint,
    system_prompt_id integer,
    payload jsonb NOT NULL DEFAULT '{}'::jsonb,
    error text,
    duration_ms integer,
    started_at timestamptz NOT NULL DEFAULT now(),
    completed_at timestamptz,
    trace_id varchar(64),
    CONSTRAINT fk_audit_log_conversation_id FOREIGN KEY (conversation_id) REFERENCES conversation (conversation_id) ON DELETE CASCADE,
    CONSTRAINT fk_audit_log_system_prompt_id FOREIGN KEY (system_prompt_id) REFERENCES system_prompt (id) ON DELETE SET NULL,
    CONSTRAINT audit_log_pkey PRIMARY KEY (id)
);

COMMENT ON TABLE audit_log IS 'System Instructions 审计表 — 记录每轮对话的 Prompt 构建过程（含使用的模板版本、注入的工具列表片段、最终 Prompt token 数）。工具执行审计已移入 tool_result 表';
COMMENT ON COLUMN audit_log.id IS '审计记录 ID，UUID 格式';
COMMENT ON COLUMN audit_log.audit_type IS '审计类型，当前固定为 prompt（System Instructions 构建）；tool_call 类型已迁移至 tool_result 表';
COMMENT ON COLUMN audit_log.conversation_id IS '关联会话，ON DELETE CASCADE';
COMMENT ON COLUMN audit_log.turn_index IS '对话轮次索引（prompt 类型使用）';
COMMENT ON COLUMN audit_log.system_prompt_id IS '本次 Prompt 构建使用的模板 ID，关联 system_prompt.id。ON DELETE SET NULL，删除 Prompt 模板时不影响历史审计记录。NULL 表示使用硬编码 Prompt（迁移前历史数据）。按此字段聚合可分析不同 Prompt 版本的对话效果（平均 composite_score、session_duration_sec）';
COMMENT ON COLUMN audit_log.payload IS '类型专属字段（prompt 类型：case_id/assistant_type/model/messages 等；tool_call 类型：tool_args/result）';
COMMENT ON COLUMN audit_log.error IS '错误信息（如有）';
COMMENT ON COLUMN audit_log.duration_ms IS '执行耗时（毫秒）';
COMMENT ON COLUMN audit_log.started_at IS '开始时间';
COMMENT ON COLUMN audit_log.completed_at IS '完成时间';
COMMENT ON COLUMN audit_log.trace_id IS '请求 trace ID';

-- 索引: audit_log
-- 会话审计查询
CREATE INDEX IF NOT EXISTS idx_audit_log_conversation ON audit_log (conversation_id, started_at DESC);
-- 类型审计查询
CREATE INDEX IF NOT EXISTS idx_audit_log_type ON audit_log (audit_type, started_at DESC);
-- 链路追踪
CREATE INDEX IF NOT EXISTS idx_audit_log_trace_id ON audit_log (trace_id) WHERE trace_id IS NOT NULL;
-- Prompt 模板效果追踪
CREATE INDEX IF NOT EXISTS idx_audit_log_system_prompt_id ON audit_log (system_prompt_id) WHERE system_prompt_id IS NOT NULL;

-- ------------------------------------------------------------
-- 表: dynamic_resource_revision  [模块: shared]
-- 说明: 动态资源不可变 revision 快照，覆盖 KBD/SOP/Tool/Skill/Prompt/Collection Profile/Collector
-- 用途: 发布或启用动态资源时生成运行时快照，Agent 执行时按 revision 审计，避免管理表被编辑后历史执行不可追溯
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS dynamic_resource_revision (
    id serial NOT NULL,
    resource_type varchar(32) NOT NULL,
    resource_name varchar(128) NOT NULL,
    version varchar(64) NOT NULL DEFAULT '1.0',
    revision integer NOT NULL,
    status varchar(16) NOT NULL DEFAULT 'published',
    content_json jsonb NOT NULL DEFAULT '{}'::jsonb,
    contract_json jsonb NOT NULL DEFAULT '{}'::jsonb,
    dependency_json jsonb NOT NULL DEFAULT '[]'::jsonb,
    checksum varchar(128) NOT NULL,
    trace_id varchar(64),
    created_at timestamptz NOT NULL DEFAULT now(),
    published_at timestamptz,
    CONSTRAINT dynamic_resource_revision_pkey PRIMARY KEY (id),
    CONSTRAINT uq_dynamic_resource_revision UNIQUE (resource_type, resource_name, revision),
    CONSTRAINT uq_dynamic_resource_checksum UNIQUE (resource_type, resource_name, checksum)
);

COMMENT ON TABLE dynamic_resource_revision IS '动态资源不可变 revision 快照表 — KBD/SOP/Tool/Skill/Prompt/Collection Profile/Collector 共享运行时版本模型';
COMMENT ON COLUMN dynamic_resource_revision.resource_type IS '资源类型：kbd/sop/tool/skill/prompt/prompt_slot/collection_profile/collector';
COMMENT ON COLUMN dynamic_resource_revision.resource_name IS '资源唯一名称，如 tool_name、skill_name、prompt name、sop id';
COMMENT ON COLUMN dynamic_resource_revision.revision IS '同一资源内单调递增 revision';
COMMENT ON COLUMN dynamic_resource_revision.content_json IS '资源内容快照，来自业务事实源表';
COMMENT ON COLUMN dynamic_resource_revision.contract_json IS '资源契约快照，如参数 schema、占位符、权限边界';
COMMENT ON COLUMN dynamic_resource_revision.dependency_json IS '资源依赖图，如 SOP 变量引用 Skill、Skill allowed_tools 引用 Tool';
COMMENT ON COLUMN dynamic_resource_revision.checksum IS 'version/status/content/contract/dependency 的稳定哈希，用于避免重复发布相同 revision';
COMMENT ON COLUMN dynamic_resource_revision.trace_id IS '发布链路追踪 ID';

CREATE INDEX IF NOT EXISTS idx_dynamic_resource_revision_type_name ON dynamic_resource_revision (resource_type, resource_name);
CREATE INDEX IF NOT EXISTS idx_dynamic_resource_revision_trace_id ON dynamic_resource_revision (trace_id) WHERE trace_id IS NOT NULL;

-- ------------------------------------------------------------
-- 表: dynamic_resource_active  [模块: shared]
-- 说明: 动态资源当前激活 revision 指针
-- 用途: 运行时通过 resource_type + resource_name 找到当前 active revision，支持热生效和快速回滚
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS dynamic_resource_active (
    resource_type varchar(32) NOT NULL,
    resource_name varchar(128) NOT NULL,
    active_revision integer NOT NULL,
    checksum varchar(128) NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT now(),
    trace_id varchar(64),
    CONSTRAINT dynamic_resource_active_pkey PRIMARY KEY (resource_type, resource_name)
);

COMMENT ON TABLE dynamic_resource_active IS '动态资源 active 指针表 — 指向每个资源当前生效 revision';
COMMENT ON COLUMN dynamic_resource_active.active_revision IS '当前激活 revision，对应 dynamic_resource_revision.revision';
COMMENT ON COLUMN dynamic_resource_active.checksum IS '当前激活快照 checksum，用于运行时比对变化';
COMMENT ON COLUMN dynamic_resource_active.trace_id IS '最近一次切换 active 指针的链路追踪 ID';

CREATE INDEX IF NOT EXISTS idx_dynamic_resource_active_trace_id ON dynamic_resource_active (trace_id) WHERE trace_id IS NOT NULL;

-- ------------------------------------------------------------
-- 表: dynamic_resource_usage_audit  [模块: shared]
-- 说明: 动态资源使用审计表
-- 用途: 记录每轮 Agent 使用的 KBD/SOP/Tool/Skill/Prompt revision、输入输出摘要和执行状态
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS dynamic_resource_usage_audit (
    id serial NOT NULL,
    resource_type varchar(32) NOT NULL,
    resource_name varchar(128) NOT NULL,
    revision integer NOT NULL,
    consumer varchar(128) NOT NULL,
    conversation_id varchar(64),
    case_id varchar(64),
    trace_id varchar(64),
    exec_id varchar(64),
    input_hash varchar(128),
    output_hash varchar(128),
    status varchar(32) NOT NULL,
    error text,
    metadata_json jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT dynamic_resource_usage_audit_pkey PRIMARY KEY (id),
    CONSTRAINT dynamic_resource_usage_status_check CHECK ((status)::text = ANY ((ARRAY['retrieved'::character varying, 'success'::character varying, 'failed'::character varying])::text[]))
);

COMMENT ON TABLE dynamic_resource_usage_audit IS '动态资源使用审计表 — 追踪 Agent 每次使用的资源 revision';
COMMENT ON COLUMN dynamic_resource_usage_audit.consumer IS '资源消费者，如 agent-service.react_engine、agent-service.skill_runner';
COMMENT ON COLUMN dynamic_resource_usage_audit.input_hash IS '资源使用输入摘要哈希，避免审计表存储敏感明文';
COMMENT ON COLUMN dynamic_resource_usage_audit.output_hash IS '资源使用输出摘要哈希，避免审计表存储敏感明文';
COMMENT ON COLUMN dynamic_resource_usage_audit.metadata_json IS '附加审计元数据，如 exec_id、工具策略、变量名';

CREATE INDEX IF NOT EXISTS idx_dynamic_resource_usage_resource ON dynamic_resource_usage_audit (resource_type, resource_name, revision);
CREATE INDEX IF NOT EXISTS idx_dynamic_resource_usage_conversation ON dynamic_resource_usage_audit (conversation_id, created_at DESC) WHERE conversation_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_dynamic_resource_usage_case ON dynamic_resource_usage_audit (case_id, created_at DESC) WHERE case_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_dynamic_resource_usage_trace_id ON dynamic_resource_usage_audit (trace_id) WHERE trace_id IS NOT NULL;

-- ------------------------------------------------------------
-- 表: prompt_slot  [模块: conversation-service]
-- 说明: Prompt 编排槽位表
-- 用途: 代码引用逻辑 slot，slot 指向当前 active prompt name，实现 Prompt 编排热生效
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS prompt_slot (
    slot_name varchar(100) NOT NULL,
    active_prompt_name varchar(100) NOT NULL,
    expected_placeholders jsonb NOT NULL DEFAULT '[]'::jsonb,
    consumer varchar(128) NOT NULL DEFAULT 'agent-service',
    is_active boolean NOT NULL DEFAULT true,
    trace_id varchar(64),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT prompt_slot_pkey PRIMARY KEY (slot_name),
    CONSTRAINT fk_prompt_slot_active_prompt_name FOREIGN KEY (active_prompt_name) REFERENCES system_prompt (name) ON DELETE RESTRICT
);

COMMENT ON TABLE prompt_slot IS 'Prompt 编排槽位表 — 解耦代码中的逻辑槽位和具体 system_prompt.name';
COMMENT ON COLUMN prompt_slot.slot_name IS '逻辑槽位名，如 s1_sop_react_new';
COMMENT ON COLUMN prompt_slot.active_prompt_name IS '当前槽位指向的 system_prompt.name';
COMMENT ON COLUMN prompt_slot.expected_placeholders IS '槽位期望占位符列表，发布和加载时强校验';
COMMENT ON COLUMN prompt_slot.consumer IS '消费方，如 agent-service.triage_agent';
COMMENT ON COLUMN prompt_slot.trace_id IS '槽位变更链路追踪 ID';

CREATE INDEX IF NOT EXISTS idx_prompt_slot_active ON prompt_slot (is_active);
CREATE INDEX IF NOT EXISTS idx_prompt_slot_prompt_name ON prompt_slot (active_prompt_name);

-- ------------------------------------------------------------
-- 表: session  [模块: conversation-service]
-- 说明: 用户会话 Token 表 — 存储 SSE 长连接会话凭证，关联工单与用户
-- 用途: 用户打开工单时创建 session，SSE 连接建立时校验有效性；expires_at 控制超时
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS session (
    session_id uuid NOT NULL DEFAULT gen_random_uuid(),
    case_id varchar(20) NOT NULL,
    user_id uuid NOT NULL,
    metadata jsonb DEFAULT '{}'::jsonb,
    created_at timestamptz DEFAULT CURRENT_TIMESTAMP,
    expires_at timestamptz,
    trace_id varchar(64),
    CONSTRAINT fk_session_case_id FOREIGN KEY (case_id) REFERENCES "case" (case_id) ON DELETE CASCADE,
    -- D-005: 补全外键约束，防止孤儿 session 记录
    CONSTRAINT fk_session_user_id FOREIGN KEY (user_id) REFERENCES "user" (user_id) ON DELETE CASCADE,
    CONSTRAINT session_pkey PRIMARY KEY (session_id)
);

COMMENT ON TABLE session IS '用户会话 Token 表 — 存储 SSE 长连接会话凭证，关联工单与用户';
COMMENT ON COLUMN session.session_id IS '会话 Token 主键，全局唯一';
COMMENT ON COLUMN session.case_id IS '关联工单，ON DELETE CASCADE';
COMMENT ON COLUMN session.user_id IS '关联用户';
COMMENT ON COLUMN session.metadata IS '扩展字段';
COMMENT ON COLUMN session.created_at IS '会话创建时间';
COMMENT ON COLUMN session.expires_at IS '会话过期时间，NULL 表示不过期';
COMMENT ON COLUMN session.trace_id IS '创建会话的请求 trace ID';

-- 索引: session
-- 工单会话查询
CREATE INDEX IF NOT EXISTS idx_session_case_id ON session (case_id);
-- 用户会话查询
CREATE INDEX IF NOT EXISTS idx_session_user_id ON session (user_id);

-- ------------------------------------------------------------
-- 表: system_prompt  [模块: conversation-service]
-- 说明: System Instructions 模板表 — 存储 S0-S6 各诊断阶段的 Prompt 模板，支持版本管理和阶段级 A/B 测试
-- 用途: Prompt 版本化管理：每个阶段可维护多个版本，is_active=true 的版本被激活；audit_log 记录每次使用的 system_prompt.id，用于效果追踪和快速回滚
-- ------------------------------------------------------------
-- 表: tool_definition  [模块: conversation-service]
-- 说明: 工具定义表 — 保存 LLM 可读说明、示例和参数投影；QKV/QFK 的可执行语义以共享 Schema、Handler 和 Validator 为准
-- 用途: 通用 acli/SCP 工具可动态注入 Prompt；QKV/QFK 通过数据库投影改善可读性和专家维护体验，但不能仅靠热编辑数据库声明新增运行时能力
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS tool_definition (
    id serial NOT NULL,
    tool_name varchar(100) NOT NULL UNIQUE,
    display_name varchar(200),
    category varchar(50) NOT NULL,
    description text NOT NULL,
    usage_template text,
    parameters_schema jsonb NOT NULL DEFAULT '{}',
    examples jsonb,
    risk_level smallint NOT NULL DEFAULT 1,
    is_active boolean DEFAULT true,
    version varchar(20) DEFAULT '1.0',
    created_at timestamptz DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamptz DEFAULT CURRENT_TIMESTAMP,
    -- D-006: 工具风险等级约束：1=只读安全 / 2=需用户确认 / 3=高危
    CONSTRAINT chk_tool_definition_risk_level CHECK (risk_level >= 1 AND risk_level <= 3),
    -- D-007: 工具命名规范约束：snake_case，首字符小写字母，仅含小写字母/数字/下划线，
    --        长度 1-64，禁止点号(.)与大写字母。依据：tool_name 首要身份是 LLM function-calling
    --        的 name 字段，须满足 OpenAI/Anthropic/Gemini 字符集约束（与后端 TOOL_NAME_PATTERN、
    --        前端表单校验保持一致）。
    CONSTRAINT chk_tool_definition_tool_name_format CHECK (tool_name ~ '^[a-z][a-z0-9_]{0,63}$'),
    CONSTRAINT tool_definition_pkey PRIMARY KEY (id)
);

COMMENT ON TABLE tool_definition IS '工具定义表 — LLM 可读说明、示例和参数投影。acli/SCP 通用工具可直接注入 Prompt；QKV/QFK 的可执行语义必须同时存在于代码 Capability Descriptor、Agent Handler 和 Validator，数据库记录不能单独证明能力已部署';
COMMENT ON COLUMN tool_definition.id IS '工具定义主键，自增';
COMMENT ON COLUMN tool_definition.tool_name IS '工具唯一标识（如 acli_exec / bash_exec / get_active_alerts / qkv_alert / qfk_hardware），tool_result.tool_name 引用此字段；命名规范：snake_case，正则 ^[a-z][a-z0-9_]{0,63}$（禁止点号与大写，首字符小写字母）';
COMMENT ON COLUMN tool_definition.display_name IS '工具展示名（如''执行 acli 命令''），用于前端审计日志展示，比 tool_name 更易读';
COMMENT ON COLUMN tool_definition.category IS '工具类别：scp（SCP REST API）/ acli（HCI 节点执行）/ sop（SOP 导航）/ qkv（前端变量生产）/ qfk（后端确定性消费）';
COMMENT ON COLUMN tool_definition.description IS '可人工维护的工具功能描述，供 Prompt 和 Admin 展示；不得覆盖代码 Capability Descriptor 中的可执行边界';
COMMENT ON COLUMN tool_definition.usage_template IS '调用模板。acli 插件工具示例：''acli plugins vm_start vm_start''；通用工具为 NULL';
COMMENT ON COLUMN tool_definition.parameters_schema IS '参数 JSON Schema。通用工具用于 function calling；QKV/QFK 为代码共享 Schema 的可读投影，发布门禁和运行时始终以 shared schema + Handler/Validator 为准，防止热编辑造成契约漂移';
COMMENT ON COLUMN tool_definition.examples IS '调用示例数组。示例：[{"args": {"command": "acli --formatter json vm list", "reason": "检查虚拟机状态"}, "desc": "列出虚拟机"}]';
COMMENT ON COLUMN tool_definition.risk_level IS '风险等级静态默认值：1=只读查询（auto）/ 2=写操作需确认（confirm）/ 3=高危拦截（block）。注意：对 acli_exec/bash_exec 通用工具，运行时 RiskClassifier 根据命令内容动态判定并覆盖此值；对插件诊断/SCP/SOP 工具，此值为固定值（不动态覆盖）';
COMMENT ON COLUMN tool_definition.is_active IS '是否启用；is_active=false 的工具不会注入 Prompt 也不会被 AI 调用，用于临时下线某工具';
COMMENT ON COLUMN tool_definition.version IS '工具接口版本（对应 CLI 版本或 API path 中的日期版本如 20240725）';
COMMENT ON COLUMN tool_definition.created_at IS '创建时间';
COMMENT ON COLUMN tool_definition.updated_at IS '最后更新时间';

-- 索引: tool_definition
-- 按类别查活跃工具（Prompt 构建核心查询）
CREATE INDEX IF NOT EXISTS idx_tool_definition_category_active ON tool_definition (category, is_active);
-- 按故障域 + 风险等级过滤注入（Prompt 构建核心查询）
CREATE INDEX IF NOT EXISTS idx_tool_definition_category_risk ON tool_definition (category, risk_level);
-- 风险等级统计
CREATE INDEX IF NOT EXISTS idx_tool_definition_risk_level ON tool_definition (risk_level);

-- ------------------------------------------------------------
-- 表: skill_definition  [模块: conversation-service]
-- 说明: 技能定义表 — AI 技能/方法库，存储平台通用的、可复用的分析与判断技能（如硬盘厂商识别与寿命判断、内存状态分析等）
-- 用途: 解决 SOP / AI 在执行过程中需要调用复杂通用分析逻辑的问题：变量源声明为 `skill:skill_name`，由变量池引擎 (engine.py) 解析并执行对应的技能。
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS skill_definition (
    id serial NOT NULL,
    skill_name varchar(64) NOT NULL UNIQUE,
    description varchar(1024) NOT NULL,
    instructions_md text NOT NULL DEFAULT '',
    compatibility varchar(500),
    license varchar(100),
    allowed_tools text,
    metadata_json jsonb NOT NULL DEFAULT '{}',
    display_name varchar(200),
    is_active boolean DEFAULT true,
    assets_json jsonb NOT NULL DEFAULT '[]',
    references_json jsonb NOT NULL DEFAULT '[]',
    created_at timestamptz DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamptz DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT skill_definition_pkey PRIMARY KEY (id)
);

COMMENT ON TABLE skill_definition IS '技能定义表 — 遵循 Agent Skills Open Standard (agentskills.io)，以 Markdown 知识包形式存储领域专业知识和标准操作流程。静态配置表，无 trace_id 字段';
COMMENT ON COLUMN skill_definition.id IS '技能定义主键，自增';
COMMENT ON COLUMN skill_definition.skill_name IS 'Skill 唯一标识，kebab-case，对应标准 name 字段。SOP 变量源引用格式：skill:skill-name';
COMMENT ON COLUMN skill_definition.description IS '供 Agent 发现阶段使用（~100 tokens），描述"做什么"和"何时触发"';
COMMENT ON COLUMN skill_definition.instructions_md IS 'SKILL.md 正文 Markdown，供 Agent 激活阶段加载';
COMMENT ON COLUMN skill_definition.compatibility IS '环境兼容性说明（可选），描述系统版本、工具依赖、网络权限等';
COMMENT ON COLUMN skill_definition.license IS '许可证（可选）';
COMMENT ON COLUMN skill_definition.allowed_tools IS '预批准工具列表，空格分隔（实验性字段）';
COMMENT ON COLUMN skill_definition.metadata_json IS '扩展元数据 key-value，建议包含 author、category、tags';
COMMENT ON COLUMN skill_definition.display_name IS '中文展示名，管理控制台使用（平台扩展字段）';
COMMENT ON COLUMN skill_definition.is_active IS '启用状态；false 时 Agent 不会激活此 Skill（平台扩展字段）';
COMMENT ON COLUMN skill_definition.assets_json IS '资源文件内联存储，模拟标准 assets/ 目录（平台扩展字段）';
COMMENT ON COLUMN skill_definition.references_json IS '参考文档内联存储，模拟标准 references/ 目录（平台扩展字段）';
COMMENT ON COLUMN skill_definition.created_at IS '创建时间';
COMMENT ON COLUMN skill_definition.updated_at IS '最后更新时间';

-- 索引: skill_definition
CREATE INDEX IF NOT EXISTS idx_skill_definition_active ON skill_definition (is_active);
CREATE INDEX IF NOT EXISTS idx_skill_definition_metadata ON skill_definition USING GIN (metadata_json);

-- ------------------------------------------------------------
-- 表: kb_category  [模块: kb-service]
-- 说明: 分类树表 — 全局分类枢纽（198 节点），意图识别锚点
-- 用途: 存储 198 个 HCI 故障分类，覆盖虚拟机/网络/存储/硬件/平台五个域。S0 意图识别阶段注入分类列表，引导 LLM 输出确认的故障分类
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS kb_category (
    id serial NOT NULL,
    parent_id integer,
    name varchar(100) NOT NULL,
    level smallint NOT NULL,
    keywords text[],
    source varchar(50) DEFAULT 'manual',
    version varchar(20) DEFAULT '1.0',
    created_at timestamptz DEFAULT CURRENT_TIMESTAMP,
    code varchar(64) UNIQUE,
    domain varchar(100),
    path_labels jsonb DEFAULT '[]'::jsonb,
    embedding vector(1536),
    hit_count integer DEFAULT 0,
    is_active boolean DEFAULT true,
    CONSTRAINT fk_kb_category_parent_id FOREIGN KEY (parent_id) REFERENCES kb_category (id) ON DELETE NO ACTION,
    CONSTRAINT kb_category_code_format CHECK (
        code IS NULL
        OR domain = '测试'
        OR code ~ '^[^-]+-L1$'
        OR code ~ '^[^-]+-[0-9]+$'
    ),
    CONSTRAINT kb_category_pkey PRIMARY KEY (id)
);

COMMENT ON TABLE kb_category IS '分类树表 — 全局分类枢纽（198 节点），意图识别锚点';
COMMENT ON COLUMN kb_category.id IS '分类主键，自增';
COMMENT ON COLUMN kb_category.parent_id IS '父分类 ID，自引用外键，L1 节点为 NULL';
COMMENT ON COLUMN kb_category.name IS '分类名称（如"虚拟机开机失败"），最长 100 字符；ORM 字段 String(100)，DB DDL VARCHAR(100)';
COMMENT ON COLUMN kb_category.level IS '层级：1=域节点（虚拟机/网络/存储/硬件/平台）/ 2=分组节点 / 3=叶节点 / 4=细分节点';
COMMENT ON COLUMN kb_category.keywords IS '关键词数组，用于关键词匹配（已废弃，改用语义匹配）';
COMMENT ON COLUMN kb_category.source IS '数据来源：manual（手动录入）/ baseline_yaml（YAML 导入）/ baseline_yaml_intermediate（YAML 导入中间节点）';
COMMENT ON COLUMN kb_category.version IS '数据版本';
COMMENT ON COLUMN kb_category.created_at IS '创建时间';
COMMENT ON COLUMN kb_category.code IS '分类编码（UNIQUE），解A 角色无关统一 ID 文法，唯一事实源 backend/shared/utils/category_code.py。域根固定为"{domain}-L1"（parent_id 恒 NULL、永不叶子）；其余所有节点（叶子与分组一视同仁）统一"{domain}-{3位序号}"（如"虚拟机-017"），每域共享一个序号空间。叶子/分组不由 code 决定，而由结构性 NOT EXISTS(parent_id) 判定。CHECK 约束 kb_category_code_format 强制 code 仅为 NULL、{domain}-L1 或 {domain}-{纯数字}（已废弃 {domain}-L{level}-{序号} 与 {domain}-L{level}-{名称}）；但针对 domain=测试 的合成/隔离分类（E2E 与集成测试脚手架，从不进入生产分类与 S0 路由）予以豁免。ORM 字段 String(32) 是历史 Bug，目标 VARCHAR(64)，迁移时需 ALTER';
COMMENT ON COLUMN kb_category.domain IS '一级技术域：虚拟机 / 网络 / 存储 / 硬件 / 平台';
COMMENT ON COLUMN kb_category.path_labels IS '完整路径数组，如 ["虚拟机", "虚拟机创建", "虚拟机创建失败"]';
COMMENT ON COLUMN kb_category.embedding IS '意图识别向量（1536 维），用于 S0 阶段语义匹配';
COMMENT ON COLUMN kb_category.hit_count IS '命中计数，S0 确认分类后 +1';
COMMENT ON COLUMN kb_category.is_active IS '是否启用，可用于禁用某些分类';

-- 索引: kb_category
-- 分类编码查询 —— 由表级 UNIQUE(code) 的唯一索引承担，无需额外普通索引
-- 父子关系查询
CREATE INDEX IF NOT EXISTS idx_kb_category_parent ON kb_category (parent_id);
-- 层级过滤
CREATE INDEX IF NOT EXISTS idx_kb_category_level ON kb_category (level);
-- 关键词检索
-- O-R03: idx_kb_category_keywords 已移除（keywords 字段已废弃，GIN 索引是纯写入开销）
-- keywords 字段本身保留用于历史数据兼容
-- D-002: 向量相似度检索索引（S0 意图识别阶段语义匹配）
-- IVFFlat lists=100：适合 ~200 个分类节点；当数据量超过 10000 时切换 HNSW
-- ⚠️  注意：IVFFlat 索引需在数据量 > 1000 行且执行 ANALYZE 后才能正常发挥效果。
--    全新部署建库后如数据量不足，查询会自动退化为顺序扫描（不影响正确性，仅影响性能）。
--    建议在批量导入知识库数据后执行：ANALYZE kb_category;
CREATE INDEX IF NOT EXISTS idx_kb_category_embedding ON kb_category
    USING ivfflat (embedding vector_cosine_ops) WITH (lists = 100);

-- kb_category 数据统计:
--   total: 235
--   by_level: {'L1': 5, 'L2': 138, 'L3': 89, 'L4': 3}
--   by_domain: {'虚拟机': 54, '网络': 23, '存储': 42, '硬件': 75, '平台': 41}

-- ------------------------------------------------------------
-- 表: kbd_review_owner  [模块: kb-service]
-- 说明: 发布审核责任人列表 — 维护可分配的审核责任人
-- 用途: 支持为 KBD 案例分配发布审核责任人，便于责任追踪和按责任人搜索
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS kbd_review_owner (
    id bigserial NOT NULL,
    name varchar(100) NOT NULL,
    email varchar(255),
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT kbd_review_owner_pkey PRIMARY KEY (id),
    CONSTRAINT uq_kbd_review_owner_email UNIQUE (email)
);

COMMENT ON TABLE kbd_review_owner IS '发布审核责任人列表';
COMMENT ON COLUMN kbd_review_owner.id IS '责任人主键，自增';
COMMENT ON COLUMN kbd_review_owner.name IS '责任人姓名';
COMMENT ON COLUMN kbd_review_owner.email IS '责任人邮箱（可选，唯一）';
COMMENT ON COLUMN kbd_review_owner.created_at IS '创建时间';
COMMENT ON COLUMN kbd_review_owner.updated_at IS '最后更新时间';

-- 索引: kbd_review_owner
CREATE INDEX IF NOT EXISTS idx_kbd_review_owner_name ON kbd_review_owner (name);

-- ------------------------------------------------------------
-- 表: kbd_entry  [模块: kb-service]
-- 说明: KBD 知识条目表 — KBD 知识条目（~600 字/条），整条 embedding，无分块
-- 用途: 存储从深信服支持案例导入的知识条目，全生命周期管理：生产 → 审核 → 消费 → 归档
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS kbd_entry (
    id bigserial NOT NULL,
    support_id varchar(20) NOT NULL UNIQUE,
    title text NOT NULL,
    -- 8 大标准章节（结构化存储，来源：data-pipeline Stage3 提取 + admin 人工编辑）
    -- 叙述字段：由 pipeline 从案例 HTML 自动提取，Markdown 格式
    problem_description text NOT NULL DEFAULT '',  -- 问题描述（必填）
    alert_info text NOT NULL DEFAULT '',           -- 告警信息（可选）
    steps_text text NOT NULL DEFAULT '',           -- 有效排查步骤（自然语言，pipeline 提取）
    root_cause text NOT NULL DEFAULT '',           -- 根因（必填）
    solution text NOT NULL DEFAULT '',             -- 解决方案（必填）
    operational_impact text NOT NULL DEFAULT '',   -- 操作影响范围（可选）
    is_temporary text NOT NULL DEFAULT '',         -- 是否是临时解决方案（可选）
    recommendations text NOT NULL DEFAULT '',      -- 建议与总结（可选）
    -- 关键信号集合（producer/consumer 信号，agent 执行与判定；默认[]，抽取阶段/审核期填充，占位符 {{VAR}} 大写）
    -- 格式：[{"signal_category": "frontend"|"backend", "produces": [{"name": "HOST", ...}], "requires": [...], ...}]
    -- 注：旧 steps_json（扁平工具步骤）已彻底移除（ADR-1 / 迁移 20260714000000），signals_json 为唯一字段
    signals_json jsonb NOT NULL DEFAULT '[]'::jsonb,
    -- ── 根因信号（与 signals_json 完全解耦的第二条抽取轨）─────────────────────
    -- 单对象 v1 契约：{schema_version, role:"root_cause", match_type:"executable|text",
    --   signal_text, acquire, match, distinctiveness, provenance, prompt_revision}
    -- 事实源：backend/kb-service/app/services/root_signal_extractor.py
    -- NULL = 尚未抽取；不入 kbd_revision payload（AI 派生元数据，同 ai_category_id 先例），
    -- 故 published 条目亦可回刷本列而不产生新版本、不影响发布盖章
    root_signal_json jsonb,
    -- 根因「拒绝候选」审计快照（与关键信号 signals_json.rejected_candidates 同构）：闭包不可通过的
    -- executable 根因候选不进 root_signal_json、也不自动降级 text（决策②），而是连同 reason/reason_code
    -- 落本列供审核 UI 逐条呈现、发布门禁判「未处理拒绝候选」、人工恢复/显式降级。NULL = 尚无拒绝记录。
    -- 不入 kbd_revision payload（AI 派生元数据，同 root_signal_json 先例）。
    root_signal_rejected_json jsonb,
    -- 图片视觉描述（pipeline Vision LLM 生成，结构化存储，独立于 content_md）
    -- 格式：[{"seq": 0, "section": "steps_text", "desc": "TYPE: 日志截图\n..."}]
    -- 章节字段中对应位置以 ![img:N] 占位符标记；rebuild_content_md() 展开为完整 【截图说明】 块
    images_json jsonb NOT NULL DEFAULT '[]'::jsonb,
    -- 渲染聚合（由 pipeline 生成或从章节字段重建，含截图说明等视觉信息）
    -- 供 LLM 上下文注入使用；rebuild_content_md() 会将章节字段的 ![img:N] 展开为 images_json 中的描述
    content_md text,
    content_raw text,
    metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
    category_id varchar(32),
    ai_category_id varchar(32),
    ai_category_conf double precision,
    ai_category_reason text,
    embedding vector(1536),
    embedding_model varchar(100),
    embedding_content_hash varchar(64),
    embedding_updated_at timestamptz,
    tsv tsvector,
    status varchar(20) NOT NULL DEFAULT 'draft',
    reviewer_id integer,
    reviewed_at timestamptz,
    review_note text,
    published_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    hit_count integer NOT NULL DEFAULT 0,
    -- 轻治理版本指针：历史 payload 存在 kbd_revision；本表继续作为主记录和兼容查询入口
    latest_proposal_revision_id bigint,
    working_revision_id bigint,
    lock_version integer NOT NULL DEFAULT 1,  -- P1-1 修复：从 1 开始，与 collection_profile_definition 等乐观锁一致
    -- 发布审核责任人（可空，关联 kbd_review_owner.id）
    review_owner_id bigint,
    -- 无法发布状态相关字段（status='unpublishable' 时填充）
    unpublishable_at timestamptz,
    unpublishable_by integer,
    unpublishable_reason text,
    CONSTRAINT fk_kbd_entry_category_id FOREIGN KEY (category_id) REFERENCES kb_category (code) ON DELETE NO ACTION,
    CONSTRAINT fk_kbd_entry_review_owner_id FOREIGN KEY (review_owner_id) REFERENCES kbd_review_owner(id) ON DELETE SET NULL,
    -- 根因信号 v2 顶层数组（不限条数；一 KBD 可有多条定位信号，不接受单对象/标量）
    CONSTRAINT ck_kbd_entry_root_signal_json CHECK (root_signal_json IS NULL OR jsonb_typeof(root_signal_json) = 'array'),
    CONSTRAINT ck_kbd_entry_root_signal_rejected_json CHECK (root_signal_rejected_json IS NULL OR jsonb_typeof(root_signal_rejected_json) = 'array'),
    CONSTRAINT kbd_entry_pkey PRIMARY KEY (id)
);

COMMENT ON TABLE kbd_entry IS 'KBD 知识条目表 — KBD 知识条目（~600 字/条），整条 embedding，无分块';
COMMENT ON COLUMN kbd_entry.id IS '知识条目主键，自增';
COMMENT ON COLUMN kbd_entry.support_id IS '深信服案例 ID（幂等键）';
COMMENT ON COLUMN kbd_entry.title IS '知识条目标题';
COMMENT ON COLUMN kbd_entry.problem_description IS '问题描述（8 大章节之一，pipeline 自动提取 Markdown，admin 可编辑）';
COMMENT ON COLUMN kbd_entry.alert_info IS '告警信息（8 大章节之一，pipeline 自动提取，admin 可编辑）';
COMMENT ON COLUMN kbd_entry.steps_text IS '有效排查步骤（自然语言 Markdown，pipeline 自动提取，admin 可编辑），供人阅读；agent 可执行/判定的结构化信息由 signals_json 承载';
COMMENT ON COLUMN kbd_entry.root_cause IS '根因（8 大章节之一，pipeline 自动提取 Markdown，admin 可编辑）';
COMMENT ON COLUMN kbd_entry.solution IS '解决方案（8 大章节之一，pipeline 自动提取 Markdown，admin 可编辑）';
COMMENT ON COLUMN kbd_entry.operational_impact IS '操作影响范围（8 大章节之一，admin 可编辑）';
COMMENT ON COLUMN kbd_entry.is_temporary IS '是否是临时解决方案（8 大章节之一，admin 可编辑）';
COMMENT ON COLUMN kbd_entry.recommendations IS '建议与总结（8 大章节之一，admin 可编辑）';
COMMENT ON COLUMN kbd_entry.signals_json IS 'KBD Signal v2 文档：producer/consumer、verification_contract、不可变 generation_metadata，以及 Expert 显式发布时写入的 publish_validation；占位符 {{VAR}} 大写。非空仅表示有信号，是否可执行仍由当前发布盖章与 Agent 编译共同判定';
COMMENT ON COLUMN kbd_entry.root_signal_json IS '根因信号 v2 顶层数组（结论侧定位信号集合，与关键信号 signals_json 完全解耦，不限条数）：每个元素 match_type=executable 携带 qfk_* 只读采集命令、=text 携带可溯源关键词；provenance.trace_tier 标主锚(root_cause)/兑底(content)，兑底强制 needs_review；distinctiveness 记录冲突度；NULL 表示尚未抽取';
COMMENT ON COLUMN kbd_entry.images_json IS '图片视觉描述（pipeline Vision LLM 生成）；格式：[{"seq": N, "section": "field_name", "desc": "..."}]；章节字段中以 ![img:N] 标记位置，rebuild_content_md() 展开为 > **【截图说明】** 块；独立存储确保 admin 编辑章节字段后视觉信息不丢失';
COMMENT ON COLUMN kbd_entry.content_md IS '聚合渲染 Markdown（含截图视觉描述）；由 pipeline 生成或 rebuild_content_md() 从章节字段+images_json 重建；供 LLM 上下文注入；embedding 不使用此字段（使用问题侧字段 title+problem_description+alert_info+root_cause）';
COMMENT ON COLUMN kbd_entry.content_raw IS '纯文本内容（剔除 Markdown 格式标记和图片占位符），专供 LLM 和 RAG 检索/Embedding 使用';
COMMENT ON COLUMN kbd_entry.metadata IS '扩展元数据（如案例类型、适用版本、标签等）';
COMMENT ON COLUMN kbd_entry.category_id IS '人工确认的分类编码，关联 kb_category.code';
COMMENT ON COLUMN kbd_entry.ai_category_id IS 'AI 分类建议编码';
COMMENT ON COLUMN kbd_entry.ai_category_conf IS 'AI 分类置信度（0-1）';
COMMENT ON COLUMN kbd_entry.ai_category_reason IS 'AI 分类理由';
COMMENT ON COLUMN kbd_entry.embedding IS '问题侧语义向量（1536 维），published 时生成；输入 = title + problem_description + alert_info + root_cause（不含 solution，避免答案侧污染向量空间）';
COMMENT ON COLUMN kbd_entry.embedding_model IS '生成 embedding 的模型名；为空的历史/不可信向量不得参与检索';
COMMENT ON COLUMN kbd_entry.embedding_content_hash IS '生成 embedding 时输入文本的 SHA-256，用于检测内容与向量是否一致';
COMMENT ON COLUMN kbd_entry.embedding_updated_at IS 'embedding 最后成功生成时间';
COMMENT ON COLUMN kbd_entry.tsv IS 'jieba 分词后的 PostgreSQL 全文检索向量，published 时生成';
COMMENT ON COLUMN kbd_entry.status IS '状态机：draft（草稿）/ published（已发布）/ archived（已归档）/ rejected（已拒绝）';
COMMENT ON COLUMN kbd_entry.reviewer_id IS '审核人 ID';
COMMENT ON COLUMN kbd_entry.reviewed_at IS '审核时间';
COMMENT ON COLUMN kbd_entry.review_note IS '审核备注';
COMMENT ON COLUMN kbd_entry.published_at IS '发布时间';
COMMENT ON COLUMN kbd_entry.created_at IS '创建时间';
COMMENT ON COLUMN kbd_entry.updated_at IS '最后更新时间';
COMMENT ON COLUMN kbd_entry.latest_proposal_revision_id IS '最新 LLM Proposal 的 kbd_revision.id；只作显式 head 指针，不代表已发布';
COMMENT ON COLUMN kbd_entry.working_revision_id IS '当前专家工作稿的 kbd_revision.id；保存工作稿不得切换 runtime active';
COMMENT ON COLUMN kbd_entry.lock_version IS '专家工作稿乐观锁版本；每次成功保存递增，避免并发覆盖';
COMMENT ON COLUMN kbd_entry.review_owner_id IS '发布审核责任人 ID，关联 kbd_review_owner.id';
COMMENT ON COLUMN kbd_entry.unpublishable_at IS '标记为无法发布的时间';
COMMENT ON COLUMN kbd_entry.unpublishable_by IS '标记为无法发布的操作人 ID';
COMMENT ON COLUMN kbd_entry.unpublishable_reason IS '无法发布的原因备注';

-- 索引: kbd_entry
-- 状态过滤
CREATE INDEX IF NOT EXISTS idx_kbd_entry_status ON kbd_entry (status);
-- 分类过滤（仅已发布）
CREATE INDEX IF NOT EXISTS idx_kbd_entry_category ON kbd_entry (category_id) WHERE status = 'published';
-- AI 分类建议查询
CREATE INDEX IF NOT EXISTS idx_kbd_entry_ai_category ON kbd_entry (ai_category_id);
-- 发布时间排序（仅已发布）
CREATE INDEX IF NOT EXISTS idx_kbd_entry_published ON kbd_entry (published_at DESC) WHERE status = 'published';
-- 发布审核责任人过滤
CREATE INDEX IF NOT EXISTS idx_kbd_entry_review_owner ON kbd_entry (review_owner_id);
-- 全文检索
CREATE INDEX IF NOT EXISTS idx_kbd_entry_tsv ON kbd_entry USING GIN (tsv);
-- signals_json 结构查询（InvestigationAgent 检索关键信号；部分索引仅含已发布且有信号的条目）
CREATE INDEX IF NOT EXISTS idx_kbd_entry_signals ON kbd_entry USING GIN (signals_json)
    WHERE status = 'published' AND signals_json != '[]'::jsonb;
-- 根因信号审核队列：v2 顶层数组，数组内「任一信号满足条件」的包含查询用 GIN(jsonb_path_ops)（仅已抽取条目建索引）
CREATE INDEX IF NOT EXISTS idx_kbd_entry_root_signal_gin ON kbd_entry USING GIN (root_signal_json jsonb_path_ops)
    WHERE root_signal_json IS NOT NULL;
-- images_json 结构查询（如查找含特定 section 图片的 KBD）
CREATE INDEX IF NOT EXISTS idx_kbd_entry_images_json ON kbd_entry USING GIN (images_json)
    WHERE images_json != '[]'::jsonb;
-- agent 可用条目快速过滤（signals_json 非空 + published，InvestigationAgent 专用索引）
CREATE INDEX IF NOT EXISTS idx_kbd_entry_agent_usable ON kbd_entry (category_id, published_at DESC)
    WHERE status = 'published' AND signals_json != '[]'::jsonb;
-- D-002: 向量相似度检索索引（知识库语义检索，仅已发布条目）
-- 部分索引：只对 status='published' 的条目建索引，减少写入/存储开销，与业务查询路径吻合。
-- ⚠️  同 kb_category：数据量不足 1000 时效果有限，建议批量导入后执行：ANALYZE kbd_entry;
CREATE INDEX IF NOT EXISTS idx_kbd_entry_embedding ON kbd_entry
    USING ivfflat (embedding vector_cosine_ops) WITH (lists = 100)
    WHERE status = 'published';

-- P2-2: 补全 updated_at 触发器（schema 注释中要求由触发器维护，但原先缺失）

COMMENT ON COLUMN kbd_entry.hit_count IS '命中计数：有多少个唯一 case_id 的 conversation.resolved_kbd_entry_id = 此条目。物化列，写入 conversation.resolved_kbd_entry_id 时原子 +1（case 级去重）。校验 SQL：SELECT COUNT(DISTINCT case_id) FROM conversation WHERE resolved_kbd_entry_id = id';

-- ------------------------------------------------------------
-- 表: kbd_batch_job  [模块: kb-service]
-- 说明: KBD 批量识图、分类和信号抽取任务
-- 用途: 持久化批量任务进度和汇总结果，页面刷新后仍可查询
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS kbd_batch_job (
    batch_id uuid NOT NULL DEFAULT gen_random_uuid(),
    job_type varchar(32) NOT NULL,
    status varchar(24) NOT NULL DEFAULT 'pending',
    requested_kbd_ids jsonb NOT NULL,
    request_json jsonb NOT NULL DEFAULT '{}'::jsonb,
    total_count integer NOT NULL,
    completed_count integer NOT NULL DEFAULT 0,
    succeeded_count integer NOT NULL DEFAULT 0,
    failed_count integer NOT NULL DEFAULT 0,
    interrupted_count integer NOT NULL DEFAULT 0,
    work_total_count integer NOT NULL DEFAULT 0,
    work_completed_count integer NOT NULL DEFAULT 0,
    work_failed_count integer NOT NULL DEFAULT 0,
    retry_of_batch_id uuid,
    trace_id varchar(64) NOT NULL,
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    started_at timestamptz,
    completed_at timestamptz,
    updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT kbd_batch_job_pkey PRIMARY KEY (batch_id),
    CONSTRAINT fk_kbd_batch_job_retry_of
        FOREIGN KEY (retry_of_batch_id) REFERENCES kbd_batch_job (batch_id) ON DELETE RESTRICT,
    CONSTRAINT uq_kbd_batch_job_retry_of UNIQUE (retry_of_batch_id),
    CONSTRAINT ck_kbd_batch_job_type
        CHECK (
            (job_type)::text = ANY (
                (ARRAY[
                    'reanalyze_images'::varchar,
                    'reclassify'::varchar,
                    'extract_signals'::varchar,
                    'extract_root_signal'::varchar,
                    'approve'::varchar,
                    'reject'::varchar,
                    'set_review_owner'::varchar,
                    'set_unpublishable'::varchar
                ])::text[]
            )
        ),
    CONSTRAINT ck_kbd_batch_job_status
        CHECK (
            (status)::text = ANY (
                (ARRAY[
                    'pending'::varchar,
                    'running'::varchar,
                    'completed'::varchar,
                    'partial_failed'::varchar,
                    'failed'::varchar,
                    'interrupted'::varchar
                ])::text[]
            )
        ),
    CONSTRAINT ck_kbd_batch_job_requested_ids CHECK (jsonb_typeof(requested_kbd_ids) = 'array'),
    CONSTRAINT ck_kbd_batch_job_request_json CHECK (jsonb_typeof(request_json) = 'object'),
    CONSTRAINT ck_kbd_batch_job_counts CHECK (
        total_count > 0
        AND completed_count >= 0
        AND succeeded_count >= 0
        AND failed_count >= 0
        AND interrupted_count >= 0
        AND completed_count = succeeded_count + failed_count + interrupted_count
        AND completed_count <= total_count
    ),
    CONSTRAINT ck_kbd_batch_job_work_counts CHECK (
        work_total_count >= 0
        AND work_completed_count >= 0
        AND work_failed_count >= 0
        AND work_completed_count <= work_total_count
        AND work_failed_count <= work_completed_count
    )
);

COMMENT ON TABLE kbd_batch_job IS 'KBD 后台批量任务；保存进度、汇总结果和链路标识，支持刷新后追踪';
COMMENT ON COLUMN kbd_batch_job.job_type IS '任务类型：reanalyze_images（重新识图）/reclassify（重新分类）/extract_signals（重新抽取关键信号）/extract_root_signal（回刷根因信号）/approve（审核通过）/reject（审核拒绝）';
COMMENT ON COLUMN kbd_batch_job.request_json IS '批量请求不可变快照；保存审核人、备注和提交时版本等恢复执行所需上下文';
COMMENT ON COLUMN kbd_batch_job.status IS '任务状态：pending/running/completed/partial_failed/failed/interrupted';
COMMENT ON COLUMN kbd_batch_job.interrupted_count IS '因服务或执行器中断而未完成、可重新提交的 KBD 数量';
COMMENT ON COLUMN kbd_batch_job.retry_of_batch_id IS '本批次重试来源；每个批次最多派生一个直接重试批次，后续失败可继续形成重试链';
COMMENT ON COLUMN kbd_batch_job.requested_kbd_ids IS '提交时的 KBD ID 有序快照，用于审计本次任务范围';
COMMENT ON COLUMN kbd_batch_job.work_total_count IS '细粒度工作总数；识图任务表示图片数，其他任务表示 KBD 数';
COMMENT ON COLUMN kbd_batch_job.work_completed_count IS '已完成的细粒度工作数，用于展示图片级实时进度';
COMMENT ON COLUMN kbd_batch_job.work_failed_count IS '失败的细粒度工作数';
COMMENT ON COLUMN kbd_batch_job.trace_id IS '提交批量任务时的 W3C 链路标识';

CREATE INDEX IF NOT EXISTS idx_kbd_batch_job_created
    ON kbd_batch_job (created_at DESC, batch_id DESC);
CREATE INDEX IF NOT EXISTS idx_kbd_batch_job_status
    ON kbd_batch_job (status, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_kbd_batch_job_trace_id
    ON kbd_batch_job (trace_id);
CREATE INDEX IF NOT EXISTS idx_kbd_batch_job_retry_of
    ON kbd_batch_job (retry_of_batch_id) WHERE retry_of_batch_id IS NOT NULL;

-- ------------------------------------------------------------
-- 表: kbd_batch_job_item  [模块: kb-service]
-- 说明: KBD 批量任务逐条执行结果
-- 用途: 展示每条 KBD 的成功状态或结构化失败原因，避免审核人员逐条打开确认
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS kbd_batch_job_item (
    item_id bigserial NOT NULL,
    batch_id uuid NOT NULL,
    kbd_id bigint NOT NULL,
    status varchar(16) NOT NULL DEFAULT 'pending',
    result_json jsonb NOT NULL DEFAULT '{}'::jsonb,
    error_json jsonb NOT NULL DEFAULT '{}'::jsonb,
    work_total_count integer NOT NULL DEFAULT 0,
    work_completed_count integer NOT NULL DEFAULT 0,
    work_failed_count integer NOT NULL DEFAULT 0,
    trace_id varchar(64) NOT NULL,
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    started_at timestamptz,
    completed_at timestamptz,
    updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT kbd_batch_job_item_pkey PRIMARY KEY (item_id),
    CONSTRAINT fk_kbd_batch_job_item_batch_id
        FOREIGN KEY (batch_id) REFERENCES kbd_batch_job (batch_id) ON DELETE CASCADE,
    CONSTRAINT fk_kbd_batch_job_item_kbd_id
        FOREIGN KEY (kbd_id) REFERENCES kbd_entry (id) ON DELETE RESTRICT,
    CONSTRAINT ck_kbd_batch_job_item_status
        CHECK (
            (status)::text = ANY (
                (ARRAY[
                    'pending'::varchar,
                    'running'::varchar,
                    'succeeded'::varchar,
                    'failed'::varchar,
                    'interrupted'::varchar
                ])::text[]
            )
        ),
    CONSTRAINT ck_kbd_batch_job_item_work_counts CHECK (
        work_total_count >= 0
        AND work_completed_count >= 0
        AND work_failed_count >= 0
        AND work_completed_count <= work_total_count
        AND work_failed_count <= work_completed_count
    ),
    CONSTRAINT uq_kbd_batch_job_item UNIQUE (batch_id, kbd_id)
);

COMMENT ON TABLE kbd_batch_job_item IS 'KBD 批量任务逐条结果；保留成功摘要、失败原因和执行时间';
COMMENT ON COLUMN kbd_batch_job_item.result_json IS '成功结果摘要，不保存图片原文等大体积内容';
COMMENT ON COLUMN kbd_batch_job_item.error_json IS '失败状态码与可展示原因，不保存密钥或敏感响应正文';
COMMENT ON COLUMN kbd_batch_job_item.work_total_count IS '该 KBD 的细粒度工作总数；识图任务表示图片数';
COMMENT ON COLUMN kbd_batch_job_item.work_completed_count IS '该 KBD 已完成的细粒度工作数';
COMMENT ON COLUMN kbd_batch_job_item.work_failed_count IS '该 KBD 失败的细粒度工作数';
COMMENT ON COLUMN kbd_batch_job_item.trace_id IS '继承所属批量任务的 W3C 链路标识';

CREATE INDEX IF NOT EXISTS idx_kbd_batch_job_item_batch_status
    ON kbd_batch_job_item (batch_id, status, item_id);
CREATE INDEX IF NOT EXISTS idx_kbd_batch_job_item_kbd
    ON kbd_batch_job_item (kbd_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_kbd_batch_job_item_trace_id
    ON kbd_batch_job_item (trace_id);

-- ------------------------------------------------------------
-- 表: kbd_revision  [模块: kb-service]
-- 说明: KBD Proposal/Expert 的最小不可变版本表
-- 用途: 保留多轮 LLM Proposal 与专家修改历史；运行时发布继续复用 dynamic_resource_revision/active
-- 设计: append-only；不承载审批流、Active 指针或 Capability Registry
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS kbd_revision (
    id bigserial NOT NULL,
    kbd_entry_id bigint NOT NULL,
    revision_no integer NOT NULL,
    revision_type varchar(16) NOT NULL,
    parent_revision_id bigint,
    baseline_proposal_revision_id bigint,
    payload_json jsonb NOT NULL,
    checksum varchar(64) NOT NULL,
    generation_metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
    validation_summary jsonb NOT NULL DEFAULT '{}'::jsonb,
    review_metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
    actor_id varchar(128),
    actor_type varchar(16) NOT NULL,
    trace_id varchar(64),
    created_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT kbd_revision_pkey PRIMARY KEY (id),
    CONSTRAINT fk_kbd_revision_kbd_entry_id FOREIGN KEY (kbd_entry_id) REFERENCES kbd_entry (id) ON DELETE RESTRICT,
    CONSTRAINT fk_kbd_revision_parent_revision_id FOREIGN KEY (parent_revision_id) REFERENCES kbd_revision (id) ON DELETE RESTRICT,
    CONSTRAINT fk_kbd_revision_baseline_proposal_revision_id FOREIGN KEY (baseline_proposal_revision_id) REFERENCES kbd_revision (id) ON DELETE RESTRICT,
    CONSTRAINT chk_kbd_revision_revision_no CHECK (revision_no > 0),
    CONSTRAINT chk_kbd_revision_type CHECK ((revision_type)::text = ANY ((ARRAY['proposal'::character varying, 'expert'::character varying])::text[])),
    CONSTRAINT chk_kbd_revision_actor_type CHECK ((actor_type)::text = ANY ((ARRAY['llm'::character varying, 'expert'::character varying, 'migration'::character varying, 'system'::character varying])::text[])),
    CONSTRAINT uq_kbd_revision_no UNIQUE (kbd_entry_id, revision_no)
);

COMMENT ON TABLE kbd_revision IS 'KBD Proposal/Expert append-only 版本；保存工作稿不影响 Agent active，发布继续使用 dynamic_resource_revision';
COMMENT ON COLUMN kbd_revision.kbd_entry_id IS '所属 KBD 主记录 ID';
COMMENT ON COLUMN kbd_revision.revision_no IS '同一 KBD 内单调递增版本号';
COMMENT ON COLUMN kbd_revision.revision_type IS 'proposal=LLM/迁移模型稿；expert=专家工作稿或确认稿';
COMMENT ON COLUMN kbd_revision.parent_revision_id IS '本版本直接基于的 Proposal/Expert revision';
COMMENT ON COLUMN kbd_revision.baseline_proposal_revision_id IS 'Expert Revision 明确审核的 Proposal 基线；统计和评估配对不得按 history 顺序猜测';
COMMENT ON COLUMN kbd_revision.payload_json IS '与 KBD 可审核字段同构的完整规范化快照';
COMMENT ON COLUMN kbd_revision.checksum IS 'payload_json 的稳定 SHA-256，用于幂等和差异定位';
COMMENT ON COLUMN kbd_revision.generation_metadata IS '模型、Prompt、配置、来源或迁移元数据；专家版本保留其基线生成信息';
COMMENT ON COLUMN kbd_revision.validation_summary IS '该 revision 最近一次确定性静态校验摘要，不代表业务 Expert Gold';
COMMENT ON COLUMN kbd_revision.review_metadata IS '专家修改原因、删除说明、审核身份状态与 Expert Gold 准备度；payload 差异仍以 parent_revision_id + payload_json 为准';
COMMENT ON COLUMN kbd_revision.actor_id IS '创建者身份；服务认证未提供用户身份时允许为空但必须诚实记录 actor_type';
COMMENT ON COLUMN kbd_revision.actor_type IS 'llm/expert/migration/system；不得用 engineering fixture 冒充 expert';
COMMENT ON COLUMN kbd_revision.trace_id IS '创建 revision 的 W3C trace 链路标识';

CREATE INDEX IF NOT EXISTS idx_kbd_revision_entry_created ON kbd_revision (kbd_entry_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_kbd_revision_parent ON kbd_revision (parent_revision_id) WHERE parent_revision_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_kbd_revision_baseline_proposal ON kbd_revision (baseline_proposal_revision_id) WHERE baseline_proposal_revision_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_kbd_revision_trace_id ON kbd_revision (trace_id) WHERE trace_id IS NOT NULL;

-- head 指针外键延后声明，避免 kbd_entry 与 kbd_revision 建表顺序形成循环依赖。
ALTER TABLE kbd_entry
    ADD CONSTRAINT fk_kbd_entry_latest_proposal_revision_id
    FOREIGN KEY (latest_proposal_revision_id) REFERENCES kbd_revision (id) ON DELETE SET NULL;
ALTER TABLE kbd_entry
    ADD CONSTRAINT fk_kbd_entry_working_revision_id
    FOREIGN KEY (working_revision_id) REFERENCES kbd_revision (id) ON DELETE SET NULL;

-- 建立 conversation.resolved_kbd_entry_id → kbd_entry.id 的外键约束（conversation 先于 kbd_entry 创建，延后添加）
ALTER TABLE conversation
    ADD CONSTRAINT fk_conversation_resolved_kbd_entry_id
    FOREIGN KEY (resolved_kbd_entry_id) REFERENCES kbd_entry (id) ON DELETE SET NULL;

-- kbd_entry 状态流转:
--   draft → published: 审核通过
--   draft → rejected: 审核拒绝
--   published → archived: 归档

-- ------------------------------------------------------------
-- 表: kbd_image  [模块: kb-service]
-- 说明: KBD 原始图片表 - 存储 data-pipeline 抓取的原始图片二进制，供 kb-service 在线重算识图
-- 用途: 解耦 kb-service 对 data-pipeline 本地文件系统的依赖，支持 admin-ui 在线触发"重新识图"
-- 设计: 图片压缩后存入 bytea（~200KB/张）；ON DELETE CASCADE 跟随 kbd_entry 删除
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS kbd_image (
    id serial NOT NULL,
    kbd_entry_id bigint NOT NULL,
    seq int NOT NULL,
    image_data bytea NOT NULL,
    mime_type varchar(50),
    width int,
    height int,
    created_at timestamptz DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT kbd_image_pkey PRIMARY KEY (id),
    CONSTRAINT fk_kbd_image_kbd_entry_id FOREIGN KEY (kbd_entry_id) REFERENCES kbd_entry (id) ON DELETE CASCADE,
    CONSTRAINT kbd_image_kbd_entry_id_seq_key UNIQUE (kbd_entry_id, seq)
);

COMMENT ON TABLE kbd_image IS 'KBD 原始图片表 - 供 kb-service 在线重算识图，data-pipeline 抓取时入库';
COMMENT ON COLUMN kbd_image.id IS '图片主键，自增';
COMMENT ON COLUMN kbd_image.kbd_entry_id IS '关联的 KBD 条目 ID（FK -> kbd_entry.id）';
COMMENT ON COLUMN kbd_image.seq IS '图片序号（与 kbd_entry.images_json 中的 seq 对应）';
COMMENT ON COLUMN kbd_image.image_data IS '原始图片二进制（压缩后存入，复用 data-pipeline 的 _compress_image_if_needed 逻辑）';
COMMENT ON COLUMN kbd_image.mime_type IS '图片 MIME 类型（如 image/png、image/jpeg）';
COMMENT ON COLUMN kbd_image.width IS '图片宽度（像素）';
COMMENT ON COLUMN kbd_image.height IS '图片高度（像素）';
COMMENT ON COLUMN kbd_image.created_at IS '创建时间';

-- 索引: kbd_image
CREATE INDEX IF NOT EXISTS idx_kbd_image_kbd_entry_id ON kbd_image (kbd_entry_id);

-- ------------------------------------------------------------
-- 表: sop_document  [模块: kb-service]
-- 说明: SOP 文档表 — SOP 排障手册文档存储，完整 Markdown + tree_json 决策树（合并自原 sop_tree 表）
-- 用途: 存储 SOP 排障手册文档（~20,000 字/个）；content_md 供 LLM 注入，tree_json 供 Agent 决策树遍历
-- 设计: sop_chunk（分块 RAG）为死代码已废弃；sop_tree 1:1 合入本表（参照 kbd_entry.signals_json 模式）
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS sop_document (
    id serial NOT NULL,
    source_id varchar(100) UNIQUE,
    category_id varchar(32),
    title varchar(500),
    content_md text,
    docx_hash varchar(64),
    status varchar(20) DEFAULT 'draft',
    reviewer_id integer,
    reviewed_at timestamptz,
    review_note text,
    published_at timestamptz,
    created_at timestamptz DEFAULT now(),
    updated_at timestamptz DEFAULT now(),
    hit_count integer NOT NULL DEFAULT 0,
    -- 决策树字段（原 sop_tree 表，1:1 关系，approve 时写入，NULL = 未生成）
    tree_json               jsonb,
    tree_schema_version     varchar(20)      DEFAULT 'sop-tree-v1',
    tree_leaf_count         integer          NOT NULL DEFAULT 0,
    tree_validation_status  varchar(20),
    tree_validation_issues  jsonb,
    tree_generator_version  varchar(50)      DEFAULT 'sop-parser-v1',
    -- 变量定义字段（T-AGT-24：approve 时自动解析生成）
    variable_schema          jsonb            DEFAULT '[]'::jsonb,
    -- 已应用的变量包引用，形如 [{"pack":"hci_common_vt_diag","version":1}]
    -- 仅用于漂移检测与批量同步；运行时只读 variable_schema（展开后的扁平数组）
    applied_packs            jsonb            NOT NULL DEFAULT '[]'::jsonb,
    -- 关键信号集合（跨文档通用，与 kbd_entry.signals_json 同构；抽取阶段填充；占位符 {{VAR}} 大写）
    signals_json             jsonb            NOT NULL DEFAULT '[]'::jsonb,
    CONSTRAINT fk_sop_document_category_id FOREIGN KEY (category_id) REFERENCES kb_category (code) ON DELETE NO ACTION,
    CONSTRAINT sop_document_pkey PRIMARY KEY (id)
);

CREATE INDEX IF NOT EXISTS idx_sop_document_applied_packs ON sop_document USING GIN (applied_packs);

COMMENT ON COLUMN sop_document.applied_packs IS '已应用的变量包引用列表，形如 [{"pack":"hci_common_vt_diag","version":1}]';

-- SOP 变量包：可被多个 SOP 复用的命名变量集合
-- 目的：消灭「同一份通用变量被复制粘贴到多个 SOP、改一处漏两处」的漂移缺陷。
-- 包展开后仍写回 sop_document.variable_schema，运行时只读扁平数组，不感知包的存在。
CREATE TABLE IF NOT EXISTS sop_variable_pack (
    id serial NOT NULL,
    pack_name varchar(64) NOT NULL UNIQUE,
    version integer NOT NULL DEFAULT 1,
    description text NOT NULL DEFAULT '',
    variables jsonb NOT NULL DEFAULT '[]'::jsonb,
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT chk_sop_variable_pack_variables_array CHECK (jsonb_typeof(variables) = 'array'),
    CONSTRAINT sop_variable_pack_pkey PRIMARY KEY (id)
);

COMMENT ON TABLE sop_variable_pack IS 'SOP 变量包：可被多个 SOP 复用的命名变量集合';
COMMENT ON COLUMN sop_variable_pack.variables IS '变量定义数组，结构与 sop_document.variable_schema 一致';

COMMENT ON TABLE sop_document IS 'SOP 文档表 — SOP 排障手册文档存储，完整 Markdown + tree_json 决策树（sop_tree 1:1 合入）';
COMMENT ON COLUMN sop_document.id IS '文档主键，自增';
COMMENT ON COLUMN sop_document.source_id IS '来源标识（如 sop-vm-start-failure），幂等键';
COMMENT ON COLUMN sop_document.category_id IS '关联分类编码，用于 S1+ 阶段按 category_id 直接查 SOP';
COMMENT ON COLUMN sop_document.title IS '文档标题';
COMMENT ON COLUMN sop_document.content_md IS '完整 SOP Markdown 内容';
COMMENT ON COLUMN sop_document.docx_hash IS '原文档哈希，用于幂等去重';
COMMENT ON COLUMN sop_document.status IS '状态：draft / published / archived';
COMMENT ON COLUMN sop_document.reviewer_id IS '审核人 ID';
COMMENT ON COLUMN sop_document.reviewed_at IS '审核时间';
COMMENT ON COLUMN sop_document.review_note IS '审核备注';
COMMENT ON COLUMN sop_document.published_at IS '发布时间';
COMMENT ON COLUMN sop_document.created_at IS '创建时间';
COMMENT ON COLUMN sop_document.updated_at IS '最后更新时间';
COMMENT ON COLUMN sop_document.hit_count IS '命中计数：有多少个唯一 case_id 的 conversation.sop_document_id = 此文档。物化列，写入 conversation.sop_document_id 时原子 +1（case 级去重）。校验 SQL：SELECT COUNT(DISTINCT case_id) FROM conversation WHERE sop_document_id = id';
COMMENT ON COLUMN sop_document.tree_json IS 'SOPNode 根节点完整 JSON（含所有子树）；NULL = 决策树尚未生成（draft 或解析失败）';
COMMENT ON COLUMN sop_document.tree_schema_version IS '树结构 schema 版本（如 sop-tree-v1）';
COMMENT ON COLUMN sop_document.tree_leaf_count IS '叶节点（案例节点）数量';
COMMENT ON COLUMN sop_document.tree_validation_status IS 'valid=完全合规; warnings=有警告但已入库; error=解析失败; NULL=未生成';
COMMENT ON COLUMN sop_document.tree_validation_issues IS 'ValidationIssue 列表 JSON（warnings/errors）';
COMMENT ON COLUMN sop_document.tree_generator_version IS '解析器版本，用于判断是否需要重新解析';
COMMENT ON COLUMN sop_document.signals_json IS '关键信号集合（跨文档通用，与 kbd_entry.signals_json 同构；默认[]，抽取阶段/审核期填充；占位符 {{VAR}} 大写）';

-- 建立 conversation.sop_document_id → sop_document.id 的外键约束（conversation 先于 sop_document 创建，延后添加）
ALTER TABLE conversation
    ADD CONSTRAINT fk_conversation_sop_document_id
    FOREIGN KEY (sop_document_id) REFERENCES sop_document (id) ON DELETE SET NULL;

-- 索引: sop_document
-- P2-2: 补全 updated_at 触发器（字段有 updated_at 但原先无触发器）
-- 分类统计查询索引：支持 WHERE category_id = ? AND status = 'published'
-- 使用部分索引减少索引体积（仅索引 published 状态）
CREATE INDEX IF NOT EXISTS idx_sop_document_category_published ON sop_document (category_id) WHERE status = 'published';
-- GIN 索引：支持 tree_json @> '{"name": "..."}' 等 JSONB 条件检索
CREATE INDEX IF NOT EXISTS idx_sop_document_tree_json ON sop_document USING GIN (tree_json) WHERE tree_json IS NOT NULL;
-- signals_json 结构查询（部分索引仅含已发布且有信号的条目，与 kbd_entry.idx_kbd_entry_signals 同构）
CREATE INDEX IF NOT EXISTS idx_sop_signals ON sop_document USING GIN (signals_json)
    WHERE status = 'published' AND signals_json != '[]'::jsonb;


-- ------------------------------------------------------------
-- 表: sop_execution  [模块: agent-service]
-- 说明: SOP 执行状态表 — SOP 执行引擎状态持久化，存储 Agent 执行 SOP 决策树的运行状态
-- 用途: S1 阶段命中 SOP 后创建执行实例，Agent 按决策树遍历执行，状态持久化支持断线重连和跨 Pod 恢复
-- 设计: conversation_id 唯一约束（1 个 conversation 只能有 1 个活跃 SOP 执行实例）
-- 版本: v7.1 新增（2026-05-26）
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS sop_execution (
    id uuid NOT NULL DEFAULT gen_random_uuid(),
    conversation_id uuid NOT NULL,
    sop_document_id integer NOT NULL,
    sop_revision integer,
    current_node_id varchar(64) NOT NULL,
    status varchar(16) NOT NULL DEFAULT 'active',
    context_variables jsonb NOT NULL DEFAULT '{}'::jsonb,
    completed_steps jsonb NOT NULL DEFAULT '[]'::jsonb,
    pending_variable_name varchar(64) DEFAULT NULL,
    execution_log jsonb NOT NULL DEFAULT '[]'::jsonb,
    trace_id varchar(64),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT fk_sop_execution_conversation
        FOREIGN KEY (conversation_id) REFERENCES conversation (conversation_id) ON DELETE CASCADE,
    CONSTRAINT fk_sop_execution_sop_document
        FOREIGN KEY (sop_document_id) REFERENCES sop_document (id),
    CONSTRAINT uq_sop_execution_conversation
        UNIQUE (conversation_id),
    CONSTRAINT chk_sop_execution_status
        CHECK ((status)::text = ANY ((ARRAY['active'::character varying, 'completed'::character varying, 'interrupted'::character varying, 'aborted'::character varying])::text[])),
    CONSTRAINT sop_execution_pkey PRIMARY KEY (id)
);

COMMENT ON TABLE sop_execution IS 'SOP 执行状态表 — SOP 执行引擎状态持久化，存储 Agent 执行 SOP 决策树的运行状态';
COMMENT ON COLUMN sop_execution.id IS '执行实例主键，UUID 格式';
COMMENT ON COLUMN sop_execution.conversation_id IS '关联会话，ON DELETE CASCADE；唯一约束确保一个 conversation 只有一个活跃执行实例';
COMMENT ON COLUMN sop_execution.sop_document_id IS '关联 SOP 文档 ID，FK → sop_document.id';
COMMENT ON COLUMN sop_execution.sop_revision IS '创建执行实例时绑定的 SOP 动态资源 revision，防止执行过程中 SOP 被编辑导致语义漂移';
COMMENT ON COLUMN sop_execution.current_node_id IS '当前决策树节点 ID（对应 tree_json 中的节点标识）';
COMMENT ON COLUMN sop_execution.status IS '执行状态：active（执行中）/ completed（已完成）/ interrupted（中断等待变量）/ aborted（已中止）';
COMMENT ON COLUMN sop_execution.context_variables IS '执行上下文变量池，JSONB 格式；存储决策树遍历过程中收集的环境变量、用户输入等';
COMMENT ON COLUMN sop_execution.completed_steps IS '已完成步骤列表，JSONB 数组格式；按执行顺序记录已通过的节点';
COMMENT ON COLUMN sop_execution.pending_variable_name IS '待收集变量名；interrupted 状态时记录需要用户输入的变量名，收到变量后恢复执行';
COMMENT ON COLUMN sop_execution.execution_log IS '执行日志，JSONB 数组格式；记录每步决策的详情（节点 ID、决策结果、时间戳）';
COMMENT ON COLUMN sop_execution.trace_id IS '创建执行实例的请求 trace ID（W3C traceparent）';
COMMENT ON COLUMN sop_execution.created_at IS '执行实例创建时间（S1 阶段命中 SOP 时）';
COMMENT ON COLUMN sop_execution.updated_at IS '最后更新时间（节点推进/状态变更时），触发器自动维护';

-- 索引: sop_execution
-- SOP 文档维度统计（按文档查执行实例）
CREATE INDEX IF NOT EXISTS idx_sop_execution_sop_document_id ON sop_execution (sop_document_id);
-- 活跃执行实例快速过滤（Agent 重连恢复）
CREATE INDEX IF NOT EXISTS idx_sop_execution_active ON sop_execution (status) WHERE status = 'active';


-- ------------------------------------------------------------
-- 表: terminal_operation  [模块: case-service]
-- 说明: 终端操作录制表 — 记录 SSH 终端的命令输入和输出回显，用于排障复盘和审计
-- 用途: 工程师通过 SSH 终端执行诊断命令时，前端拦截输入/输出并写入此表；后续在 custom-ui/admin-ui 回放操作序列
-- 归属分析: case_id 必填，生命周期依赖工单，与 diagnostic_item 同构（诊断过程的"行动"证据），归属工单模块
-- 版本: v7.0 新增（2026-04-25）
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS terminal_operation (
    id serial NOT NULL,
    case_id varchar(32) NOT NULL,
    conversation_id uuid,
    session_id varchar(64),
    seq_number integer NOT NULL,
    direction varchar(10) NOT NULL,
    command text,
    content text NOT NULL,
    content_clean text,
    exit_code integer,
    diagnostic_stage varchar(10),
    created_at timestamptz DEFAULT CURRENT_TIMESTAMP,
    trace_id varchar(64),
    CONSTRAINT terminal_operation_pkey PRIMARY KEY (id)
);

COMMENT ON TABLE terminal_operation IS '终端操作录制表 — 记录 SSH 终端的命令输入和输出回显，用于排障复盘和审计';
COMMENT ON COLUMN terminal_operation.id IS '主键，自增';
COMMENT ON COLUMN terminal_operation.case_id IS '工单 ID，关联 case 表（非外键，工单可能跨服务）';
COMMENT ON COLUMN terminal_operation.conversation_id IS '会话 ID，可选关联，用于追溯对话上下文';
COMMENT ON COLUMN terminal_operation.session_id IS 'SSH session ID，关联 api-gateway 的终端会话';
COMMENT ON COLUMN terminal_operation.seq_number IS '操作序号，同一工单内递增，用于回放时排序';
COMMENT ON COLUMN terminal_operation.direction IS '操作方向枚举：input（用户输入）/ output（命令回显）';
COMMENT ON COLUMN terminal_operation.command IS '输入命令文本（仅 input 类型有值），用于快速展示';
COMMENT ON COLUMN terminal_operation.content IS '原始内容（含 ANSI 转义码），用于回放时 xterm.js 渲染';
COMMENT ON COLUMN terminal_operation.content_clean IS '剥离 ANSI 转义码的纯文本，用于关键词搜索';
COMMENT ON COLUMN terminal_operation.exit_code IS '命令退出码（仅 output 类型有值），0=成功，非0=失败';
COMMENT ON COLUMN terminal_operation.diagnostic_stage IS '诊断阶段（S0-S6），可选，用于阶段过滤';
COMMENT ON COLUMN terminal_operation.created_at IS '操作时间，精确到毫秒';
COMMENT ON COLUMN terminal_operation.trace_id IS '请求追踪 ID（W3C traceparent），用于问题溯源';

-- 索引: terminal_operation
-- 按工单+序号查询（回放主查询）
CREATE INDEX IF NOT EXISTS idx_terminal_operation_case_seq ON terminal_operation (case_id, seq_number);
-- 按工单+时间查询（时间范围过滤）
CREATE INDEX IF NOT EXISTS idx_terminal_operation_case_time ON terminal_operation (case_id, created_at);
-- 全文搜索（关键词检索）
CREATE INDEX IF NOT EXISTS idx_terminal_operation_content_search ON terminal_operation USING GIN (to_tsvector('simple', content_clean));

-- ------------------------------------------------------------
-- 表: bridge_execution_logs  [模块: terminal_bridge]
-- 说明: terminal_bridge 结构化执行日志回采表 — 统一收集 SSH 会话生命周期与命令执行结果，
--       关联工单与端到端 trace，供可观测性分析与工单复盘（OBS-TERMINAL-BRIDGE-001）
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS bridge_execution_logs (
    id             bigserial PRIMARY KEY,
    case_id        varchar(32),
    trace_id       varchar(64),
    custom_ui      varchar(255),
    user_id        varchar(64),
    node_ip        varchar(64),
    level          varchar(16) NOT NULL DEFAULT 'INFO',
    event          varchar(64),
    message        text,
    extra          jsonb,
    created_at     timestamptz DEFAULT CURRENT_TIMESTAMP,
    exec_id        varchar(64),
    command        text,
    exit_code      integer,
    duration_ms    bigint,
    stdout_len     integer,
    stderr_len     integer,
    output_preview text,
    success        boolean,
    error_type     varchar(50)
    ,event_id       uuid
    ,bridge_instance_id varchar(128)
    ,seq            bigint
    ,event_time     timestamptz
    ,observed_time  timestamptz DEFAULT CURRENT_TIMESTAMP
    ,span_id        varchar(16)
    ,trace_flags    varchar(2)
    ,conversation_id uuid
    ,tool_call_id   varchar(128)
    ,service_name   varchar(128)
    ,service_version varchar(64)
    ,deployment_environment varchar(32)
    ,command_sha256 varchar(64)
    ,stdout_sha256 varchar(64)
    ,stderr_sha256 varchar(64)
    ,stdout_truncated boolean
    ,stderr_truncated boolean
    ,artifact_id uuid
);

COMMENT ON TABLE bridge_execution_logs IS 'terminal_bridge 结构化执行日志回采表 — 统一收集 SSH 会话生命周期与命令执行结果，关联工单与端到端 trace';
COMMENT ON COLUMN bridge_execution_logs.case_id IS '工单 ID，关联 case 表（非外键，工单可能跨服务）';
COMMENT ON COLUMN bridge_execution_logs.trace_id IS '端到端链路 ID（Custom-UI → Bridge → Agent 统一），用于问题溯源';
COMMENT ON COLUMN bridge_execution_logs.custom_ui IS '来源 Custom-UI 标识（按连接 Origin 自动归属，如 hci.local / acli.sangfor.com.cn:4443）';
COMMENT ON COLUMN bridge_execution_logs.user_id IS '触发回采的用户会话 ID（真实 Session 鉴权提取），用于审计';
COMMENT ON COLUMN bridge_execution_logs.node_ip IS '目标节点 IP（多节点路由）';
COMMENT ON COLUMN bridge_execution_logs.level IS '日志级别：INFO / WARNING / ERROR';
COMMENT ON COLUMN bridge_execution_logs.event IS '结构化事件名（如 ssh.connected / exec.start / exec.done / exec.session_missing）';
COMMENT ON COLUMN bridge_execution_logs.extra IS '附加结构化上下文（key / timeout 等）';
COMMENT ON COLUMN bridge_execution_logs.exec_id IS '命令执行 ID（用于去重和关联 exec.start/exec.done）';
COMMENT ON COLUMN bridge_execution_logs.command IS '执行的命令（完整命令）';
COMMENT ON COLUMN bridge_execution_logs.exit_code IS '命令退出码（0=成功，非0=失败，-1=异常）';
COMMENT ON COLUMN bridge_execution_logs.duration_ms IS '命令执行耗时（毫秒）';
COMMENT ON COLUMN bridge_execution_logs.stdout_len IS '标准输出长度（字节）';
COMMENT ON COLUMN bridge_execution_logs.stderr_len IS '标准错误长度（字节）';
COMMENT ON COLUMN bridge_execution_logs.output_preview IS '输出预览（截断到 500 字符）';
COMMENT ON COLUMN bridge_execution_logs.success IS '是否成功（exit_code=0 为成功）';
COMMENT ON COLUMN bridge_execution_logs.error_type IS '错误类型分类（session_creation_failed / command_start_failed / timeout 等）';

CREATE INDEX IF NOT EXISTS idx_bridge_execution_logs_case_time ON bridge_execution_logs (case_id, created_at);
CREATE INDEX IF NOT EXISTS idx_bridge_execution_logs_trace ON bridge_execution_logs (trace_id);
CREATE INDEX IF NOT EXISTS idx_bridge_execution_logs_custom_ui ON bridge_execution_logs (custom_ui);
CREATE INDEX IF NOT EXISTS idx_bridge_execution_logs_exec_id ON bridge_execution_logs (exec_id);
CREATE INDEX IF NOT EXISTS idx_bridge_execution_logs_success ON bridge_execution_logs (success) WHERE success IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_bridge_execution_logs_error_type ON bridge_execution_logs (error_type) WHERE error_type IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_bridge_execution_logs_duration ON bridge_execution_logs (duration_ms) WHERE duration_ms IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_bridge_execution_logs_event_id ON bridge_execution_logs (event_id) WHERE event_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_bridge_execution_logs_instance_seq ON bridge_execution_logs (bridge_instance_id, seq) WHERE bridge_instance_id IS NOT NULL AND seq IS NOT NULL;

-- ------------------------------------------------------------
-- 表: bridge_execution_artifacts  [模块: conversation-service]
-- 说明: Bridge 命令执行的受控完整输出，普通日志和 Langfuse 仅保存摘要与引用。
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS bridge_execution_artifacts (
    artifact_id uuid PRIMARY KEY,
    exec_id varchar(64) NOT NULL UNIQUE,
    case_id varchar(32),
    conversation_id uuid,
    tool_name varchar(100),
    trace_id varchar(64),
    node_ip varchar(64),
    container varchar(128),
    command_redacted text,
    stdout text,
    stderr text,
    exit_code integer,
    stdout_bytes bigint NOT NULL DEFAULT 0,
    stderr_bytes bigint NOT NULL DEFAULT 0,
    stdout_sha256 varchar(64),
    stderr_sha256 varchar(64),
    stdout_truncated boolean NOT NULL DEFAULT false,
    stderr_truncated boolean NOT NULL DEFAULT false,
    duration_ms bigint,
    timed_out boolean NOT NULL DEFAULT false,
    cancelled boolean NOT NULL DEFAULT false,
    status varchar(32) NOT NULL,
    error_type varchar(64),
    access_classification varchar(32) NOT NULL DEFAULT 'restricted',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    expires_at timestamptz
);
CREATE INDEX IF NOT EXISTS idx_bridge_artifacts_trace_id ON bridge_execution_artifacts (trace_id) WHERE trace_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_bridge_artifacts_case_created ON bridge_execution_artifacts (case_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_bridge_artifacts_expires_at ON bridge_execution_artifacts (expires_at) WHERE expires_at IS NOT NULL;

-- ------------------------------------------------------------
-- 表: vm_console_capture  [模块: conversation-service]
-- 说明: 虚拟机控制台截图（qkv_vm_console）不可变记录。设计文档 §10.1：
--       覆盖目标验证快照、基线/重截图制品、质量指标、唤醒决定与确认人、
--       视觉结构化结果、状态机与错误码；审计事件以 append-only 方式另记。
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS vm_console_capture (
    capture_id uuid PRIMARY KEY,
    tenant_id varchar(64),
    case_id varchar(32) NOT NULL,
    diagnosis_run_id varchar(64),
    conversation_id uuid,
    signal_id varchar(128),
    -- online=terminal_bridge 受控通道；offline=签名 Go 采集器证据包
    mode varchar(16) NOT NULL DEFAULT 'online',
    host_node_id varchar(128) NOT NULL,
    vm_id varchar(32) NOT NULL,
    -- Inventory 目标验证快照（节点标识、VMID 归属、验证时间与版本）
    target_verification jsonb NOT NULL DEFAULT '{}'::jsonb,
    source_kbd_id varchar(64),
    source_kbd_revision varchar(64),
    tool_catalog_revision varchar(128),
    adapter_version varchar(64),
    -- 状态机（§5.4）：created → inventory_verified → baseline_capturing →
    -- baseline_captured → quality_checked → baseline_uploaded/bundle_* →
    -- vision_analyzing → completed；唤醒分支 wake_confirmation_pending →
    -- wake_declined | waking → recapturing；任意阶段 → failed/expired/cancelled
    status varchar(32) NOT NULL DEFAULT 'created',
    error_code varchar(64),
    error_summary text,
    baseline_artifact_id uuid,
    recapture_artifact_id uuid,
    -- 最终有效制品（基线或重截图之一）
    effective_artifact_id uuid,
    -- 近黑质量指标与算法修订版本（near-black-vN）
    quality_metrics jsonb NOT NULL DEFAULT '{}'::jsonb,
    -- wake_decision 五值：not_needed/confirmed/declined/non_interactive/timed_out
    wake_state varchar(32) NOT NULL DEFAULT 'not_needed',
    wake_token_hash varchar(64),
    wake_confirmed_by varchar(128),
    wake_confirmed_at timestamptz,
    wake_executed_at timestamptz,
    wake_result varchar(32),
    -- 视觉结构化观察（VmConsoleObservation 固定 Schema）
    vision_result jsonb,
    vision_model_revision varchar(64),
    vision_prompt_revision varchar(64),
    vision_vocabulary_revision varchar(64),
    vision_confidence numeric(4,3),
    trace_id varchar(64) NOT NULL,
    exec_id varchar(64),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    completed_at timestamptz,
    expires_at timestamptz,
    CONSTRAINT ck_vm_console_capture_mode
        CHECK ((mode)::text = ANY ((ARRAY['online'::varchar, 'offline'::varchar])::text[])),
    CONSTRAINT ck_vm_console_capture_wake_state CHECK (
        (wake_state)::text = ANY (
            (ARRAY['not_needed'::varchar, 'confirmation_pending'::varchar, 'confirmed'::varchar,
                   'declined'::varchar, 'non_interactive'::varchar, 'timed_out'::varchar,
                   'failed'::varchar])::text[]
        )
    ),
    -- 每个 case_id + vm_id + diagnosis_run_id 最多一次截图会话（含最多一次唤醒）
    CONSTRAINT uq_vmc_one_wake_per_run UNIQUE (case_id, vm_id, diagnosis_run_id)
);

COMMENT ON TABLE vm_console_capture IS '虚拟机控制台截图（qkv_vm_console）不可变记录：目标验证、制品、质量指标、唤醒决定、视觉结果与状态机';
COMMENT ON COLUMN vm_console_capture.capture_id IS '服务端生成的截图会话 UUID，不使用 VMID 作为文件名';
COMMENT ON COLUMN vm_console_capture.target_verification IS 'Inventory 校验快照；执行前必须验证 HOST 归属与 VMID 精确匹配';
COMMENT ON COLUMN vm_console_capture.wake_token_hash IS '一次性唤醒确认令牌的 SHA-256；消费后置 NULL 防重放';
COMMENT ON COLUMN vm_console_capture.trace_id IS 'W3C Trace ID（全链路追踪）';

CREATE INDEX IF NOT EXISTS idx_vm_console_capture_case ON vm_console_capture (case_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_vm_console_capture_trace_id ON vm_console_capture (trace_id);
CREATE INDEX IF NOT EXISTS idx_vm_console_capture_status ON vm_console_capture (status);
CREATE INDEX IF NOT EXISTS idx_vm_console_capture_expires_at ON vm_console_capture (expires_at) WHERE expires_at IS NOT NULL;

-- ------------------------------------------------------------
-- 表: vm_console_capture_artifact  [模块: conversation-service]
-- 说明: 控制台截图二进制制品登记（原始 PPM 与派生 PNG）。原图不写入
--       Langfuse；访问须鉴权并记审计。
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS vm_console_capture_artifact (
    artifact_id uuid PRIMARY KEY,
    capture_id uuid NOT NULL REFERENCES vm_console_capture (capture_id) ON DELETE CASCADE,
    -- ppm=宿主机原始截图；png=平台侧隔离派生件
    kind varchar(8) NOT NULL,
    sha256 varchar(64) NOT NULL,
    media_type varchar(64) NOT NULL,
    size_bytes bigint NOT NULL,
    width integer,
    height integer,
    -- 对象存储引用（租户隔离、静态加密、短时签名访问）
    storage_ref text NOT NULL,
    sensitivity varchar(32) NOT NULL DEFAULT 'confidential',
    -- online=Bridge 直传；offline_bundle=验包后自证据包提取
    source varchar(16) NOT NULL DEFAULT 'online',
    bundle_id uuid,
    trace_id varchar(64) NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    expires_at timestamptz,
    -- 原图读取审计（§6.2：查看原图必须单独记审计）
    last_read_at timestamptz,
    last_read_by varchar(128),
    CONSTRAINT ck_vm_console_artifact_kind CHECK ((kind)::text = ANY ((ARRAY['ppm'::varchar, 'png'::varchar])::text[])),
    CONSTRAINT ck_vm_console_artifact_source
        CHECK ((source)::text = ANY ((ARRAY['online'::varchar, 'offline_bundle'::varchar])::text[]))
);

COMMENT ON TABLE vm_console_capture_artifact IS '控制台截图制品登记：SHA-256、媒体类型、存储引用与敏感级别；查看原图必须单独记审计';

CREATE INDEX IF NOT EXISTS idx_vm_console_artifact_capture ON vm_console_capture_artifact (capture_id);
CREATE INDEX IF NOT EXISTS idx_vm_console_artifact_sha256 ON vm_console_capture_artifact (sha256);

-- ------------------------------------------------------------
-- 表: vm_console_audit_event  [模块: conversation-service]
-- 说明: 控制台截图 append-only 审计事件流（设计文档 §10.1）：
--       请求/目标校验/基线截图/上传/质量判定/确认请求/确认拒绝/唤醒/重截/
--       识图/查看制品/删除过期各节点留痕；detail 只存哈希与元数据，禁原图。
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS vm_console_audit_event (
    event_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    capture_id uuid REFERENCES vm_console_capture (capture_id) ON DELETE CASCADE,
    tenant_id varchar(64),
    case_id varchar(32),
    conversation_id uuid,
    mode varchar(16) NOT NULL DEFAULT 'online',
    event_type varchar(48) NOT NULL,
    actor varchar(128),
    detail jsonb NOT NULL DEFAULT '{}'::jsonb,
    trace_id varchar(64),
    created_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT ck_vm_console_audit_event_type CHECK (
        (event_type)::text = ANY (
            (ARRAY['requested'::varchar, 'target_verified'::varchar, 'target_rejected'::varchar,
                   'baseline_capturing'::varchar, 'baseline_captured'::varchar, 'upload_completed'::varchar,
                   'quality_checked'::varchar, 'wake_confirm_requested'::varchar, 'wake_confirmed'::varchar,
                   'wake_declined'::varchar, 'wake_timed_out'::varchar, 'waking'::varchar,
                   'recaptured'::varchar, 'vision_completed'::varchar, 'artifact_read'::varchar,
                   'failed'::varchar, 'deleted'::varchar, 'expired'::varchar])::text[]
        )
    ),
    CONSTRAINT ck_vm_console_audit_mode
        CHECK ((mode)::text = ANY ((ARRAY['online'::varchar, 'offline'::varchar])::text[]))
);

COMMENT ON TABLE vm_console_audit_event IS '虚拟机控制台截图 append-only 审计事件流；只追加不更新，detail 禁止原图字节';

CREATE INDEX IF NOT EXISTS idx_vm_console_audit_capture ON vm_console_audit_event (capture_id, created_at);
CREATE INDEX IF NOT EXISTS idx_vm_console_audit_case ON vm_console_audit_event (case_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_vm_console_audit_type ON vm_console_audit_event (event_type);

-- ------------------------------------------------------------
-- 表: effect_verification  [模块: conversation-service]
-- 说明: 效果验证（qkv_effect，条件型效果验证生产者）会话记录。设计文档 §10.1：
--       冻结期望快照、三态判定（achieved/not_achieved/inconclusive）、复核调度
--       锚点与状态机。next_check_at 是调度持久化锚点，进程重启后恢复扫描。
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS effect_verification (
    verification_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id varchar(64),
    case_id varchar(32) NOT NULL,
    conversation_id uuid,
    diagnosis_run_id varchar(64),
    signal_id varchar(128),
    -- remediation_verify=修复后复核（默认）；symptom_confirm=S1 症状确认
    usage varchar(32) NOT NULL DEFAULT 'remediation_verify',
    -- 被复核动作的关联键（工具执行 exec_id）
    action_exec_id varchar(64),
    source_kbd_id varchar(64),
    source_kbd_revision varchar(64),
    tool_catalog_revision varchar(128),
    -- 编译期冻结的期望锚点（观测通道 + 封闭 matcher + 时序窗口）；只读回放
    expectation_snapshot jsonb NOT NULL,
    -- 目标变量解析快照（HOST 等）与验证时间
    target_verification jsonb NOT NULL DEFAULT '{}'::jsonb,
    -- 状态机（设计文档 §5.4）：created → expectation_resolved → settle_pending →
    -- observing → verdict_* | recheck_scheduled → … → window_expired →
    -- verdict_inconclusive；任意阶段 → failed/cancelled
    status varchar(32) NOT NULL DEFAULT 'created',
    -- 三态判定词表（effect-verdict-v1）
    verdict varchar(32),
    verdict_vocabulary_revision varchar(64) NOT NULL DEFAULT 'effect-verdict-v1',
    recheck_count integer NOT NULL DEFAULT 0,
    -- 复核调度持久化锚点
    next_check_at timestamptz,
    error_code varchar(64),
    error_summary text,
    trace_id varchar(64) NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    completed_at timestamptz,
    CONSTRAINT ck_effect_verification_usage CHECK (
        (usage)::text = ANY ((ARRAY['remediation_verify'::varchar, 'symptom_confirm'::varchar])::text[])
    ),
    CONSTRAINT ck_effect_verification_verdict CHECK (
        verdict IS NULL
        OR (verdict)::text = ANY ((ARRAY['achieved'::varchar, 'not_achieved'::varchar, 'inconclusive'::varchar])::text[])
    )
);

COMMENT ON TABLE effect_verification IS '效果验证（qkv_effect）会话记录：冻结期望快照、三态判定、复核调度锚点与状态机';
COMMENT ON COLUMN effect_verification.expectation_snapshot IS '编译期冻结的期望锚点；运行时只读回放，禁止随 KBD 修订篡改';
COMMENT ON COLUMN effect_verification.next_check_at IS '复核调度持久化锚点；进程重启后由 lifespan 扫描恢复';
COMMENT ON COLUMN effect_verification.trace_id IS 'W3C Trace ID（全链路追踪）';

CREATE INDEX IF NOT EXISTS idx_effect_verification_case ON effect_verification (case_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_effect_verification_conversation ON effect_verification (conversation_id);
CREATE INDEX IF NOT EXISTS idx_effect_verification_schedule
    ON effect_verification (next_check_at)
    WHERE (status)::text <> ALL (
        (ARRAY['verdict_achieved'::varchar, 'verdict_not_achieved'::varchar, 'verdict_inconclusive'::varchar, 'failed'::varchar, 'cancelled'::varchar])::text[]
    );
CREATE INDEX IF NOT EXISTS idx_effect_verification_trace_id ON effect_verification (trace_id);

-- ------------------------------------------------------------
-- 表: effect_verification_check  [模块: conversation-service]
-- 说明: 效果验证每次观测判定记录（append-only 时间线）。观测失败、负证据不足、
--       窗口耗尽不能被压缩为同一种“验证失败”。
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS effect_verification_check (
    check_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    verification_id uuid NOT NULL REFERENCES effect_verification (verification_id) ON DELETE CASCADE,
    check_seq integer NOT NULL,
    checked_at timestamptz NOT NULL DEFAULT now(),
    -- scheduler=复核调度触发；manual=人工复核
    trigger_source varchar(16) NOT NULL DEFAULT 'scheduler',
    -- valid=观测有效；error=观测失败/通道不可用；insufficient=负证据观测域有效性不足
    observation_status varchar(32) NOT NULL,
    observation_summary text,
    -- 受控观测输出的 SHA-256 指纹；用于跨次进展判断，不保存额外原始内容。
    observation_fingerprint varchar(64),
    -- baseline=首个快照；in_progress=输出变化；stalled=超过停滞窗口无变化；inconclusive=无法形成进展判断。
    progress_state varchar(32),
    -- evaluate_matcher 的人类可读证据串（期望/命中/最终判定）
    matcher_evidence text,
    check_verdict varchar(32),
    error_code varchar(64),
    trace_id varchar(64),
    CONSTRAINT uq_effect_check_seq UNIQUE (verification_id, check_seq),
    CONSTRAINT ck_effect_check_trigger CHECK (
        (trigger_source)::text = ANY ((ARRAY['scheduler'::varchar, 'manual'::varchar])::text[])
    ),
    CONSTRAINT ck_effect_check_observation CHECK (
        (observation_status)::text = ANY ((ARRAY['valid'::varchar, 'error'::varchar, 'insufficient'::varchar])::text[])
    ),
    CONSTRAINT ck_effect_check_progress_state CHECK (
        progress_state IS NULL
        OR (progress_state)::text = ANY ((ARRAY['baseline'::varchar, 'in_progress'::varchar, 'stalled'::varchar, 'inconclusive'::varchar, 'achieved'::varchar])::text[])
    ),
    CONSTRAINT ck_effect_check_verdict CHECK (
        check_verdict IS NULL
        OR (check_verdict)::text = ANY ((ARRAY['achieved'::varchar, 'not_achieved'::varchar, 'inconclusive'::varchar])::text[])
    )
);

COMMENT ON TABLE effect_verification_check IS '效果验证每次观测判定记录（append-only 时间线）；与 effect_verification 一对多';
COMMENT ON COLUMN effect_verification_check.observation_fingerprint IS '受控观测输出 SHA-256；用于跨次进展比较';
COMMENT ON COLUMN effect_verification_check.progress_state IS 'baseline/in_progress/stalled/inconclusive/achieved';

-- (verification_id, check_seq) 查询由 uq_effect_check_seq 唯一索引承担，不再重复建普通索引

-- ------------------------------------------------------------
-- 表: fact  [模块: agent-service]
-- 说明: 事实表 — 存储大模型诊断推理过程中采集到的客观事实数据 (T4-3)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS fact (
    id varchar(36) NOT NULL,
    case_id varchar(20) NOT NULL,
    fact_type varchar(50) NOT NULL,
    key varchar(100) NOT NULL,
    source varchar(50) NOT NULL,
    raw_ref text,
    normalized_value jsonb NOT NULL,
    confidence numeric(4,3) NOT NULL DEFAULT 1.000,
    freshness varchar(30) NOT NULL DEFAULT 'unknown',
    conflict boolean NOT NULL DEFAULT false,
    collected_at timestamptz,
    trace_id varchar(64),
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fact_pkey PRIMARY KEY (id),
    -- P0-3 修复：添加 case 外键约束，防止证据链孤岛（工单删除时级联清理事实）
    CONSTRAINT fk_fact_case_id FOREIGN KEY (case_id) REFERENCES "case" (case_id) ON DELETE CASCADE
);

COMMENT ON TABLE fact IS '事实表 — 存储大模型诊断推理过程中采集到的客观事实数据 (T4-3)';
COMMENT ON COLUMN fact.id IS '事实主键 UUID 字符串';
COMMENT ON COLUMN fact.case_id IS '关联工单 ID';
COMMENT ON COLUMN fact.fact_type IS '事实类型';
COMMENT ON COLUMN fact.key IS '事实键名';
COMMENT ON COLUMN fact.source IS '事实数据来源';
COMMENT ON COLUMN fact.raw_ref IS '原始引用 ID';
COMMENT ON COLUMN fact.normalized_value IS '标准化 JSON 数据';
COMMENT ON COLUMN fact.confidence IS '置信度';
COMMENT ON COLUMN fact.freshness IS '时效性';
COMMENT ON COLUMN fact.conflict IS '是否存在冲突';
COMMENT ON COLUMN fact.collected_at IS '数据实际采集时间';
COMMENT ON COLUMN fact.trace_id IS '链路追踪 ID';
COMMENT ON COLUMN fact.created_at IS '记录创建时间';

CREATE INDEX IF NOT EXISTS idx_fact_case_id ON fact (case_id);
CREATE INDEX IF NOT EXISTS idx_fact_fact_type ON fact (fact_type);
CREATE INDEX IF NOT EXISTS idx_fact_key ON fact (key);
CREATE INDEX IF NOT EXISTS idx_fact_trace_id ON fact (trace_id);

-- ------------------------------------------------------------
-- 表: claim_evidence_link  [模块: agent-service]
-- 说明: 结论与事实证据链关联表 — 关联大模型生成的诊断断言与事实 (T4-3)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS claim_evidence_link (
    id varchar(36) NOT NULL,
    case_id varchar(20) NOT NULL,
    claim_id varchar(50) NOT NULL,
    fact_id varchar(36) NOT NULL,
    relation varchar(30) NOT NULL,
    confidence numeric(4,3) NOT NULL DEFAULT 1.000,
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_claim_evidence_link_fact_id FOREIGN KEY (fact_id) REFERENCES fact (id) ON DELETE CASCADE,
    -- P0-4 修复：添加 case 外键约束，防止证据链悬空（工单删除时级联清理）
    CONSTRAINT fk_claim_evidence_link_case_id FOREIGN KEY (case_id) REFERENCES "case" (case_id) ON DELETE CASCADE,
    CONSTRAINT claim_evidence_link_pkey PRIMARY KEY (id)
);

COMMENT ON TABLE claim_evidence_link IS '结论与事实证据链关联表 — 关联大模型生成的诊断断言与事实 (T4-3)';
COMMENT ON COLUMN claim_evidence_link.id IS '关联主键 UUID 字符串';
COMMENT ON COLUMN claim_evidence_link.case_id IS '关联工单 ID';
COMMENT ON COLUMN claim_evidence_link.claim_id IS '断言/结论 ID';
COMMENT ON COLUMN claim_evidence_link.fact_id IS '关联事实 ID';
COMMENT ON COLUMN claim_evidence_link.relation IS '关联关系: supporting/contradicting';
COMMENT ON COLUMN claim_evidence_link.confidence IS '相关置信度';
COMMENT ON COLUMN claim_evidence_link.created_at IS '记录创建时间';

CREATE INDEX IF NOT EXISTS idx_claim_evidence_link_case_id ON claim_evidence_link (case_id);
CREATE INDEX IF NOT EXISTS idx_claim_evidence_link_claim_id ON claim_evidence_link (claim_id);
CREATE INDEX IF NOT EXISTS idx_claim_evidence_link_fact_id ON claim_evidence_link (fact_id);

-- ------------------------------------------------------------
-- 表: migration_history  [模块: db-migrate]
-- 说明: 数据迁移历史表 — 记录版本化数据迁移的执行历史，确保幂等性和可追溯性
-- 用途: migration-runner.sh 在执行数据迁移前检查此表，避免重复执行
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS migration_history (
    version VARCHAR(100) PRIMARY KEY,
    checksum VARCHAR(64) NOT NULL,
    description VARCHAR(255),
    executed_at TIMESTAMPTZ DEFAULT NOW(),
    execution_time_ms INTEGER
);

COMMENT ON TABLE migration_history IS '数据迁移历史表 — 记录版本化数据迁移的执行历史，确保幂等性和可追溯性';
COMMENT ON COLUMN migration_history.version IS '迁移版本号（如 001、002），主键，确保每个版本只执行一次';
COMMENT ON COLUMN migration_history.checksum IS '迁移文件内容的 SHA256 校验和，用于检测篡改';
COMMENT ON COLUMN migration_history.description IS '迁移描述（从文件名解析）';
COMMENT ON COLUMN migration_history.executed_at IS '执行时间戳';

-- ------------------------------------------------------------
-- KBD 与仿真资产统一版本治理（Package/Verification）
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS kbd_package (
    package_id uuid NOT NULL DEFAULT gen_random_uuid(),
    support_id varchar(20) NOT NULL UNIQUE,
    working_snapshot_digest varchar(71),
    active_release_id integer,
    workspace_version bigint NOT NULL DEFAULT 1,
    status varchar(20) NOT NULL DEFAULT 'draft_editing',
    trace_id varchar(64) NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT kbd_package_pkey PRIMARY KEY (package_id),
    CONSTRAINT kbd_package_status_check CHECK (
        status::text = ANY (ARRAY['draft_editing'::varchar, 'published'::varchar]::text[])
    ),
    CONSTRAINT kbd_package_workspace_version_check CHECK (workspace_version > 0)
);

CREATE TABLE IF NOT EXISTS verification_asset (
    asset_id uuid NOT NULL DEFAULT gen_random_uuid(),
    asset_digest varchar(71) NOT NULL UNIQUE,
    support_id varchar(20) NOT NULL,
    signal_id varchar(128) NOT NULL,
    processing_index integer NOT NULL,
    dataset_id varchar(128) NOT NULL,
    input_digest varchar(71) NOT NULL,
    deterministic_input jsonb NOT NULL DEFAULT '{}'::jsonb,
    ai_input jsonb NOT NULL DEFAULT '{}'::jsonb,
    raw_response_hash varchar(128),
    output_json jsonb NOT NULL DEFAULT '{}'::jsonb,
    evidence_json jsonb NOT NULL DEFAULT '{}'::jsonb,
    downstream_result jsonb NOT NULL DEFAULT '{}'::jsonb,
    model varchar(128) NOT NULL,
    prompt_revision varchar(128) NOT NULL,
    contract_version varchar(128) NOT NULL,
    run_id varchar(128),
    trace_id varchar(64) NOT NULL,
    result_status varchar(20) NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT verification_asset_pkey PRIMARY KEY (asset_id),
    CONSTRAINT verification_asset_digest_format CHECK (asset_digest ~ '^sha256:[0-9a-f]{64}$'),
    CONSTRAINT verification_asset_input_digest_format CHECK (input_digest ~ '^sha256:[0-9a-f]{64}$'),
    CONSTRAINT verification_asset_processing_index_check CHECK (processing_index >= 0),
    CONSTRAINT verification_asset_status_check CHECK (
        result_status::text = ANY (
            ARRAY['pass'::varchar, 'fail'::varchar, 'inconclusive'::varchar]::text[]
        )
    )
);

CREATE TABLE IF NOT EXISTS package_snapshot (
    package_snapshot_id uuid NOT NULL DEFAULT gen_random_uuid(),
    package_snapshot_digest varchar(71) NOT NULL UNIQUE,
    support_id varchar(20) NOT NULL,
    parent_snapshot_digest varchar(71),
    knowledge_snapshot_digest varchar(71) NOT NULL,
    signal_spec_digest varchar(71) NOT NULL,
    simulation_spec_digest varchar(71) NOT NULL,
    verification_assets jsonb NOT NULL DEFAULT '[]'::jsonb,
    prompt_revision varchar(128) NOT NULL,
    tool_contract_revision varchar(128) NOT NULL,
    policy_revision varchar(128) NOT NULL,
    compiler_revision varchar(128) NOT NULL,
    manifest_json jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_by varchar(128) NOT NULL,
    trace_id varchar(64) NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT package_snapshot_pkey PRIMARY KEY (package_snapshot_id),
    CONSTRAINT package_snapshot_digest_format CHECK (package_snapshot_digest ~ '^sha256:[0-9a-f]{64}$'),
    CONSTRAINT package_snapshot_component_digest_format CHECK (
        knowledge_snapshot_digest ~ '^sha256:[0-9a-f]{64}$'
        AND signal_spec_digest ~ '^sha256:[0-9a-f]{64}$'
        AND simulation_spec_digest ~ '^sha256:[0-9a-f]{64}$'
    ),
    CONSTRAINT package_snapshot_parent_fk FOREIGN KEY (parent_snapshot_digest)
        REFERENCES package_snapshot(package_snapshot_digest) ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS idx_verification_asset_support_signal ON verification_asset (support_id, signal_id, processing_index, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_verification_asset_trace ON verification_asset (trace_id);
CREATE INDEX IF NOT EXISTS idx_package_snapshot_support_created ON package_snapshot (support_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_package_snapshot_parent ON package_snapshot (parent_snapshot_digest) WHERE parent_snapshot_digest IS NOT NULL;

ALTER TABLE kbd_package
    ADD CONSTRAINT kbd_package_working_snapshot_fk FOREIGN KEY (working_snapshot_digest)
        REFERENCES package_snapshot(package_snapshot_digest) ON DELETE RESTRICT;
ALTER TABLE kbd_package
    ADD CONSTRAINT kbd_package_active_release_fk FOREIGN KEY (active_release_id)
        REFERENCES dynamic_resource_revision(id) ON DELETE RESTRICT;
ALTER TABLE kbd_entry
    ADD COLUMN IF NOT EXISTS working_snapshot_digest varchar(71),
    ADD COLUMN IF NOT EXISTS active_release_id integer;
ALTER TABLE kbd_entry
    ADD CONSTRAINT kbd_entry_working_snapshot_fk FOREIGN KEY (working_snapshot_digest)
        REFERENCES package_snapshot(package_snapshot_digest) ON DELETE SET NULL;
ALTER TABLE kbd_entry
    ADD CONSTRAINT kbd_entry_active_release_fk FOREIGN KEY (active_release_id)
        REFERENCES dynamic_resource_revision(id) ON DELETE SET NULL;
ALTER TABLE dynamic_resource_revision
    ADD COLUMN IF NOT EXISTS package_snapshot_digest varchar(71),
    ADD COLUMN IF NOT EXISTS knowledge_snapshot_digest varchar(71),
    ADD COLUMN IF NOT EXISTS release_id uuid;
CREATE UNIQUE INDEX IF NOT EXISTS uq_dynamic_resource_release_id
    ON dynamic_resource_revision (release_id) WHERE release_id IS NOT NULL;
ALTER TABLE dynamic_resource_active
    ADD COLUMN IF NOT EXISTS generation bigint NOT NULL DEFAULT 1,
    ADD COLUMN IF NOT EXISTS desired_revision integer,
    ADD COLUMN IF NOT EXISTS desired_checksum varchar(128);
ALTER TABLE dynamic_resource_usage_audit
    ADD COLUMN IF NOT EXISTS package_snapshot_digest varchar(71),
    ADD COLUMN IF NOT EXISTS knowledge_snapshot_digest varchar(71),
    ADD COLUMN IF NOT EXISTS release_id uuid,
    ADD COLUMN IF NOT EXISTS bundle_digest varchar(71);
ALTER TABLE dynamic_resource_revision
    ADD CONSTRAINT dynamic_resource_revision_version_digest_format CHECK (
        (package_snapshot_digest IS NULL OR package_snapshot_digest ~ '^sha256:[0-9a-f]{64}$')
        AND (knowledge_snapshot_digest IS NULL OR knowledge_snapshot_digest ~ '^sha256:[0-9a-f]{64}$')
    );
ALTER TABLE dynamic_resource_usage_audit
    ADD CONSTRAINT dynamic_resource_usage_version_digest_format CHECK (
        (package_snapshot_digest IS NULL OR package_snapshot_digest ~ '^sha256:[0-9a-f]{64}$')
        AND (knowledge_snapshot_digest IS NULL OR knowledge_snapshot_digest ~ '^sha256:[0-9a-f]{64}$')
        AND (bundle_digest IS NULL OR bundle_digest ~ '^sha256:[0-9a-f]{64}$')
    );

-- 关键信号多 Agent 分层建模与最佳实践库资产
-- trace_id 的 DEFAULT 是 Atlas 声明式 apply 的存量兼容位：对已有行回填迁移批次标识，
-- 新写入由应用显式传入 W3C traceparent，不依赖该默认值。
-- 待全部环境完成加列后，可移除 DEFAULT，Atlas 会自动收敛为纯 NOT NULL。
CREATE TABLE IF NOT EXISTS signal_modeling_template (
    id SERIAL PRIMARY KEY,
    tool_name VARCHAR(32) NOT NULL UNIQUE,
    category VARCHAR(16) NOT NULL,
    description TEXT NOT NULL,
    acquire_schema JSONB NOT NULL,
    allowed_matcher_types VARCHAR(32)[] NOT NULL,
    variable_protocol JSONB NOT NULL,
    anti_patterns TEXT[] NOT NULL DEFAULT '{}',
    is_active BOOLEAN DEFAULT TRUE,
    trace_id VARCHAR(64) NOT NULL DEFAULT 'migration:20260904000000',
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS signal_best_practice (
    id SERIAL PRIMARY KEY,
    template_id INT REFERENCES signal_modeling_template(id) ON DELETE SET NULL,
    tool_name VARCHAR(32) NOT NULL,
    pattern_category VARCHAR(64) NOT NULL,
    source_kbd_id BIGINT REFERENCES kbd_entry(id) ON DELETE SET NULL,
    support_id VARCHAR(32),
    source_revision INT,
    source_checksum VARCHAR(64),
    signal_id VARCHAR(128),
    raw_evidence TEXT NOT NULL,
    signal_json JSONB NOT NULL,
    design_notes TEXT NOT NULL,
    completeness_score INT DEFAULT 10,
    is_active BOOLEAN DEFAULT TRUE,
    trace_id VARCHAR(64) NOT NULL DEFAULT 'migration:20260904000000',
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    CONSTRAINT uq_signal_best_practice_source_checksum_signal
        UNIQUE (source_kbd_id, source_checksum, signal_id)
);
CREATE INDEX IF NOT EXISTS idx_signal_best_practice_tool ON signal_best_practice(tool_name) WHERE is_active = TRUE;

CREATE TABLE IF NOT EXISTS signal_failure_extraction (
    id BIGSERIAL PRIMARY KEY,
    kbd_id BIGINT REFERENCES kbd_entry(id) ON DELETE CASCADE,
    stage VARCHAR(32) NOT NULL,
    raw_content TEXT NOT NULL,
    reason VARCHAR(64) NOT NULL,
    detail_payload JSONB DEFAULT '{}'::jsonb,
    trace_id VARCHAR(64) NOT NULL DEFAULT 'migration:20260904000000',
    resolved BOOLEAN DEFAULT FALSE,
    resolved_by VARCHAR(64),
    resolved_notes TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_signal_failure_stage ON signal_failure_extraction(stage, resolved);
CREATE INDEX IF NOT EXISTS idx_signal_failure_trace_id ON signal_failure_extraction(trace_id);

-- Bundle 工厂版本元数据表
-- 用于跟踪每个 Bundle 使用的工厂版本，支持自动迁移
CREATE TABLE IF NOT EXISTS bundle_metadata (
    id SERIAL PRIMARY KEY,
    kbd_id INTEGER NOT NULL REFERENCES kbd_entry(id) ON DELETE CASCADE,
    support_id VARCHAR(20) NOT NULL,
    bundle_digest VARCHAR(128) NOT NULL,
    factory_version VARCHAR(50) NOT NULL,
    compiler_revision VARCHAR(100),
    compiled_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    command_template TEXT,
    parameters JSONB DEFAULT '{}'::jsonb,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_bundle_metadata_kbd_digest UNIQUE (kbd_id, bundle_digest),
    CONSTRAINT uq_bundle_metadata_support_digest UNIQUE (support_id, bundle_digest)
);

CREATE INDEX IF NOT EXISTS idx_bundle_metadata_kbd_id ON bundle_metadata(kbd_id);
CREATE INDEX IF NOT EXISTS idx_bundle_metadata_support_id ON bundle_metadata(support_id);
CREATE INDEX IF NOT EXISTS idx_bundle_metadata_factory_version ON bundle_metadata(factory_version);
CREATE INDEX IF NOT EXISTS idx_bundle_metadata_compiled_at ON bundle_metadata(compiled_at DESC);

COMMENT ON TABLE bundle_metadata IS 'Bundle 工厂版本元数据表，用于跟踪和迁移';
COMMENT ON COLUMN bundle_metadata.factory_version IS 'Bundle 工厂版本（如 v4-fixture-assets）';
COMMENT ON COLUMN bundle_metadata.compiler_revision IS '编译器完整修订版本';
COMMENT ON COLUMN bundle_metadata.compiled_at IS 'Bundle 编译时间';

-- 触发器函数：自动更新 updated_at
CREATE OR REPLACE FUNCTION update_bundle_metadata_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER update_bundle_metadata_updated_at
    BEFORE UPDATE ON bundle_metadata
    FOR EACH ROW
    EXECUTE FUNCTION update_bundle_metadata_updated_at();

-- ============================================================
-- 认证系统（auth-service）— 统一主体 + 通用凭证
-- 设计文档: docs/solution/events/2026-09-23-统一认证系统设计方案.md
-- 任务文档: docs/task/events/2026-09-23-统一认证系统设计方案.md
-- 说明: customer 与 admin 均为 user，差异仅在 realm / 凭证 / 角色；
--       user_* = 主体域，auth_* = 认证运行时域。全部语句幂等（IF NOT EXISTS）。
-- ============================================================

-- ------------------------------------------------------------
-- 扩展: user  [模块: auth-service]
-- 说明: 统一主体表扩展 — 新增主体域、状态、角色、令牌版本号
-- 用途: 认证与授权的主体载体；case.user_id 仍指向本表，工单归属链路不变
-- ------------------------------------------------------------
ALTER TABLE "user" ADD COLUMN IF NOT EXISTS realm         varchar(16) NOT NULL DEFAULT 'customer';
ALTER TABLE "user" ADD COLUMN IF NOT EXISTS status        varchar(16) NOT NULL DEFAULT 'active';
ALTER TABLE "user" ADD COLUMN IF NOT EXISTS nickname      varchar(128);
ALTER TABLE "user" ADD COLUMN IF NOT EXISTS avatar_url    text;
ALTER TABLE "user" ADD COLUMN IF NOT EXISTS roles         jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE "user" ADD COLUMN IF NOT EXISTS token_version int NOT NULL DEFAULT 1;
-- admin 无端侧 client_id，放宽为可空（UNIQUE 允许多个 NULL，故 admin 行互不冲突）
ALTER TABLE "user" ALTER COLUMN client_id DROP NOT NULL;

COMMENT ON COLUMN "user".realm IS '主体域：customer（客户）/ admin（管理员）；两套认证按 realm + aud 强隔离';
COMMENT ON COLUMN "user".status IS '账号状态：active / disabled；停用须同时递增 token_version 使已签发令牌失效';
COMMENT ON COLUMN "user".nickname IS '显示名（客户可来自微信昵称，管理员为姓名）';
COMMENT ON COLUMN "user".roles IS '角色数组 jsonb，如 ["platform_admin"]；DB 层无 CHECK，写入须经应用层白名单校验';
COMMENT ON COLUMN "user".token_version IS '令牌版本号；改角色/停用/改密时 +1，使已签发 JWT 立即失效（方案 §3.8）';

CREATE INDEX IF NOT EXISTS idx_user_roles ON "user" USING gin (roles);
CREATE INDEX IF NOT EXISTS idx_user_realm_status ON "user" (realm, status);

-- ------------------------------------------------------------
-- 表: user_credential  [模块: auth-service]
-- 说明: 通用凭证表 — 一个 user 可挂多种凭证（password / wechat / phone / oidc），1:N
-- 用途: 认证时按 (credential_type, identifier) 定位 user；失败锁定为凭证级（密码被撞库不冻结微信登录）
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS user_credential (
    credential_id   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         uuid NOT NULL REFERENCES "user"(user_id) ON DELETE CASCADE,
    credential_type varchar(32)  NOT NULL,
    identifier      varchar(255) NOT NULL,
    secret          text,
    extra           jsonb NOT NULL DEFAULT '{}'::jsonb,
    failed_attempts int NOT NULL DEFAULT 0,
    locked_until    timestamptz,
    status          varchar(16) NOT NULL DEFAULT 'active',
    last_used_at    timestamptz,
    created_at      timestamptz NOT NULL DEFAULT now(),
    updated_at      timestamptz NOT NULL DEFAULT now(),
    trace_id        varchar(64),
    CONSTRAINT uq_user_credential_type_identifier UNIQUE (credential_type, identifier)
);

COMMENT ON TABLE user_credential IS '通用凭证表 — 一个用户多种凭证（密码/微信/手机/OIDC），1:N；唯一性按 (类型, 标识) 隔离';
COMMENT ON COLUMN user_credential.credential_type IS '凭证类型：password / wechat / phone / oidc ...';
COMMENT ON COLUMN user_credential.identifier IS '凭证标识：用户名 / 微信 unionid / 手机号，与类型联合唯一';
COMMENT ON COLUMN user_credential.secret IS '凭证密钥：password 存 argon2id 哈希，wechat 存 openid；禁止存明文口令';
COMMENT ON COLUMN user_credential.extra IS '扩展信息：第三方 profile、MFA secret（本期预留未启用）';
COMMENT ON COLUMN user_credential.failed_attempts IS '连续失败次数，达阈值锁定；成功登录后清零';
COMMENT ON COLUMN user_credential.locked_until IS '锁定截止时刻，NULL 表示未锁定';
COMMENT ON COLUMN user_credential.trace_id IS '创建该凭证的请求追踪 ID（W3C traceparent）';

CREATE INDEX IF NOT EXISTS idx_user_credential_user ON user_credential (user_id);
CREATE INDEX IF NOT EXISTS idx_user_credential_status ON user_credential (credential_type, status);

-- ------------------------------------------------------------
-- 表: auth_session  [模块: auth-service]
-- 说明: 登录会话表 — 记录每次登录的会话，支持登出吊销、强制下线、活跃会话审计
-- 用途: 与 SSE 长连接凭证表 session 无关（后者绑定工单，见 conversation-service）
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS auth_session (
    session_id     uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id        uuid NOT NULL REFERENCES "user"(user_id) ON DELETE CASCADE,
    realm          varchar(16) NOT NULL,
    token_version  int NOT NULL DEFAULT 1,
    refresh_hash   varchar(128),
    ip             varchar(64),
    user_agent     text,
    expires_at     timestamptz NOT NULL,
    revoked_at     timestamptz,
    last_active_at timestamptz NOT NULL DEFAULT now(),
    created_at     timestamptz NOT NULL DEFAULT now(),
    trace_id       varchar(64)
);

COMMENT ON TABLE auth_session IS '登录会话表 — 认证运行时域；与 SSE 凭证表 session（绑工单）语义不同，勿混用';
COMMENT ON COLUMN auth_session.realm IS '登录主体域快照：customer / admin';
COMMENT ON COLUMN auth_session.token_version IS '签发时的令牌版本号，与 user.token_version 比对实现即时失效';
COMMENT ON COLUMN auth_session.refresh_hash IS '刷新令牌哈希（不存明文）';
COMMENT ON COLUMN auth_session.revoked_at IS '吊销时刻，非 NULL 表示已登出或被强制下线';
COMMENT ON COLUMN auth_session.trace_id IS '登录请求的追踪 ID';

CREATE INDEX IF NOT EXISTS idx_auth_session_user ON auth_session (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_auth_session_active ON auth_session (revoked_at, expires_at);
CREATE INDEX IF NOT EXISTS idx_auth_session_trace_id ON auth_session (trace_id);

-- ------------------------------------------------------------
-- 表: auth_audit  [模块: auth-service]
-- 说明: 认证安全审计 — 登录成功/失败、登出、改密、凭证变更、账号启停
-- 用途: 安全事件追溯与异常告警（新 IP、连续失败、异地登录）
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS auth_audit (
    audit_id    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id     uuid REFERENCES "user"(user_id) ON DELETE SET NULL,
    realm       varchar(16),
    action      varchar(64)  NOT NULL,
    result      varchar(16)  NOT NULL DEFAULT 'success',
    identifier  varchar(255),
    ip          varchar(64),
    user_agent  text,
    details     jsonb NOT NULL DEFAULT '{}'::jsonb,
    trace_id    varchar(64)  NOT NULL,
    created_at  timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE auth_audit IS '认证安全审计 — 登录/登出/改密/凭证变更/账号启停，append-only';
COMMENT ON COLUMN auth_audit.action IS '动作：login / logout / register / change_password / reset_credential / enable / disable';
COMMENT ON COLUMN auth_audit.result IS '结果：success / denied / failed';
COMMENT ON COLUMN auth_audit.identifier IS '尝试使用的凭证标识（失败场景用于溯源）';
COMMENT ON COLUMN auth_audit.trace_id IS '请求追踪 ID';

CREATE INDEX IF NOT EXISTS idx_auth_audit_user_time ON auth_audit (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_auth_audit_action_result ON auth_audit (action, result, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_auth_audit_trace_id ON auth_audit (trace_id);

-- ------------------------------------------------------------
-- 表: operation_audit  [模块: shared]
-- 说明: 通用操作审计 — 跨模块的账号级操作追溯（对齐 diagnosis_management_audit 字段范式）
-- 用途: 覆盖管理面全部写操作与客户端建单/上传/删除，实现「所有操作可通过账号追溯」
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS operation_audit (
    audit_id      uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    actor_user_id uuid REFERENCES "user"(user_id) ON DELETE SET NULL,
    actor_display varchar(128),
    actor_realm   varchar(16),
    actor_roles   jsonb NOT NULL DEFAULT '[]'::jsonb,
    action        varchar(64)  NOT NULL,
    resource_type varchar(64)  NOT NULL,
    resource_id   varchar(128),
    result        varchar(16)  NOT NULL DEFAULT 'success',
    details       jsonb NOT NULL DEFAULT '{}'::jsonb,
    trace_id      varchar(64)  NOT NULL,
    created_at    timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE operation_audit IS '通用操作审计 — 跨模块账号级追溯，append-only；字段范式对齐 diagnosis_management_audit';
COMMENT ON COLUMN operation_audit.actor_user_id IS '操作者账号（FK，可 join）；服务/系统操作为 NULL';
COMMENT ON COLUMN operation_audit.actor_display IS '操作者显示快照（服务名/系统/已删除账号仍可读）';
COMMENT ON COLUMN operation_audit.actor_realm IS '操作者主体域：customer / admin / system';
COMMENT ON COLUMN operation_audit.result IS '结果：success / denied / failed';
COMMENT ON COLUMN operation_audit.trace_id IS '请求追踪 ID，与日志/链路追踪关联';

CREATE INDEX IF NOT EXISTS idx_operation_audit_actor_time ON operation_audit (actor_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_operation_audit_resource ON operation_audit (resource_type, resource_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_operation_audit_trace_id ON operation_audit (trace_id);

-- ------------------------------------------------------------
-- 扩展: 现有审计表补齐 actor_user_id（可空，兼容服务/系统操作）
-- 说明: 既有 audit 表的 actor_id 为无外键字符串，无法 join 账号；补列实现历史与未来审计统一可追溯
-- ------------------------------------------------------------
ALTER TABLE diagnosis_management_audit ADD COLUMN IF NOT EXISTS actor_user_id uuid REFERENCES "user"(user_id) ON DELETE SET NULL;
ALTER TABLE diagnosis_legal_hold_audit ADD COLUMN IF NOT EXISTS actor_user_id uuid REFERENCES "user"(user_id) ON DELETE SET NULL;
ALTER TABLE audit_log ADD COLUMN IF NOT EXISTS actor_user_id uuid REFERENCES "user"(user_id) ON DELETE SET NULL;
ALTER TABLE dynamic_resource_usage_audit ADD COLUMN IF NOT EXISTS actor_user_id uuid REFERENCES "user"(user_id) ON DELETE SET NULL;
ALTER TABLE vm_console_audit_event ADD COLUMN IF NOT EXISTS actor_user_id uuid REFERENCES "user"(user_id) ON DELETE SET NULL;

COMMENT ON COLUMN diagnosis_management_audit.actor_user_id IS '操作者账号（FK）；与 actor_id 字符串快照并存，用于 join 追溯';
COMMENT ON COLUMN vm_console_audit_event.actor_user_id IS '操作者账号（FK）；与 actor 字符串快照并存';

CREATE INDEX IF NOT EXISTS idx_diagnosis_management_audit_actor_user ON diagnosis_management_audit (actor_user_id);
CREATE INDEX IF NOT EXISTS idx_vm_console_audit_event_actor_user ON vm_console_audit_event (actor_user_id);


-- ------------------------------------------------------------
-- 表: log_collect_task  [模块: case-service]
-- 说明: 日志收集任务（工单附属）。执行发生在 terminal_bridge（云端不可达客户私网 HCI），
--       平台只做任务登记、状态机、进度与制品元数据；acli log_collect -s 直接使用 case_id。
-- 约束: 同一工单只允许一个活跃任务（部分唯一索引），日期跨度 ≤30 天；任务归属按 created_by
--       鉴权（允许跨客户端复用同一工单号，仅追加日志任务，不修改工单业务数据）。
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS log_collect_task (
    task_id uuid NOT NULL DEFAULT gen_random_uuid(),
    case_id varchar(20) NOT NULL,
    origin_node_ip inet NOT NULL,
    modules text[] NOT NULL,
    date_from date NOT NULL,
    date_to date NOT NULL,
    ips text[] NOT NULL,
    extra_paths text[],
    remote_url text,
    status varchar(16) NOT NULL DEFAULT 'pending',
    progress smallint NOT NULL DEFAULT 0,
    arch varchar(16),
    acli_version varchar(32),
    upload_mode varchar(16),
    archive_path text,
    archive_size bigint,
    archive_sha256 char(64),
    object_key text,
    object_size bigint,
    object_sha256 char(64),
    pull_offset_bytes bigint,
    pull_sha256 char(64),
    relay_upload_id text,
    relay_chunk_index integer,
    relay_chunk_total integer,
    relay_restarts integer NOT NULL DEFAULT 0,
    relay_chunk_size integer,
    relay_attempt integer NOT NULL DEFAULT 0,
    relay_last_error text,
    relay_last_error_at timestamptz,
    relay_status varchar(16) NOT NULL DEFAULT 'none',
    relay_updated_at timestamptz,
    delivery_status varchar(16) NOT NULL DEFAULT 'none',
    delivery_started_at timestamptz,
    delivery_finished_at timestamptz,
    delivery_attempts integer NOT NULL DEFAULT 0,
    delivery_error text,
    integrity_state varchar(16) NOT NULL DEFAULT 'unverified',
    cleanup_state varchar(16) NOT NULL DEFAULT 'none',
    cleanup_reason varchar(64),
    cleanup_ack_by varchar(64),
    cleanup_ack_at timestamptz,
    archive_deleted boolean NOT NULL DEFAULT false,
    archive_deleted_at timestamptz,
    archive_deleted_by varchar(64),
    task_source varchar(32) NOT NULL DEFAULT 'platform',
    current_stage varchar(8),
    archive_bind_key varchar(128),
    detail jsonb NOT NULL DEFAULT '{}'::jsonb,
    error_code varchar(64),
    error_message text,
    trace_id varchar(64),
    created_by varchar(255) NOT NULL,
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    finished_at timestamptz,
    CONSTRAINT log_collect_task_pkey PRIMARY KEY (task_id),
    CONSTRAINT fk_log_collect_task_case FOREIGN KEY (case_id) REFERENCES "case" (case_id) ON DELETE CASCADE,
    CONSTRAINT ck_log_collect_range CHECK (date_to >= date_from AND date_to - date_from <= 30),
    CONSTRAINT ck_log_collect_progress CHECK (progress BETWEEN 0 AND 100),
    CONSTRAINT ck_log_collect_status CHECK ((status)::text = ANY ((ARRAY['pending'::character varying, 'probing'::character varying, 'installing'::character varying, 'collecting'::character varying, 'packaging'::character varying, 'uploading'::character varying, 'completed'::character varying, 'failed'::character varying, 'cancelled'::character varying])::text[])),
    CONSTRAINT ck_log_collect_upload_mode CHECK ((upload_mode IS NULL) OR ((upload_mode)::text = ANY ((ARRAY['acli_direct'::character varying, 'bridge_relay'::character varying, 'none'::character varying])::text[]))),
    CONSTRAINT ck_log_collect_cleanup_state CHECK ((cleanup_state)::text = ANY ((ARRAY['none'::character varying, 'required'::character varying, 'acked'::character varying])::text[])),
    CONSTRAINT ck_log_collect_pull_offset CHECK ((pull_offset_bytes IS NULL) OR (pull_offset_bytes >= 0)),
    CONSTRAINT ck_log_collect_relay_status CHECK ((relay_status)::text = ANY ((ARRAY['none'::character varying, 'pending'::character varying, 'running'::character varying, 'success'::character varying, 'failed'::character varying])::text[])),
    CONSTRAINT ck_log_collect_delivery_status CHECK ((delivery_status)::text = ANY ((ARRAY['none'::character varying, 'queued'::character varying, 'pulling'::character varying, 'uploading'::character varying, 'relaying'::character varying, 'delivered'::character varying, 'failed'::character varying])::text[])),
    CONSTRAINT ck_log_collect_integrity_state CHECK ((integrity_state)::text = ANY ((ARRAY['unverified'::character varying, 'verified'::character varying])::text[])),
    CONSTRAINT ck_log_collect_task_source CHECK ((task_source)::text = ANY ((ARRAY['platform'::character varying, 'manual_log_server'::character varying, 'adopted_acli'::character varying])::text[])),
    CONSTRAINT ck_log_collect_current_stage CHECK ((current_stage IS NULL) OR ((current_stage)::text = ANY ((ARRAY['S1'::character varying, 'S2'::character varying, 'S3'::character varying, 'S4'::character varying, 'S5'::character varying, 'S6'::character varying])::text[])))
);

COMMENT ON TABLE log_collect_task IS '日志收集任务表 — 承载 acli log_collect 的控制面状态，执行发生在 terminal_bridge';
COMMENT ON COLUMN log_collect_task.case_id IS '工单号，同时作为 acli log_collect -s 与产物名；全平台只有一个工单号';
COMMENT ON COLUMN log_collect_task.origin_node_ip IS '发起采集的 HCI 节点；acli progress 只在该节点有效，轮询必须路由回此节点';
COMMENT ON COLUMN log_collect_task.modules IS '收集专项（acli -m 枚举）';
COMMENT ON COLUMN log_collect_task.ips IS '目标主机；["all"] 表示所有在线节点';
COMMENT ON COLUMN log_collect_task.status IS '任务状态机：pending/probing/installing/collecting/packaging/uploading/completed/failed/cancelled';
COMMENT ON COLUMN log_collect_task.progress IS '总进度 0-100，来自 acli progress 的"总进度"字段';
COMMENT ON COLUMN log_collect_task.detail IS '主机明细与上传状态等结构化进度快照';
COMMENT ON COLUMN log_collect_task.archive_sha256 IS '压缩包 SHA-256（制品完整性校验）';
COMMENT ON COLUMN log_collect_task.object_key IS '平台对象存储内的相对 key（P2：<case_id>/<upload_id>.zip）；P1 为 NULL，表示平台不留副本';
COMMENT ON COLUMN log_collect_task.object_size IS '平台对象字节数（与 archive_size 区分：后者可能是节点侧包大小）';
COMMENT ON COLUMN log_collect_task.object_sha256 IS '平台对象 SHA-256，用于事后校验对象是否被改写';
COMMENT ON COLUMN log_collect_task.integrity_state IS '端到端完整性结论：verified=客户端声明的整包摘要与平台合并结果一致；unverified=无基线，仅做了传输层校验';
COMMENT ON COLUMN log_collect_task.pull_offset_bytes IS 'P3 段① 已从 HCI 拉取到客户 PC 的字节数（rsync/SFTP 续传依据）';
COMMENT ON COLUMN log_collect_task.pull_sha256 IS 'P3 段① 完成后源包 SHA-256，用于平台侧比对';
COMMENT ON COLUMN log_collect_task.relay_upload_id IS 'P3 段③ 日志服务器返回的 upload_id，用于判断能否续传';
COMMENT ON COLUMN log_collect_task.relay_chunk_index IS 'P3 段③ 最后成功块下标（0 基），必须逐块写入';
COMMENT ON COLUMN log_collect_task.relay_chunk_total IS 'P3 段③ 总块数（由服务端 chunk_size 计算）';
COMMENT ON COLUMN log_collect_task.relay_restarts IS 'P3 段③ 重新 init 次数；>0 表示服务端不支持续传，已整包重传';
COMMENT ON COLUMN log_collect_task.cleanup_state IS '清理告警状态：none/required/acked；仅作标记，绝不驱动删除';
COMMENT ON COLUMN log_collect_task.cleanup_reason IS '触发清理告警的原因：storage_high/expired/orphan_hci/relay_failed';
COMMENT ON COLUMN log_collect_task.archive_deleted IS '平台副本是否已被运维删除（仅记录事实，平台不自动删）';
COMMENT ON COLUMN log_collect_task.relay_status IS 'P3 段③ 代传状态：none/pending/running/success/failed；与任务主状态机解耦';
COMMENT ON COLUMN log_collect_task.delivery_status IS '交付状态（节点→平台→日志服务器的整体结果）：none/queued/pulling/uploading/relaying/delivered/failed。与 status 正交：status 描述采集，delivery_status 描述产物是否真的到达；补交付可重复执行且不改 status';
COMMENT ON COLUMN log_collect_task.delivery_started_at IS '最近一次交付开始时间（幂等重试会刷新）';
COMMENT ON COLUMN log_collect_task.delivery_finished_at IS '交付进入终态（delivered/failed）的时间';
COMMENT ON COLUMN log_collect_task.delivery_attempts IS '交付尝试次数；用于前端提示"已重试 N 次"并避免无限自动重试';
COMMENT ON COLUMN log_collect_task.delivery_error IS '最近一次交付失败原因（原样保留 bridge/平台返回，不加工成模糊文案）';
COMMENT ON COLUMN log_collect_task.relay_chunk_size IS 'P3 段③ 服务端返回的分片大小（10 MiB），续传时用于定位分片';
COMMENT ON COLUMN log_collect_task.relay_updated_at IS 'P3 段③ 状态最近更新时间';
COMMENT ON COLUMN log_collect_task.task_source IS '任务来源：platform（平台发起）/ manual_log_server（log-server Web 手动上传回填）/ adopted_acli（节点任务接管）';
COMMENT ON COLUMN log_collect_task.current_stage IS '客户侧当前阶段快照：S1–S6（进行中阶段显式标记）';
COMMENT ON COLUMN log_collect_task.archive_bind_key IS '与 log-server 归档件一对一绑定的跨改名稳定键（sha256:<hex> 或 stat:<size>:<mtime_ns>）';

CREATE INDEX IF NOT EXISTS idx_log_collect_task_case
    ON log_collect_task (case_id, created_at DESC);

-- 同一工单只允许一个活跃任务：避免同节点并发 create 互相覆盖 progress 文件与产物目录。
CREATE UNIQUE INDEX IF NOT EXISTS uq_log_collect_task_active_case
    ON log_collect_task (case_id)
    WHERE ((status)::text <> ALL ((ARRAY['completed'::character varying, 'failed'::character varying, 'cancelled'::character varying])::text[]));

-- 同一工单内同一份 log-server 物理归档件最多绑定一条任务记录，防并发回填重复建行。
CREATE UNIQUE INDEX IF NOT EXISTS uq_log_collect_task_case_archive_bind_key
    ON log_collect_task (case_id, archive_bind_key)
    WHERE (archive_bind_key IS NOT NULL);

-- ------------------------------------------------------------
-- 表: case_log_collect_client  [模块: case-service]
-- 说明: 工单与日志收集客户端的多对一登记表。用户可能换浏览器/换设备继续任务，
--       本表记录工单对接过的全部客户端信息，并通过部分唯一索引保证同一工单
--       任意时刻最多只有一个唯一生效客户端（is_active=true）。
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS case_log_collect_client (
    id uuid NOT NULL DEFAULT gen_random_uuid(),
    case_id varchar(20) NOT NULL,
    client_id varchar(255) NOT NULL,
    client_epoch integer NOT NULL DEFAULT 1,
    is_active boolean NOT NULL DEFAULT false,
    ssh_host varchar(128),
    ssh_port integer,
    ssh_user varchar(64),
    bridge_version varchar(64),
    user_agent text,
    client_ip inet,
    takeover_reason varchar(64),
    trace_id varchar(64),
    last_seen_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT case_log_collect_client_pkey PRIMARY KEY (id),
    CONSTRAINT fk_case_log_collect_client_case FOREIGN KEY (case_id) REFERENCES "case" (case_id) ON DELETE CASCADE,
    CONSTRAINT uq_case_log_collect_client_pair UNIQUE (case_id, client_id),
    CONSTRAINT ck_case_log_collect_client_epoch CHECK (client_epoch >= 1),
    CONSTRAINT ck_case_log_collect_client_port CHECK ((ssh_port IS NULL) OR (ssh_port BETWEEN 1 AND 65535))
);

COMMENT ON TABLE case_log_collect_client IS '工单日志收集客户端登记表 — 记录全部对接客户端并标记唯一生效客户端（支持跨端 SSH 验真接管）';
COMMENT ON COLUMN case_log_collect_client.client_epoch IS '工单级单调递增接管代际号（fencing token）';
COMMENT ON COLUMN case_log_collect_client.is_active IS '是否为当前工单唯一生效客户端（由部分唯一索引物理保证）';
COMMENT ON COLUMN case_log_collect_client.ssh_host IS '最近一次验证通过的 HCI 目标主机地址';
COMMENT ON COLUMN case_log_collect_client.trace_id IS '唯一调用链标识，贯穿接管与状态同步日志';

CREATE UNIQUE INDEX IF NOT EXISTS uq_case_log_collect_active_client
    ON case_log_collect_client (case_id)
    WHERE (is_active = true);

CREATE INDEX IF NOT EXISTS idx_case_log_collect_client_case
    ON case_log_collect_client (case_id, is_active DESC, last_seen_at DESC);

-- ------------------------------------------------------------
-- 表: log_collect_scenario  [模块: case-service]
-- 说明: 日志收集"故障场景"字典。acli 只告诉我们 -m 支持哪些枚举值，不解释每个专项收什么；
--       选项文案长期硬编码在 bridge 与客户前端两处，用户看到"中台专项 / 卡慢盘专项"无从判断该选哪个。
--       本表是展示文案与互斥规则的唯一真源：能力边界仍由集群 acli 决定（probe 的 -m 枚举），
--       字典只负责"这个枚举叫什么、收哪些日志、什么症状选它、大概多久"。
-- 约束: value 是 acli 枚举，创建后不可修改（改值等于换场景）；停用（enabled=false）只影响客户端展示。
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS log_collect_scenario (
    value varchar(32) NOT NULL,
    label varchar(64) NOT NULL,
    summary varchar(200),
    collects text,
    typical_symptoms text,
    duration_hint varchar(100),
    exclusive boolean NOT NULL DEFAULT false,
    sort_order integer NOT NULL DEFAULT 100,
    enabled boolean NOT NULL DEFAULT true,
    CONSTRAINT log_collect_scenario_pkey PRIMARY KEY (value)
);

COMMENT ON TABLE log_collect_scenario IS '日志收集故障场景字典 — 展示文案与互斥规则的唯一真源；可选范围仍由集群 acli 枚举决定';
COMMENT ON COLUMN log_collect_scenario.value IS 'acli log_collect -m 的枚举值（如 vm_suspend），创建后不可修改';
COMMENT ON COLUMN log_collect_scenario.label IS '客户端勾选项显示的中文短名';
COMMENT ON COLUMN log_collect_scenario.summary IS '一句话释义，显示在勾选项第二行；空值时客户端只显示短名';
COMMENT ON COLUMN log_collect_scenario.collects IS '该专项实际采集的内容/范围说明，供用户判断是否覆盖自己的故障';
COMMENT ON COLUMN log_collect_scenario.typical_symptoms IS '典型症状，帮助用户按现象反选场景';
COMMENT ON COLUMN log_collect_scenario.duration_hint IS '耗时提示（如单天约 4 分钟）；不同专项耗时差异大，缺少它用户无法预估';
COMMENT ON COLUMN log_collect_scenario.exclusive IS '与其他场景互斥：true 表示选中它必须清空其它项（当前无场景启用；other 已实机确认为叠加语义）';
COMMENT ON COLUMN log_collect_scenario.sort_order IS '客户端展示顺序，数值小的在前';
COMMENT ON COLUMN log_collect_scenario.enabled IS '是否在客户端展示；停用不影响历史任务与结果态回显';

CREATE INDEX IF NOT EXISTS idx_log_collect_scenario_order
    ON log_collect_scenario (enabled, sort_order);


-- ------------------------------------------------------------
-- 表: log_collect_custom_scenario  [模块: case-service]
-- 说明: 自定义场景（acli log_collect -c）。一份场景 = 一组「字面路径」，
--       create 前由 bridge 写入节点固定路径，再以 -c 引用。
-- 约束: 必须版本化 —— 场景被任务引用后，编辑不得原地覆盖，否则历史工单
--       「当时到底收了什么」永久不可查；任务侧记录 (scenario_id, revision)。
--       items 只允许字面绝对路径（config 的 paths 不支持通配符与 {date} 占位）。
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS log_collect_custom_scenario (
    scenario_id uuid NOT NULL DEFAULT gen_random_uuid(),
    revision integer NOT NULL DEFAULT 1,
    code varchar(32) NOT NULL,
    label varchar(64) NOT NULL,
    summary varchar(200),
    applies_to varchar(200),
    items jsonb NOT NULL DEFAULT '[]'::jsonb,
    item_count integer NOT NULL DEFAULT 0,
    config_sha256 char(64),
    config_bytes integer,
    source varchar(16) NOT NULL DEFAULT 'visual',
    enabled boolean NOT NULL DEFAULT true,
    sort_order integer NOT NULL DEFAULT 100,
    CONSTRAINT log_collect_custom_scenario_pkey PRIMARY KEY (scenario_id, revision),
    CONSTRAINT uq_log_collect_custom_scenario_code_revision UNIQUE (code, revision),
    CONSTRAINT ck_log_collect_custom_scenario_revision CHECK (revision >= 1),
    CONSTRAINT ck_log_collect_custom_scenario_item_count CHECK (item_count >= 0),
    CONSTRAINT ck_log_collect_custom_scenario_source CHECK ((source)::text = ANY ((ARRAY['visual'::character varying, 'json'::character varying, 'spc'::character varying])::text[]))
);

COMMENT ON TABLE log_collect_custom_scenario IS '日志收集自定义场景（acli -c）：一组字面路径，按 revision 版本化保存';
COMMENT ON COLUMN log_collect_custom_scenario.scenario_id IS '场景逻辑 ID；同一场景的多个 revision 共享它';
COMMENT ON COLUMN log_collect_custom_scenario.revision IS '版本号：被任务引用后编辑必须生成新 revision，保证历史任务可解释';
COMMENT ON COLUMN log_collect_custom_scenario.code IS '稳定标识（cs_ 前缀），客户端不感知；与 revision 组成唯一键';
COMMENT ON COLUMN log_collect_custom_scenario.items IS '路径项数组：[{path, category, note}]；下发时只取 path 拼成逗号串';
COMMENT ON COLUMN log_collect_custom_scenario.item_count IS '路径条数（冗余，用于列表展示与上限校验，避免每次解析 jsonb）';
COMMENT ON COLUMN log_collect_custom_scenario.config_sha256 IS '下发内容（{"paths": "..."}）的 SHA-256，任务侧据此证明用了哪份配置';
COMMENT ON COLUMN log_collect_custom_scenario.config_bytes IS '下发内容字节数，用于限制配置文件大小';
COMMENT ON COLUMN log_collect_custom_scenario.source IS '创建方式：visual=勾选列表；json=JSON 导入；spc=spc 收集定义';

CREATE INDEX IF NOT EXISTS idx_log_collect_custom_scenario_latest
    ON log_collect_custom_scenario (code, revision DESC);
CREATE INDEX IF NOT EXISTS idx_log_collect_custom_scenario_order
    ON log_collect_custom_scenario (enabled, sort_order, code);

-- ------------------------------------------------------------
-- 默认场景清单覆写：按 acli 模块保存管理员改过的收集条目。
-- 未覆写的模块取随镜像发布的快照；恢复默认 = 删除覆写行。
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS log_collect_default_scenario (
    module_code varchar(32) NOT NULL,
    revision integer NOT NULL DEFAULT 1,
    items jsonb NOT NULL DEFAULT '[]'::jsonb,
    trace_id varchar(64),
    CONSTRAINT log_collect_default_scenario_pkey PRIMARY KEY (module_code),
    CONSTRAINT ck_log_collect_default_scenario_revision CHECK (revision >= 1)
);

COMMENT ON TABLE log_collect_default_scenario IS '日志收集默认场景清单覆写：按 acli 模块保存管理员修改过的收集条目';
COMMENT ON COLUMN log_collect_default_scenario.module_code IS 'acli -m 模块名，也是节点上被覆写的清单文件名（不含 .json）';
COMMENT ON COLUMN log_collect_default_scenario.revision IS '覆写版本号：每次保存递增，历史任务可解释当时用的是哪一版';
COMMENT ON COLUMN log_collect_default_scenario.items IS '收集条目数组；结构与自定义场景一致，下发时按 spc 序列化';
COMMENT ON COLUMN log_collect_default_scenario.trace_id IS '唯一调用链：把保存动作与后续下发、还原事件串起来';

-- 任务侧记录本次实际覆写的槽位集合：终态还原与平台兜底 restore_spc 都依赖它。
ALTER TABLE log_collect_task ADD COLUMN IF NOT EXISTS spc_slots jsonb;
COMMENT ON COLUMN log_collect_task.spc_slots IS '本次下发的 spc 槽位集合；多槽位时必须逐槽位还原';

-- 任务侧：记录本次用的哪份配置，以及下发前预检缺失的路径。
-- 用 ADD COLUMN IF NOT EXISTS 而不是改上面的 CREATE TABLE：生产表已存在，
-- CREATE TABLE IF NOT EXISTS 不会补列。
ALTER TABLE log_collect_task ADD COLUMN IF NOT EXISTS custom_scenario_id uuid;
ALTER TABLE log_collect_task ADD COLUMN IF NOT EXISTS custom_scenario_revision integer;
ALTER TABLE log_collect_task ADD COLUMN IF NOT EXISTS config_path text;
ALTER TABLE log_collect_task ADD COLUMN IF NOT EXISTS config_sha256 char(64);
ALTER TABLE log_collect_task ADD COLUMN IF NOT EXISTS path_count integer;
ALTER TABLE log_collect_task ADD COLUMN IF NOT EXISTS preflight_missing jsonb;
ALTER TABLE log_collect_task ADD COLUMN IF NOT EXISTS spc_slot varchar(32);
ALTER TABLE log_collect_task ADD COLUMN IF NOT EXISTS spc_sha256 varchar(64);
ALTER TABLE log_collect_task ADD COLUMN IF NOT EXISTS spc_hosts jsonb;
ALTER TABLE log_collect_task ADD COLUMN IF NOT EXISTS restore_status varchar(16) NOT NULL DEFAULT 'none';

COMMENT ON COLUMN log_collect_task.custom_scenario_id IS '选用的自定义场景 ID（可空）；与 modules 并存：场景只追加路径，不替代专项';
COMMENT ON COLUMN log_collect_task.custom_scenario_revision IS '场景版本快照：保证历史任务能解释“当时收的是什么”';
COMMENT ON COLUMN log_collect_task.config_path IS '节点上的配置文件绝对路径（bridge 写入后回传）';
COMMENT ON COLUMN log_collect_task.config_sha256 IS '下发配置内容摘要；与场景侧 config_sha256 一致才允许执行';
COMMENT ON COLUMN log_collect_task.path_count IS '展开日期占位后的实际路径条数';
COMMENT ON COLUMN log_collect_task.preflight_missing IS '下发前预检未命中的路径数组；非空时前端须提示用户确认';
COMMENT ON COLUMN log_collect_task.spc_slot IS '被覆写的 spc 槽位（固定 core）';
COMMENT ON COLUMN log_collect_task.spc_sha256 IS '覆写的场景清单摘要，用于核对写入内容与下发内容一致';
COMMENT ON COLUMN log_collect_task.spc_hosts IS '扇出写入结果：每台节点的 ip/backup/error';
COMMENT ON COLUMN log_collect_task.restore_status IS 'none/pending/success/failed：终态恢复是否已还原原清单';

-- 任务侧：脚本下发证据。脚本与 spc 是两条被覆写的文件通道（目录不同），
-- 必须各自记录"写了哪几台、摘要是什么、还原了没有"，否则事后无法判断
-- 节点上残留的是平台脚本还是插件原件。
ALTER TABLE log_collect_task ADD COLUMN IF NOT EXISTS script_codes jsonb;
ALTER TABLE log_collect_task ADD COLUMN IF NOT EXISTS script_sha256 jsonb;
ALTER TABLE log_collect_task ADD COLUMN IF NOT EXISTS script_hosts jsonb;
ALTER TABLE log_collect_task ADD COLUMN IF NOT EXISTS script_restore_status varchar(16) NOT NULL DEFAULT 'none';

COMMENT ON COLUMN log_collect_task.script_codes IS '本次下发的平台脚本文件名集合（code）；空表示未覆写任何脚本';
COMMENT ON COLUMN log_collect_task.script_sha256 IS 'code -> 内容摘要；与脚本库当前 revision 一致才允许执行';
COMMENT ON COLUMN log_collect_task.script_hosts IS '脚本扇出写入结果：每台节点的 ip/backup/created/error';
COMMENT ON COLUMN log_collect_task.script_restore_status IS 'none/pending/success/failed：脚本终态还原是否已把节点恢复成插件原件';


-- ------------------------------------------------------------
-- 表: log_collect_script  [模块: case-service]
-- 说明: 日志收集「收集脚本」库。语义与默认场景完全同构：
--       随镜像发布的 script_catalog 是平台默认快照，本表只存"被改过的脚本"
--       （覆写内置脚本）与"平台新增脚本"，恢复默认即删除该 code 的全部覆写行。
-- 约束: 必须版本化 —— (script_id, arch, revision) 复合主键保留每一版原文，
--       任务侧记录 code + arch + revision + sha256，才能回答"当时节点上跑的是哪一版"。
--       code 是落盘文件名（如 demo_check.py），创建后不可改；改名等于新建。
--       arch 是同一 code 的架构维度：any=与架构无关（文本脚本）/ x86_64 / aarch64。
--       同名脚本的两个架构二进制必须共存，因此 arch 必须进版本键（074 迁移）。
--       content 是原始字节（bytea）：ELF 含 NUL 与非 UTF-8 字节，text 列存不下。
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS log_collect_script (
    script_id uuid NOT NULL DEFAULT gen_random_uuid(),
    revision integer NOT NULL DEFAULT 1,
    arch varchar(16) NOT NULL DEFAULT 'any',
    code varchar(64) NOT NULL,
    name varchar(64) NOT NULL,
    interpreter varchar(16) NOT NULL DEFAULT 'bash',
    content bytea NOT NULL,
    content_sha256 char(64) NOT NULL,
    content_bytes integer NOT NULL,
    "binary" boolean NOT NULL DEFAULT false,
    change_note varchar(200),
    source varchar(16) NOT NULL DEFAULT 'manual',
    enabled boolean NOT NULL DEFAULT true,
    sort_order integer NOT NULL DEFAULT 100,
    trace_id varchar(64),
    created_by varchar(255) NOT NULL DEFAULT 'system',
    created_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT log_collect_script_pkey PRIMARY KEY (script_id, arch, revision),
    CONSTRAINT uq_log_collect_script_code_revision UNIQUE (code, arch, revision),
    CONSTRAINT ck_log_collect_script_revision CHECK (revision >= 1),
    CONSTRAINT ck_log_collect_script_bytes CHECK (content_bytes >= 0),
    CONSTRAINT ck_log_collect_script_arch CHECK (arch IN ('any', 'x86_64', 'aarch64')),
    CONSTRAINT ck_log_collect_script_source CHECK ((source)::text = ANY ((ARRAY['manual'::character varying, 'import'::character varying, 'baseline'::character varying])::text[]))
);

COMMENT ON TABLE log_collect_script IS '日志收集收集脚本库：script_catalog 快照的覆写版本 + 平台新增脚本，按 (code, arch) 各自 revision 版本化';
COMMENT ON COLUMN log_collect_script.code IS '落盘文件名（也是 spc 条目 action=script 的 path），创建后不可改';
COMMENT ON COLUMN log_collect_script.arch IS '架构维度：any=与架构无关（文本脚本）/ x86_64 / aarch64；下发按目标节点 uname -m 选变体';
COMMENT ON COLUMN log_collect_script.name IS '管理端展示名';
COMMENT ON COLUMN log_collect_script.interpreter IS '解释器：python/bash；与 spc 条目的 interpreter 字段一致';
COMMENT ON COLUMN log_collect_script.content IS '脚本原始字节（bytea）：文本脚本为 UTF-8 文本，二进制变体为 ELF 原文；下发时写入节点 script 目录，任务终态还原';
COMMENT ON COLUMN log_collect_script."binary" IS '正文是二进制（ELF）：只能导入不能在线编辑，下发走 cat+stdin 通道';
COMMENT ON COLUMN log_collect_script.change_note IS '本次变更说明（界面必填），构成可读的变更历史';
COMMENT ON COLUMN log_collect_script.source IS '来源：manual=手写；import=导入文件；baseline=从平台默认快照复制';
COMMENT ON COLUMN log_collect_script.trace_id IS '唯一调用链：把保存动作与后续下发、还原事件串起来';

CREATE INDEX IF NOT EXISTS idx_log_collect_script_latest
    ON log_collect_script (code, arch, revision DESC);
CREATE INDEX IF NOT EXISTS idx_log_collect_script_order
    ON log_collect_script (enabled, sort_order, code);


-- ------------------------------------------------------------
-- 表: log_collect_artifact_manifest  [模块: case-service]
-- 说明: 日志包内容级证据。sha256/大小只能证明"同一份字节搬到了两端"，
--       不能证明这份字节里有日志：Q2026111200624 的 608 字节空壳包在全链路
--       sha256 一致的情况下被判成功，就是因为缺少内容证据。
--       本表把「包里有什么」变成可审计事实：条目数、条目清单、总字节、是否加密。
-- 约束: 同一任务同一来源同一摘要只记一条（幂等）；只读中央目录，不解压内容；
--       加密包不得因 unzip -t 失败被判损坏（密码错 != 文件坏）。
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS log_collect_artifact_manifest (
    manifest_id uuid NOT NULL DEFAULT gen_random_uuid(),
    task_id uuid NOT NULL,
    case_id varchar(20) NOT NULL,
    trace_id varchar(64),
    source varchar(16) NOT NULL,
    archive_path text,
    archive_size bigint,
    archive_sha256 char(64),
    entry_count integer NOT NULL DEFAULT 0,
    entry_total_bytes bigint NOT NULL DEFAULT 0,
    entries jsonb NOT NULL DEFAULT '[]'::jsonb,
    has_encrypted boolean NOT NULL DEFAULT false,
    quality varchar(16) NOT NULL DEFAULT 'unknown',
    reason text,
    evidence jsonb NOT NULL DEFAULT '{}'::jsonb,
    inspected_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT log_collect_artifact_manifest_pkey PRIMARY KEY (manifest_id),
    CONSTRAINT fk_lcam_task FOREIGN KEY (task_id) REFERENCES log_collect_task (task_id) ON DELETE CASCADE,
    CONSTRAINT ck_lcam_source CHECK ((source)::text = ANY ((ARRAY['node_zip'::character varying, 'platform_object'::character varying, 'log_server'::character varying])::text[])),
    CONSTRAINT ck_lcam_quality CHECK ((quality)::text = ANY ((ARRAY['ok'::character varying, 'suspect'::character varying, 'invalid'::character varying, 'incomplete'::character varying, 'unknown'::character varying])::text[])),
    CONSTRAINT ck_lcam_entry_count CHECK (entry_count >= 0),
    CONSTRAINT ck_lcam_entry_bytes CHECK (entry_total_bytes >= 0)
);

COMMENT ON TABLE log_collect_artifact_manifest IS '日志包内容级证据：条目清单/总字节/加密标记，用于识别空壳包';
COMMENT ON COLUMN log_collect_artifact_manifest.source IS 'node_zip=节点侧原包；platform_object=平台合并后的成品；log_server=5888 归档件（节点包已被 acli 自删后的权威副本）';
COMMENT ON COLUMN log_collect_artifact_manifest.entries IS '条目快照（文件名为准，含大小与加密标记；条数超限时截断）';
COMMENT ON COLUMN log_collect_artifact_manifest.quality IS 'ok=有有效日志；suspect=条目/字节明显偏低；invalid=无包/过小/仅元数据；incomplete=有日志但缺目标台；unknown=未探测';
COMMENT ON COLUMN log_collect_artifact_manifest.reason IS '判定原因码（missing/too_small/no_entries/metadata_only/truncated_zip/ok）';
COMMENT ON COLUMN log_collect_artifact_manifest.evidence IS '判定依据快照：阈值、白名单命中、原始命令输出摘要';

CREATE UNIQUE INDEX IF NOT EXISTS uq_lcam_task_source_digest
    ON log_collect_artifact_manifest (task_id, source, COALESCE(archive_sha256, ''::bpchar));

CREATE INDEX IF NOT EXISTS idx_lcam_task
    ON log_collect_artifact_manifest (task_id, inspected_at DESC);


-- ------------------------------------------------------------
-- 表: log_collect_network_probe  [模块: case-service]
-- 说明: 下发前网络质量探测（稳定性 + 带宽）。分目标记录：节点→日志服务器(5888)、
--       节点→平台数据面(4443)。必须分目标，否则「5888 不可达但 P2 走 4443 正常」
--       会被误报成网络故障（Q2026111200624 正是这种形态）。
-- 约束: task_id 可空——探测发生在 create 之前；case_id 不建外键，探测数据不该因
--       工单缺失而整条丢失；up_bps/down_bps 为 NULL 表示未测（不可用 0 冒充）。
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS log_collect_network_probe (
    probe_id uuid NOT NULL DEFAULT gen_random_uuid(),
    case_id varchar(20),
    task_id uuid,
    trace_id varchar(64),
    upload_mode varchar(16),
    target varchar(16) NOT NULL,
    reachable boolean NOT NULL DEFAULT false,
    sample_count integer NOT NULL DEFAULT 0,
    loss_rate numeric(5, 4),
    rtt_min_ms integer,
    rtt_avg_ms integer,
    rtt_max_ms integer,
    jitter_ms integer,
    dns_ms integer,
    connect_ms integer,
    http_code integer,
    up_bps bigint,
    down_bps bigint,
    grade varchar(16) NOT NULL DEFAULT 'unknown',
    advice text,
    samples jsonb NOT NULL DEFAULT '[]'::jsonb,
    bridge_version varchar(32),
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT log_collect_network_probe_pkey PRIMARY KEY (probe_id),
    CONSTRAINT fk_lcnp_task FOREIGN KEY (task_id) REFERENCES log_collect_task (task_id) ON DELETE CASCADE,
    CONSTRAINT ck_lcnp_target CHECK ((target)::text = ANY ((ARRAY['log_server'::character varying, 'platform_data'::character varying])::text[])),
    CONSTRAINT ck_lcnp_grade CHECK ((grade)::text = ANY ((ARRAY['good'::character varying, 'fair'::character varying, 'poor'::character varying, 'unknown'::character varying])::text[])),
    CONSTRAINT ck_lcnp_sample_count CHECK (sample_count >= 0),
    CONSTRAINT ck_lcnp_loss_rate CHECK ((loss_rate IS NULL) OR (loss_rate >= 0 AND loss_rate <= 1))
);

COMMENT ON TABLE log_collect_network_probe IS '下发前网络质量探测：分目标记录稳定性/带宽/分级，供客户提示与管理端排查';
COMMENT ON COLUMN log_collect_network_probe.target IS 'log_server=节点到日志服务器 5888；platform_data=节点到平台数据面 4443';
COMMENT ON COLUMN log_collect_network_probe.loss_rate IS '失败采样占比（0-1）；NULL 表示未采样';
COMMENT ON COLUMN log_collect_network_probe.jitter_ms IS 'RTT 抖动（相邻样本差绝对均值），毫秒';
COMMENT ON COLUMN log_collect_network_probe.up_bps IS '上行带宽（bit/s）；NULL 表示未测或目标不可达，禁止用 0 冒充';
COMMENT ON COLUMN log_collect_network_probe.down_bps IS '下行带宽（bit/s）；NULL 语义同上';
COMMENT ON COLUMN log_collect_network_probe.grade IS 'good/fair/poor/unknown：仅按与当前 upload_mode 相关的目标判定';
COMMENT ON COLUMN log_collect_network_probe.advice IS '面向客户的建议文案（切模式/换网络/缩时间范围），不阻断流程';

CREATE INDEX IF NOT EXISTS idx_lcnp_case
    ON log_collect_network_probe (case_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_lcnp_task
    ON log_collect_network_probe (task_id, created_at DESC);


-- ------------------------------------------------------------
-- 表: log_collect_transfer_metric  [模块: case-service]
-- 说明: 逐跳传输采样（拉取/上传/代传）。只存窄列，速率与 ETA 在桥侧算好再上报：
--       多副本 case-service 用「相邻两条 DB 记录」算速率会因乱序/重复/多端而失真。
-- 约束: (task_id, seq) 唯一，seq 由桥侧单调递增，天然幂等；终态后按保留策略降采样。
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS log_collect_transfer_metric (
    id uuid NOT NULL DEFAULT gen_random_uuid(),
    task_id uuid NOT NULL,
    trace_id varchar(64),
    seq bigint NOT NULL,
    stage varchar(16) NOT NULL,
    bytes_done bigint NOT NULL DEFAULT 0,
    bytes_total bigint,
    percent numeric(5, 2),
    elapsed_ms bigint,
    rate_bps bigint,
    eta_sec integer,
    stalled boolean NOT NULL DEFAULT false,
    source varchar(16) NOT NULL DEFAULT 'bridge',
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT log_collect_transfer_metric_pkey PRIMARY KEY (id),
    CONSTRAINT fk_lctm_task FOREIGN KEY (task_id) REFERENCES log_collect_task (task_id) ON DELETE CASCADE,
    CONSTRAINT ck_lctm_stage CHECK ((stage)::text = ANY ((ARRAY['waiting'::character varying, 'fetching'::character varying, 'uploading'::character varying, 'relaying'::character varying])::text[])),
    CONSTRAINT ck_lctm_source CHECK ((source)::text = ANY ((ARRAY['bridge'::character varying, 'platform'::character varying])::text[])),
    CONSTRAINT ck_lctm_bytes CHECK (bytes_done >= 0),
    CONSTRAINT ck_lctm_percent CHECK ((percent IS NULL) OR (percent >= 0 AND percent <= 100))
);

COMMENT ON TABLE log_collect_transfer_metric IS '逐跳传输采样：阶段/字节/百分比/耗时/速率/ETA，供实时展示与云端留存';
COMMENT ON COLUMN log_collect_transfer_metric.seq IS '桥侧单调递增序号，幂等键；重传同一 seq 视为同一采样';
COMMENT ON COLUMN log_collect_transfer_metric.rate_bps IS 'EMA 平滑后的瞬时速率（bit/s），由桥侧计算，服务端不重算';
COMMENT ON COLUMN log_collect_transfer_metric.eta_sec IS '预计剩余秒数；NULL 表示不可估算（速率<=0 或总量未知）';
COMMENT ON COLUMN log_collect_transfer_metric.stalled IS '超过停滞阈值无字节增量；为 true 时界面冻结 ETA 并显示已停滞时长';

CREATE UNIQUE INDEX IF NOT EXISTS uq_lctm_task_seq
    ON log_collect_transfer_metric (task_id, seq);

CREATE INDEX IF NOT EXISTS idx_lctm_task_created
    ON log_collect_transfer_metric (task_id, created_at DESC);


-- ------------------------------------------------------------
-- 表: log_collect_process_log  [模块: case-service]
-- 说明: 采集进程日志回传（各采集主机 /sf/log/today/acli/plugins/log_collect/ 下的文件）。
--       成功与失败都要有：失败时目录可能根本没有文件，此时落一条 status=empty，
--       以区分「没日志」与「没回传」——否则云端无法判断证据是缺失还是未采集。
-- 约束: content_gz 为 gzip 压缩后的原始字节（base64 传输后落库），单文件与单任务
--       均有上限，超限截断并置 truncated；唯一键保证重试幂等。
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS log_collect_process_log (
    log_id uuid NOT NULL DEFAULT gen_random_uuid(),
    task_id uuid NOT NULL,
    case_id varchar(20) NOT NULL,
    trace_id varchar(64),
    host varchar(64) NOT NULL,
    path text NOT NULL,
    size bigint NOT NULL DEFAULT 0,
    sha256 char(64),
    content_gz bytea,
    truncated boolean NOT NULL DEFAULT false,
    status varchar(16) NOT NULL DEFAULT 'ok',
    error text,
    collected_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    -- 采集轮次：init=下发后初始化轮，terminal=成功终态，terminal_failed=失败/取消终态
    phase varchar(20) NOT NULL DEFAULT 'terminal',
    CONSTRAINT log_collect_process_log_pkey PRIMARY KEY (log_id),
    CONSTRAINT fk_lcpl_task FOREIGN KEY (task_id) REFERENCES log_collect_task (task_id) ON DELETE CASCADE,
    CONSTRAINT ck_lcpl_status CHECK ((status)::text = ANY ((ARRAY['ok'::character varying, 'empty'::character varying, 'error'::character varying])::text[])),
    CONSTRAINT ck_lcpl_size CHECK (size >= 0)
);

COMMENT ON TABLE log_collect_process_log IS '采集进程日志回传：各主机 acli log_collect 目录文件，用于云端直接分析';
COMMENT ON COLUMN log_collect_process_log.host IS '采集主机 IP；empty 记录用于标记「目录为空」';
COMMENT ON COLUMN log_collect_process_log.content_gz IS 'gzip 压缩内容；empty 记录为 NULL';
COMMENT ON COLUMN log_collect_process_log.truncated IS '是否因单文件/单任务上限被截断';
COMMENT ON COLUMN log_collect_process_log.status IS 'ok=有内容；empty=目录或文件为空；error=读取失败（error 列给原因）';

-- 唯一键带 phase：同一文件不同轮次内容不同/相同都要各自保留，
-- 否则 init 轮的安装日志会被终态轮的同名文件 ON CONFLICT DO NOTHING 吞掉。
CREATE UNIQUE INDEX IF NOT EXISTS uq_lcpl_task_host_path_digest
    ON log_collect_process_log (task_id, host, path, COALESCE(sha256, ''::bpchar), phase);

CREATE INDEX IF NOT EXISTS idx_lcpl_task
    ON log_collect_process_log (task_id, created_at DESC);


-- ------------------------------------------------------------
-- 表: dsh_diagnosis_session  [模块: case-service]
-- 说明: DSH（DeepSeek Harness）诊断会话的只读归档，把「AI 到底怎么诊断的」变成工单证据。
--       DSH 是 Agent 运行时而非诊断服务：会话唯一真源是容器内
--       $DSH_HOME/sessions/<workspace>/<session-id>/session.v4.jsonl.zstd（多帧 zstd 流），
--       平台不参与推理，只负责解析成「完整对话（含工具调用摘要）+ 最终结论」并挂到工单上。
-- 约束: session_id 全局唯一，是重复解析的幂等键；case_id 允许为空——会话内容里找不到工单号时
--       宁可保留「未关联」，也不猜一个工单把别人的诊断挂错。
--       case_id 刻意不建外键：DSH 会话可能引用本平台不存在的工单号（现场测试号、其他环境号），
--       外键会让这类会话整条入库失败，从而丢掉诊断证据本身。
--       messages 是快照而非日志：写入侧按条数与总字节截断，保留可读性优先于全量。
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS dsh_diagnosis_session (
    id uuid NOT NULL DEFAULT gen_random_uuid(),
    session_id varchar(120) NOT NULL,
    case_id varchar(20),
    title text,
    workspace varchar(255),
    agent_preset varchar(64),
    started_at timestamptz,
    last_activity_at timestamptz,
    message_count integer NOT NULL DEFAULT 0,
    tool_call_count integer NOT NULL DEFAULT 0,
    conclusion_markdown text,
    messages jsonb NOT NULL DEFAULT '[]'::jsonb,
    truncated boolean NOT NULL DEFAULT false,
    binding_source varchar(16) NOT NULL DEFAULT 'none',
    source_path text NOT NULL,
    source_size bigint NOT NULL DEFAULT 0,
    source_mtime timestamptz,
    content_sha256 varchar(64),
    trace_id varchar(64),
    ingested_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT dsh_diagnosis_session_pkey PRIMARY KEY (id),
    CONSTRAINT uq_dsh_diagnosis_session_session_id UNIQUE (session_id),
    CONSTRAINT ck_dsh_diagnosis_session_binding_source CHECK ((binding_source)::text = ANY ((ARRAY['wecom_marker'::character varying, 'cwd'::character varying, 'first_user'::character varying, 'title'::character varying, 'none'::character varying])::text[]))
);

COMMENT ON TABLE dsh_diagnosis_session IS 'DSH 诊断会话归档 — 平台侧唯一的「AI 诊断过程与结论」证据；真源为 DSH 会话文件，本表是可检索投影';
COMMENT ON COLUMN dsh_diagnosis_session.session_id IS 'DSH 会话 ID（sessions/<workspace>/<session-id> 的最后一段），重复解析的幂等键';
COMMENT ON COLUMN dsh_diagnosis_session.case_id IS '关联工单号；为空表示未识别，不展示在工单详情（避免错挂）';
COMMENT ON COLUMN dsh_diagnosis_session.title IS 'DSH 会话标题（session/title 事件）；用户未命名时可能只是首条消息摘要';
COMMENT ON COLUMN dsh_diagnosis_session.workspace IS '会话工作目录（session 头的 cwd）；当前为 /data/tickets';
COMMENT ON COLUMN dsh_diagnosis_session.agent_preset IS 'DSH agent preset（session 头的 agentPreset）';
COMMENT ON COLUMN dsh_diagnosis_session.started_at IS '会话创建时间（session 头 createdAt）';
COMMENT ON COLUMN dsh_diagnosis_session.last_activity_at IS '最后一条事件时间，用于判断会话是否仍在进行';
COMMENT ON COLUMN dsh_diagnosis_session.message_count IS '归档的用户/助手消息条数（不含工具调用事件）';
COMMENT ON COLUMN dsh_diagnosis_session.tool_call_count IS '归档的工具调用次数，用于快速判断「有没有真的看过日志」';
COMMENT ON COLUMN dsh_diagnosis_session.conclusion_markdown IS '最终结论：最后一条助手回复全文（DSH 05-report 阶段输出 Markdown 报告）';
COMMENT ON COLUMN dsh_diagnosis_session.messages IS '完整对话快照：[{seq,role,text,name,tool_calls,is_error,time}]；写入侧按单条长度与总条数上限截断';
COMMENT ON COLUMN dsh_diagnosis_session.truncated IS '对话是否因超限被截断；true 时快照末尾会有一条 system 提示，结论不受影响';
COMMENT ON COLUMN dsh_diagnosis_session.binding_source IS '工单号识别依据：wecom_marker=首条消息里的 log task directory；cwd=工作目录；first_user/title=文本唯一命中；none=未识别';
COMMENT ON COLUMN dsh_diagnosis_session.source_path IS '会话文件绝对路径（宿主挂载点下），用于增量重解析';
COMMENT ON COLUMN dsh_diagnosis_session.source_size IS '上次解析时的压缩文件字节数';
COMMENT ON COLUMN dsh_diagnosis_session.source_mtime IS '上次解析时的文件 mtime；size+mtime 未变即跳过';
COMMENT ON COLUMN dsh_diagnosis_session.content_sha256 IS '解压后正文 sha256，用于判断「文件变了但内容没变」';
COMMENT ON COLUMN dsh_diagnosis_session.trace_id IS '入库链路的 trace_id，便于与日志对照';
COMMENT ON COLUMN dsh_diagnosis_session.ingested_at IS '最后一次成功解析入库时间';
COMMENT ON COLUMN dsh_diagnosis_session.created_at IS '记录创建时间';
COMMENT ON COLUMN dsh_diagnosis_session.updated_at IS '记录更新时间（由服务端写入）';

CREATE INDEX IF NOT EXISTS idx_dsh_diagnosis_session_case
    ON dsh_diagnosis_session (case_id, started_at DESC)
    WHERE case_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_dsh_diagnosis_session_source_path
    ON dsh_diagnosis_session (source_path);

CREATE INDEX IF NOT EXISTS idx_dsh_diagnosis_session_activity
    ON dsh_diagnosis_session (last_activity_at DESC);

-- ============================================================================
-- acli 插件管理（规格事实源）：插件档案 / 不可变规格
-- 旧下发链路的环境表与下发任务表已随链路收口删除（D1）：插件到达节点由
-- 客户侧 acli_sync 第二阶段拉取 manifest 驱动，平台不再登记部署任务。
-- ============================================================================

CREATE TABLE IF NOT EXISTS acli_plugin (
    plugin_name varchar(64) NOT NULL,
    display_name varchar(200) NOT NULL DEFAULT '',
    update_mode varchar(24) NOT NULL DEFAULT 'third_party',
    desired_spec_hash varchar(64) NOT NULL DEFAULT '',
    enabled boolean NOT NULL DEFAULT true,
    created_by varchar(128) NOT NULL DEFAULT '',
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT acli_plugin_pkey PRIMARY KEY (plugin_name)
);
COMMENT ON TABLE acli_plugin IS 'acli 插件档案；desired_spec_hash 指向当前期望 revision，节点收敛由 acli_sync 第二阶段拉 manifest 完成';

CREATE TABLE IF NOT EXISTS acli_plugin_spec (
    spec_id uuid NOT NULL DEFAULT gen_random_uuid(),
    plugin_name varchar(64) NOT NULL,
    revision integer NOT NULL,
    spec_json jsonb NOT NULL,
    spec_hash varchar(64) NOT NULL,
    validation jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_by varchar(128) NOT NULL DEFAULT '',
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT acli_plugin_spec_pkey PRIMARY KEY (spec_id),
    CONSTRAINT uq_acli_plugin_spec_hash UNIQUE (spec_hash),
    CONSTRAINT uq_acli_plugin_spec_revision UNIQUE (plugin_name, revision)
);
COMMENT ON TABLE acli_plugin_spec IS 'acli 插件不可变规格版本；spec_hash 覆盖规范化 spec 与全部文件字节';

-- 旧下发链路（环境表/下发任务表）随链路收口 D1 删除；DROP 供已初始化库收敛。
DROP TABLE IF EXISTS acli_plugin_deployment;
DROP TABLE IF EXISTS acli_plugin_environment;
ALTER TABLE acli_plugin DROP COLUMN IF EXISTS current_spec_hash;
ALTER TABLE acli_plugin DROP COLUMN IF EXISTS last_deploy_status;
ALTER TABLE acli_plugin DROP COLUMN IF EXISTS last_deploy_at;

-- ------------------------------------------------------------
-- 日志收集唯一调用链索引（2026-11-14，PR #1510）
-- 说明：五张日志收集表此前都已有 trace_id 列，但只有 bridge_execution_logs 建了索引，
--       「按一条调用链复原全路径」在证据表上会全表扫描。这里补齐索引；任务表另加
--       error_code 索引，便于按码给出可对账数字（口径层与展示层共用一份契约）。
-- ------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_log_collect_task_trace
    ON log_collect_task (trace_id);

CREATE INDEX IF NOT EXISTS idx_log_collect_task_error_code
    ON log_collect_task (error_code);

CREATE INDEX IF NOT EXISTS idx_lcam_trace
    ON log_collect_artifact_manifest (trace_id);

CREATE INDEX IF NOT EXISTS idx_lcnp_trace
    ON log_collect_network_probe (trace_id);

CREATE INDEX IF NOT EXISTS idx_lctm_trace
    ON log_collect_transfer_metric (trace_id);

CREATE INDEX IF NOT EXISTS idx_lcpl_trace
    ON log_collect_process_log (trace_id);
