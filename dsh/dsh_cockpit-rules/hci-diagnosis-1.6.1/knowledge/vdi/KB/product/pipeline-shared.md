# 上游流水线共享说明（历史存档）

本文件原本描述上游 VDI-Auto-Remediation 的命令编排和脚本调用，不适用于当前 DSH 规则包。DSH-V2 不执行其中 Python/Shell 脚本，也不依赖上游的 core/、hooks/、commands/ 或 config/framework.json。

日志已由 ticket-sync 或上传前资料整理展开。当前分析按规则包中的 SKILL.md，通过 support_bundle_map、support_inventory、support_search、support_read 等受控工具取证，并由 DSH 汇总报告。
