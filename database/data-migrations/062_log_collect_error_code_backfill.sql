-- 062：失败任务 error_code 历史回填（失败必有码）
--
-- 背景（2026-11-12 staging，近 30 天）：
--   118 个失败任务里 76 个（64.4%）error_code 为空，只能靠 error_message 人肉猜原因，
--   面板无法按码聚合、告警与重试分级全部失效。代码侧已在保存边界收口
--   （LogCollectService.attribute_failure），本迁移把历史欠账一次性补齐。
--
-- 规则来源：
--   backend/case-service/app/services/log_collect_error_attribution.py 的 _RULES。
--   SQL 无法 import Python，故此处复制同一张有序规则表；两边一致性由
--   tests/unit/test_log_collect_error_attribution.py 解析本文件强校验，
--   任何一侧改动而另一侧未同步都会让 CI 失败。
--
-- 语义：
--   「没有原因」也是一种需要被看见的状态。匹配不到规则时落 LC-PLATFORM-011
--   （未归因兜底码），而不是留空——留空等于永久放弃归因。
--
-- 安全措施：
--   1. 备份走**行内快照**（旧码与判定所用文案写进 detail.error_code_derivation.before）；
--      不新建备份表：项目用 Atlas 声明式 schema 做门禁与部署，额外的表会让 diff 门禁失败，
--      且 db-migrate.sh 的 atlas schema apply 会把它 DROP 掉——备份反而最先被销毁；
--   2. 只补空（error_code IS NULL），绝不覆盖上游已有的精确包装码；
--   3. detail 里写回填审计，事后可区分「上游产生的码」与「按文案推导的码」。
--
-- 唯一调用链标记：log-collect-errorcode-backfill-20261112

BEGIN;

-- Step 1: 落地规则表（临时表：Step 2/3 共用，避免复制两份规则造成漂移）
-- 顺序即优先级：具体规则必须排在泛化规则之前（DISTINCT ON + ord 取最小命中）。
CREATE TEMP TABLE lc_error_rules (ord int PRIMARY KEY, needle text NOT NULL, code text NOT NULL)
ON COMMIT DROP;

INSERT INTO lc_error_rules (ord, needle, code) VALUES
        (1, '场景清单目录缺失', 'LC-SPC-001'),
        (2, '场景清单目录不唯一', 'LC-SPC-002'),
        (3, '场景清单备份回读不一致', 'LC-SPC-003'),
        (4, '场景清单备份失败', 'LC-SPC-003'),
        (5, '场景清单写入后校验不一致', 'LC-SPC-004'),
        (6, '场景清单写入被拒绝', 'LC-SPC-004'),
        (7, '场景清单写入失败', 'LC-SPC-004'),
        (8, '场景清单文件缺失', 'LC-SPC-009'),
        (9, '场景清单回滚失败', 'LC-SPC-005'),
        (10, '节点 SSH 认证失败', 'LC-SPC-007'),
        (11, '节点命令执行超时', 'LC-SPC-008'),
        (12, '节点 SSH 连接失败', 'LC-SPC-006'),
        (13, '场景清单写入未通过', 'LC-SPC-010'),
        (14, '场景未能写入全部目标节点', 'LC-SPC-010'),
        (15, '收集专项', 'LC-PLUGIN-016'),
        (16, '节点上没有所选专项', 'LC-PLUGIN-016'),
        (17, '未建立采集任务', 'LC-PLUGIN-015'),
        (18, '存储目录不可写', 'LC-PLATFORM-007'),
        (19, '不可写', 'LC-PLATFORM-007'),
        (20, '存储空间不足', 'LC-PLATFORM-008'),
        (21, '判定为僵尸会话已清理', 'LC-PLATFORM-013'),
        (22, '平台收尾失败', 'LC-PLATFORM-012'),
        (23, 'INTERNAL_ERROR', 'LC-PLATFORM-012'),
        (24, '服务内部错误', 'LC-PLATFORM-012'),
        (25, 'status code 5', 'LC-PLATFORM-012'),
        (26, '与 terminal_bridge 的连接已断开', 'LC-PLATFORM-010'),
        (27, 'bridge 连接已断开', 'LC-PLATFORM-010'),
        (28, '客户机还有其它交付任务', 'LC-TRANSFER-009'),
        (29, '并发容量不足', 'LC-TRANSFER-009'),
        (30, '客户机磁盘空间不足', 'LC-TRANSFER-008'),
        (31, '临时目录空间不足', 'LC-TRANSFER-008'),
        (32, '写入本地文件失败', 'LC-TRANSFER-008'),
        (33, '%TEMP%', 'LC-TRANSFER-008'),
        -- 不再用 /sf/data/local 路径泛化匹配：旧包守卫也带这个路径，会误判成磁盘不足。
        (34, '磁盘空间不足', 'LC-ENV-004'),
        (35, '可用空间', 'LC-ENV-004'),
        (36, 'SSH 会话不存在', 'LC-ENV-006'),
        (37, 'ssh_connect', 'LC-ENV-006'),
        (38, '需重新连接节点', 'LC-ENV-006'),
        (39, '重新连接 SSH', 'LC-ENV-006'),
        (40, '交付需要重新认证', 'LC-ENV-006'),
        (41, 'SSH 认证失败', 'LC-ENV-007'),
        (42, '节点离线', 'LC-ENV-008'),
        (43, 'host offline', 'LC-ENV-008'),
        (44, '日志服务器不可达', 'LC-ENV-005'),
        (45, 'acli: command not found', 'LC-EXEC-003'),
        (46, '未知的命令或者命名空间', 'LC-EXEC-003'),
        (47, 'plugin: no such file', 'LC-EXEC-003'),
        (48, '命令返回非零', 'LC-EXEC-003'),
        (49, '命令执行超时', 'LC-EXEC-002'),
        (50, 'SSH 等待结果失败', 'LC-EXEC-005'),
        (51, '下载安装包失败', 'LC-INSTALL-002'),
        (52, '安装包上传到 HCI 失败', 'LC-INSTALL-004'),
        (53, 'acli 安装命令失败', 'LC-INSTALL-005'),
        (54, '安装后版本验证失败', 'LC-INSTALL-006'),
        (55, '落盘校验失败', 'LC-INSTALL-007'),
        (56, '已有进行中的任务', 'LC-PLUGIN-007'),
        (57, '正在执行', 'LC-PLUGIN-007'),
        (58, '已有采集在跑', 'LC-PLUGIN-007'),
        (59, '节点上已无任务', 'LC-PLUGIN-008'),
        (60, '任务不存在', 'LC-PLUGIN-008'),
        (61, '未找到对应的日志收集任务', 'LC-PLUGIN-008'),
        (62, '采集未完成', 'LC-PLUGIN-010'),
        (63, '日志采集执行失败', 'LC-PLUGIN-010'),
        (64, '取消采集失败', 'LC-PLUGIN-011'),
        (65, '部分主机采集失败', 'LC-PLUGIN-012'),
        (66, '源包已变化', 'LC-TRANSFER-010'),
        (67, '源包仍在写入', 'LC-TRANSFER-010'),
        (68, '仍未写完', 'LC-TRANSFER-010'),
        (69, '会话已被新代替代', 'LC-TRANSFER-010'),
        (70, '上传会话大小不一致', 'LC-TRANSFER-010'),
        (71, '按新基线重建', 'LC-TRANSFER-010'),
        (72, '压缩包不存在', 'LC-TRANSFER-001'),
        (73, '源包可能已被清理', 'LC-TRANSFER-001'),
        (74, '本地副本不存在', 'LC-TRANSFER-001'),
        (75, '未找到采集产物', 'LC-TRANSFER-001'),
        (76, '校验和不一致', 'LC-TRANSFER-002'),
        (77, '上传令牌失效', 'LC-TRANSFER-004'),
        (78, '缺少上传令牌', 'LC-TRANSFER-004'),
        (79, '上传中断', 'LC-TRANSFER-003'),
        (80, '分块上传失败', 'LC-TRANSFER-003'),
        (81, '片）', 'LC-TRANSFER-003'),
        (82, '无法确认日志包', 'LC-TRANSFER-006'),
        (83, '归档核验未通过', 'LC-TRANSFER-007'),
        (84, '直传归档核验', 'LC-TRANSFER-007'),
        (85, '归档到日志服务器失败', 'LC-TRANSFER-003'),
        (86, '超时', 'LC-EXEC-002'),
        (87, '早于本次采集开始', 'LC-TRANSFER-011'),
        (88, '上一次任务的产物', 'LC-TRANSFER-011'),
        (89, '节点上的压缩包', 'LC-TRANSFER-011'),
        -- 89/90：节点缺 stat/ls 的探测结论单列。放在表尾而非 LC-ENV-008 后面，
        -- 因为这两条 needle 足够长且完整（"缺少探测命令"），不会被前面的泛化规则抢占；
        -- 若将来 message 改用「无法确认日志包」开头，必须先把它前移到 LC-TRANSFER-006 之前，
        -- 否则历史回填会继续落成 LC-TRANSFER-006。
        (90, '缺少探测命令', 'LC-ENV-009'),
        (91, '探测命令不可用', 'LC-ENV-009'),
        -- 91/92：交付会话失效（no-session）按细分码归因，不再落 LC-PLATFORM-011。
        -- 放表尾的原因同 89/90：needle 足够长，不会被"超时/会话"等泛规则抢占；
        -- 若将来文案改成只保留"无响应"，必须把它前移到 LC-EXEC-002 之前。
        (92, 'no-session', 'LC-TRANSFER-015'),
        (93, '节点命令连续', 'LC-TRANSFER-015'),
        -- 93/94：ips=all 时节点清单拿不到。93 是桥侧新文案（清单获取失败，
        -- 含 acli 输出被校验拒绝），94 保留旧文案兼容存量；此前无规则可匹配，
        -- 失败全落 LC-PLATFORM-011 被显示成"平台故障"。
        (94, '节点清单获取失败', 'LC-SPC-012'),
        (95, '节点清单为空', 'LC-SPC-012'),
        -- 95/96：同一函数里的输入校验分支，按"输入非法"归因而不是未归因。
        (96, '非法主机 IP', 'LC-PLUGIN-004'),
        (97, '未指定目标主机', 'LC-PLUGIN-004');

WITH targets AS (
    SELECT
        t.task_id,
        -- 归因顺序遵守「谁失败谁出码」：采集失败看 error_message，
        -- 采集已 completed 但交付失败看 delivery_error。
        CASE
            WHEN t.status = 'failed' THEN COALESCE(t.error_message, '')
            ELSE COALESCE(t.delivery_error, t.error_message, '')
        END AS msg
    FROM log_collect_task t
    WHERE (
            t.error_code IS NULL
            -- 允许「上次回填成未归因、本次规则已能识别」的行被重新归因：
            -- 规则只会越补越细，若不能重跑，第一批历史数据会永远停在 011。
            OR (
                t.error_code = 'LC-PLATFORM-011'
                AND COALESCE(t.detail -> 'error_code_derivation' ->> 'source', '') LIKE 'backfill_062%'
            )
        )
      AND (t.status = 'failed' OR t.delivery_status = 'failed')
),
matched AS (
    -- DISTINCT ON 取 ord 最小者 = 规则表里最靠前（最具体）的命中
    SELECT DISTINCT ON (g.task_id) g.task_id, r.code, r.needle, g.msg
    FROM targets g
    JOIN lc_error_rules r ON strpos(g.msg, r.needle) > 0
    ORDER BY g.task_id, r.ord
)
UPDATE log_collect_task t
SET error_code = m.code,
    detail = jsonb_set(
        COALESCE(t.detail, '{}'::jsonb),
        '{error_code_derivation}',
        jsonb_build_object(
            'code', m.code,
            'source', 'backfill_062',
            'trace', 'log-collect-errorcode-backfill-20261112',
            'corrected_at', to_char(NOW() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
            -- 行内备份：旧码 + 判定所依据的文案 + 命中的规则，可据此复盘或回滚
            'before', jsonb_build_object(
                'error_code', t.error_code,
                'message', m.msg
            ),
            'matched', m.needle
        )
    ),
    updated_at = NOW()
FROM matched m
WHERE t.task_id = m.task_id;

-- Step 3: 兜底——仍无码的失败任务落「未归因」，绝不留空
UPDATE log_collect_task t
SET error_code = 'LC-PLATFORM-011',
    detail = jsonb_set(
        COALESCE(t.detail, '{}'::jsonb),
        '{error_code_derivation}',
        jsonb_build_object(
            'code', 'LC-PLATFORM-011',
            'source', 'backfill_062_unattributed',
            'trace', 'log-collect-errorcode-backfill-20261112',
            'corrected_at', to_char(NOW() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
            'before', jsonb_build_object(
                'error_code', t.error_code,
                'message', COALESCE(NULLIF(CASE WHEN t.status = 'failed' THEN t.error_message ELSE COALESCE(t.delivery_error, t.error_message) END, ''), '')
            )
        )
    ),
    updated_at = NOW()
WHERE (
        t.error_code IS NULL
        OR (
            t.error_code = 'LC-PLATFORM-011'
            AND COALESCE(t.detail -> 'error_code_derivation' ->> 'source', '') IN (
                'backfill_062', 'backfill_062_unattributed'
            )
        )
    )
  AND (t.status = 'failed' OR t.delivery_status = 'failed')
  -- 只处理规则仍未命中的行：已能识别的行由 Step 2 升级，不应被兜底码覆盖。
  AND NOT EXISTS (
      SELECT 1 FROM lc_error_rules r
      WHERE strpos(
          CASE
              WHEN t.status = 'failed' THEN COALESCE(t.error_message, '')
              ELSE COALESCE(t.delivery_error, t.error_message, '')
          END,
          r.needle
      ) > 0
  );

-- Step 4: 验证不变量——失败必有码
DO $verify$
DECLARE
    remaining int;
    unattributed int;
BEGIN
    SELECT count(*) INTO remaining
    FROM log_collect_task
    WHERE error_code IS NULL
      AND (status = 'failed' OR delivery_status = 'failed');

    SELECT count(*) INTO unattributed
    FROM log_collect_task
    WHERE error_code = 'LC-PLATFORM-011'
      AND (status = 'failed' OR delivery_status = 'failed');

    IF remaining > 0 THEN
        RAISE EXCEPTION '回填失败：仍有 % 个失败任务没有 error_code', remaining;
    END IF;
    RAISE NOTICE '回填完成：失败任务 error_code 空值 0 条，未归因 % 条', unattributed;
END $verify$;

COMMIT;