-- 073：上传令牌失效的历史失败从「上传中断 LC-TRANSFER-003」订正为 LC-TRANSFER-004
--
-- 背景（2026-12-04 Q2026120400084）：
--   分片 PUT 拿到 HTTP 401 时，桥把它包成「上传中断（已传 N/M 片）: 上传令牌失效
--   （HTTP 401）」，平台按文案推导时，「上传中断」这条规则排在更靠前的位置，
--   于是整条失败被归成 LC-TRANSFER-003（分块上传失败：归因指向"网络中断、
--   可重试续传"），而真实原因是**上传令牌被新一代会话作废**。
--   两者处置方向完全不同：003 让人反复点重试（每次重试又推进代际、再作废一次），
--   004 才指向"续传状态异常"。
--
-- 为什么新增 073 而不是改 062：
--   062 已在 staging 执行过（migration_history 按 version 跳过，改文件不会重跑）。
--   062 里同步补上两条更靠前的规则是为全新库准备的同源规则表；存量库只能由本迁移订正。
--
-- 语义（沿用 064/072 的订正原则）：
--   a. 只订正 error_code = 'LC-TRANSFER-003' 且文案明确含「上传令牌失效/缺少上传令牌」
--      的行——003 在 2026-12-04 之前是这类失败的唯一落点，精化它不会覆盖桥回报的精确码；
--   b. 旧码写进 detail.error_code_derivation.before_code，可逐行核对/回滚；
--   c. 幂等：订正后不再命中 003，重复执行无副作用；
--   d. 匹配不到的行保持原样——宁可留 003，也不猜测。
--
-- 规则来源：contracts/log_collect_display.json 的 attribution_rules（两条 needle
-- 均为「上传令牌失效」「缺少上传令牌」），与
-- backend/case-service/app/services/log_collect_attribution_rules_generated.py 同源。
--
-- 唯一调用链标记：log-collect-errorcode-token-stale-20261204

BEGIN;

-- Step 1: 新增规则（临时表：仅本事务可见，不给 Atlas 声明式 schema 留表）
CREATE TEMP TABLE lc_error_rules_token_stale (
    ord integer NOT NULL,
    needle text NOT NULL,
    code text NOT NULL
) ON COMMIT DROP;

INSERT INTO lc_error_rules_token_stale (ord, needle, code) VALUES
        (1, '上传令牌失效', 'LC-TRANSFER-004'),
        (2, '缺少上传令牌', 'LC-TRANSFER-004');

-- Step 2: 003（被更宽泛的「上传中断」抢先命中）→ 004
WITH targets AS (
    SELECT t.task_id,
           COALESCE(t.error_message, '') AS error_message,
           COALESCE(t.delivery_error, '') AS delivery_error
    FROM log_collect_task t
    WHERE t.error_code = 'LC-TRANSFER-003'
),
matched AS (
    -- DISTINCT ON 取 ord 最小者 = 规则表里最靠前（最具体）的命中
    SELECT DISTINCT ON (g.task_id) g.task_id, r.code
    FROM targets g
    JOIN lc_error_rules_token_stale r
      ON strpos(g.error_message, r.needle) > 0
      OR strpos(g.delivery_error, r.needle) > 0
    ORDER BY g.task_id, r.ord
)
UPDATE log_collect_task t
SET error_code = m.code,
    detail = jsonb_set(
        COALESCE(t.detail, '{}'::jsonb),
        '{error_code_derivation}',
        COALESCE(t.detail -> 'error_code_derivation', '{}'::jsonb)
        || jsonb_build_object(
            'before_code', 'LC-TRANSFER-003',
            'code', m.code,
            'source', 'token_stale_fix_073',
            'trace', 'log-collect-errorcode-token-stale-20261204'
        )
    ),
    updated_at = now()
FROM matched m
WHERE t.task_id = m.task_id;

COMMIT;