-- 074：收集脚本库支持「同名脚本 + 多架构二进制」
--
-- 背景：
--   HCI 同时存在 x86_64（含海光 C86，uname -m 也报 x86_64）与 aarch64 两种架构。
--   同一个脚本名（如内含原生二进制的采集脚本）必须能同时持有两个架构的二进制，
--   下发时按目标节点架构选对那一份。
--
-- 第一性原理（为什么必须新增架构维度而不是另起一个 code）：
--   1. 节点上 acli 读的是 <插件目录>/script/<code> 这一个路径，同名意味着一台节点上
--      只能有一份字节。因此「同一个脚本名」是一个 code，架构是它内部的属性维度；
--      把架构拼进文件名会让场景清单里的 path 被写死成某个架构。
--   2. 原表 PK 是 (script_id, revision)：一个 code 只能存一份正文。要同时持有两份
--      二进制，必须把 arch 并入版本键，否则后保存的架构会覆盖前一个。
--
-- 语义（与既有「平台默认快照 / 覆写 / 版本历史」完全同构，只多一维）：
--   - arch = 'any'：架构无关内容（现存全部文本脚本都是 any），下发到任何架构；
--   - arch = 'x86_64' / 'aarch64'：架构专属变体，只下发给该架构的节点；
--   - 版本号按 (code, arch) 各自独立递增：改 x86_64 变体不影响 aarch64 的历史。
--
-- content 由 text 改为 bytea：ELF 含 NUL 与非 UTF-8 字节，text 列存不下。
-- 存量行全是 UTF-8 文本，convert_to(content,'UTF8') 逐字节转换，摘要口径不变。
--
-- 幂等：DDL 全部带 IF [NOT] EXISTS；数据回填只对 NULL 行生效。

BEGIN;

-- Step 1: 先加可空列 → 回填 → 再收紧 NOT NULL
ALTER TABLE log_collect_script ADD COLUMN IF NOT EXISTS arch varchar(16);
-- binary 是 PostgreSQL 保留字，列名必须加双引号，否则建表/改表报 syntax error。
ALTER TABLE log_collect_script ADD COLUMN IF NOT EXISTS "binary" boolean;

-- Step 2: 存量行都是架构无关的文本脚本（改列前 content 仍为 text）
UPDATE log_collect_script SET arch = 'any' WHERE arch IS NULL;
UPDATE log_collect_script SET "binary" = false WHERE "binary" IS NULL;

-- Step 3: 正文文本 → bytea。两条路径都要能跑：
--   - 存量库：data-migrations 跑在 Atlas 之前，content 仍是 text，需要 convert_to；
--   - 空库 CI：Atlas 已按 desired_schema 把 content 建成 bytea，此时再 convert_to
--     会报 convert_to(bytea, unknown) does not exist。故先判类型，仅 text 时转换。
DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_name = 'log_collect_script'
          AND column_name = 'content'
          AND data_type = 'text'
    ) THEN
        ALTER TABLE log_collect_script
            ALTER COLUMN content TYPE bytea USING convert_to(content, 'UTF8');
    END IF;
END $$;

-- Step 4: 默认值与非空
ALTER TABLE log_collect_script ALTER COLUMN arch SET DEFAULT 'any';
ALTER TABLE log_collect_script ALTER COLUMN arch SET NOT NULL;
ALTER TABLE log_collect_script ALTER COLUMN "binary" SET DEFAULT false;
ALTER TABLE log_collect_script ALTER COLUMN "binary" SET NOT NULL;

-- Step 5: 主键/唯一键纳入 arch（旧键不含 arch，一个 code 只能存一份正文）
ALTER TABLE log_collect_script DROP CONSTRAINT IF EXISTS log_collect_script_pkey;
ALTER TABLE log_collect_script DROP CONSTRAINT IF EXISTS uq_log_collect_script_code_revision;
ALTER TABLE log_collect_script
    ADD CONSTRAINT log_collect_script_pkey PRIMARY KEY (script_id, arch, revision);
ALTER TABLE log_collect_script
    ADD CONSTRAINT uq_log_collect_script_code_revision UNIQUE (code, arch, revision);

-- Step 6: 架构取值收窄，杜绝拼错的 arch 混进库
ALTER TABLE log_collect_script DROP CONSTRAINT IF EXISTS ck_log_collect_script_arch;
ALTER TABLE log_collect_script
    ADD CONSTRAINT ck_log_collect_script_arch
    CHECK (arch IN ('any', 'x86_64', 'aarch64'));

-- Step 7: 最热路径由「code 取最新」变为「code + arch 取最新」
DROP INDEX IF EXISTS idx_log_collect_script_latest;
CREATE INDEX IF NOT EXISTS idx_log_collect_script_latest
    ON log_collect_script (code, arch, revision DESC);

COMMENT ON COLUMN log_collect_script.arch IS '架构维度：any=与架构无关（文本脚本）/ x86_64 / aarch64；下发按目标节点 uname -m 选变体';
COMMENT ON COLUMN log_collect_script."binary" IS '正文是二进制（ELF）：只能导入不能在线编辑，下发走 cat+stdin 通道';
-- 注释文本必须与 desired_schema.sql 逐字一致，否则 Atlas 幂等 diff 会报差异。
COMMENT ON COLUMN log_collect_script.content IS '脚本原始字节（bytea）：文本脚本为 UTF-8 文本，二进制变体为 ELF 原文；下发时写入节点 script 目录，任务终态还原';

COMMIT;
