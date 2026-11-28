-- 071：日志收集三域状态机字段与多客户端接管表
--
-- 背景（2026-11-29 三域状态机重构 Phase 2）：
--   1. 支持 log-server 手工上传归档自动补录到 HTP（task_source='manual_log_server'），并用跨改名
--      稳定的 archive_bind_key 配合部分唯一索引保证并发回填幂等、不重复建行；
--   2. 为 log_collect_task 增加 current_stage（S1–S6）显式运行阶段快照；
--   3. 新增 case_log_collect_client 表：记录单个工单对接的全部客户端信息，并通过
--      部分唯一索引 uq_case_log_collect_active_client 物理保证同一工单最多只有
--      一个唯一生效客户端（is_active=true），支持跨浏览器/换设备 SSH 验真接管。
--
-- 安全与幂等：
--   1. 兼容存量库两趟迁移（预迁移时若目标表尚未由 Atlas 创建，安全跳过并在最终迁移收敛）；
--   2. 表达式与 database/desired_schema.sql 逐字同形，确保 Atlas schema diff 零漂移；
--   3. 所有新表强制包含 trace_id 唯一调用链列。
--
-- 唯一调用链标记：log-collect-state-machine-20261129

BEGIN;

DO $$
BEGIN
    IF to_regclass('public.log_collect_task') IS NOT NULL THEN
        ALTER TABLE log_collect_task
            ADD COLUMN IF NOT EXISTS task_source varchar(32) NOT NULL DEFAULT 'platform',
            ADD COLUMN IF NOT EXISTS current_stage varchar(8),
            ADD COLUMN IF NOT EXISTS archive_bind_key varchar(128);

        ALTER TABLE log_collect_task
            DROP CONSTRAINT IF EXISTS ck_log_collect_task_source;
        ALTER TABLE log_collect_task
            ADD CONSTRAINT ck_log_collect_task_source
            CHECK ((task_source)::text = ANY ((ARRAY['platform'::character varying, 'manual_log_server'::character varying, 'adopted_acli'::character varying])::text[]));

        ALTER TABLE log_collect_task
            DROP CONSTRAINT IF EXISTS ck_log_collect_current_stage;
        ALTER TABLE log_collect_task
            ADD CONSTRAINT ck_log_collect_current_stage
            CHECK ((current_stage IS NULL) OR ((current_stage)::text = ANY ((ARRAY['S1'::character varying, 'S2'::character varying, 'S3'::character varying, 'S4'::character varying, 'S5'::character varying, 'S6'::character varying])::text[])));

        CREATE UNIQUE INDEX IF NOT EXISTS uq_log_collect_task_case_archive_bind_key
            ON log_collect_task (case_id, archive_bind_key)
            WHERE (archive_bind_key IS NOT NULL);
    END IF;

    IF to_regclass('public."case"') IS NOT NULL THEN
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

        CREATE UNIQUE INDEX IF NOT EXISTS uq_case_log_collect_active_client
            ON case_log_collect_client (case_id)
            WHERE (is_active = true);

        CREATE INDEX IF NOT EXISTS idx_case_log_collect_client_case
            ON case_log_collect_client (case_id, is_active DESC, last_seen_at DESC);
    END IF;
END
$$;

COMMIT;
