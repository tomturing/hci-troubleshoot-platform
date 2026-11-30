-- 072：节点清单为空（spc_hosts_unknown）历史失败的精确定位
--
-- 背景（2026-11-30 Q2026113000107）：
--   ips=all 时桥侧 SpcNodeList 返回空，spcTargetSet 报「节点清单为空，无法确定要写
--   哪些节点」。桥的 ValidationErrorCode 没有这个短名的分支，回传的 error_code 是空，
--   平台按文案推导又没有任何规则命中，最终落 LC-PLATFORM-011（未归因）。
--   于是客户的配置问题被面板显示成「平台故障」，连"该怎么处理"都无从判断。
--
-- 为什么新增 072 而不是改 062/064：
--   062/064 已在 staging 执行过（migration_history 按 version 跳过，改文件不会重跑）。
--   062/064 里同步补上是为全新库准备的同源规则表；存量库的实际订正只能由本迁移完成。
--
-- 语义（沿用 064 的订正原则）：
--   a. 只订正 error_code = 'LC-PLATFORM-011' 的行——011 是"推导不出来"的占位码，
--      本身不含语义，精化它不会覆盖桥回报的精确码；
--   b. 旧码写进 detail.error_code_derivation.before_code，可逐行核对/回滚；
--   c. 幂等：订正后不再命中 011，重复执行无副作用；
--   d. 匹配不到的行保持原样——宁可留 011，也不猜测。
--
-- 规则来源：contracts/log_collect_display.json 的 attribution_rules 尾部三条，
-- 与 backend/case-service/app/services/log_collect_attribution_rules_generated.py 同源。
--
-- 唯一调用链标记：log-collect-errorcode-spc-hosts-20261130

BEGIN;

-- Step 1: 新增规则（临时表：仅本事务可见，不给 Atlas 声明式 schema 留表）
CREATE TEMP TABLE lc_error_rules_spc_hosts (
    ord integer NOT NULL,
    needle text NOT NULL,
    code text NOT NULL
) ON COMMIT DROP;

INSERT INTO lc_error_rules_spc_hosts (ord, needle, code) VALUES
        (1, '节点清单为空', 'LC-SPC-012'),
        (2, '非法主机 IP', 'LC-PLUGIN-004'),
        (3, '未指定目标主机', 'LC-PLUGIN-004');

-- Step 2: 011（未归因占位码）→ 具体码
WITH targets AS (
    SELECT t.task_id, COALESCE(t.error_message, '') AS msg
    FROM log_collect_task t
    WHERE t.error_code = 'LC-PLATFORM-011'
      AND COALESCE(t.error_message, '') <> ''
),
matched AS (
    -- DISTINCT ON 取 ord 最小者 = 规则表里最靠前（最具体）的命中
    SELECT DISTINCT ON (g.task_id) g.task_id, r.code
    FROM targets g
    JOIN lc_error_rules_spc_hosts r ON strpos(g.msg, r.needle) > 0
    ORDER BY g.task_id, r.ord
)
UPDATE log_collect_task t
SET error_code = m.code,
    detail = jsonb_set(
        COALESCE(t.detail, '{}'::jsonb),
        '{error_code_derivation}',
        COALESCE(t.detail -> 'error_code_derivation', '{}'::jsonb)
        || jsonb_build_object(
            'before_code', 'LC-PLATFORM-011',
            'code', m.code,
            'source', 'spc_hosts_fix_072',
            'trace', 'log-collect-errorcode-spc-hosts-20261130'
        )
    ),
    updated_at = now()
FROM matched m
WHERE t.task_id = m.task_id;

COMMIT;
