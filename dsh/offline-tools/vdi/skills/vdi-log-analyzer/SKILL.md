---
name: vdi-log-analyzer
description: "VDI 日志分析指引型 SKILL：根据调用者传入的端类型（android4瘦终端/android8瘦终端/debian瘦终端/TCI胖终端/linux客户端/mac客户端/windows客户端/PC一体化客户端/iphone客户端/aphone客户端/sdxc客户端/linux虚拟机/windows虚拟机/HCI虚拟机/sbc1远程应用/sbc2远程应用/pc工作站/qemu/vdc/IOM/aspace 共 21 种），加载对应端的日志知识库文档（references/logs-<端类型>.md），按文档的日志目录结构、日志文件清单、关键日志列表、错误日志白名单 4 章分析问题相关日志。本 SKILL 为纯 Markdown 指引型，无 Python 入口，不执行任何活体命令，不做日志路径解析（路径解析由调用者或现有 analyzer SKILLs 的 common.py 负责）。适用于排障流水线中 standard-analyzer / code-trace-analyzer 等 agent 调用，也适用于人工排障时直接读对应端文档。"
---

# VDI 日志分析指引型 SKILL

按端类型加载日志知识库文档，指导 LLM 分析该端问题相关日志。覆盖 21 个端类型，每端独立 1 份日志知识库文档（4+1 章结构）；业务链路章节过长时另拆 1 份同目录 `logs-<端类型>-flows.md` 深读文档（主文档只留链路索引与反查定位表）。

## 何时使用

- 排障 agent 收到日志分析请求，需要按端类型加载该端的日志知识库
- 人工排障时需要查某端的日志目录结构、文件清单、关键日志、错误白名单
- 需要区分 21 个端类型各自的日志体系（如 windows客户端 vs linux虚拟机 vs vdc 后端 vs aspace/IOM 服务端）

## 输入

| 输入项 | 类型 | 说明 |
|---|---|---|
| 端类型 | string（必填） | 21 个合法值之一（见下表） |
| 问题相关日志 | string（可选） | 调用者已收集的日志文本或路径，由调用者解析 |

## 工作流程

1. 接收端类型，查 `references/registry.json` 的 `terminal_types` 字段，取 `doc` 字段得到文档文件名
2. 读取 `references/<doc>` 日志知识库文档
3. 按 §1.1 布局树确认日志根与顶层分区，按 §1.2 目录规则表定位具体目录（表中「目录」列为完整相对路径）
4. 按 §2 日志文件清单识别日志模块归属
5. 按 §3 关键日志列表分类查找问题相关日志；§3.x 的「问题→日志快速定位表 / 首查路径速查」按问题现象反查，业务链路详情按需打开同目录 `logs-<端类型>-flows.md`
6. 按 §4 错误日志白名单过滤不影响正常流程的错误
7. 输出分析结论（命中关键日志 + 排除白名单错误后的疑似根因日志）

## 端类型 → 文档映射表

| 端类型 | 文档 | 平台源文档 |
|---|---|---|
| android4瘦终端 | logs-client-android4.md | client-platform-android4.md |
| android8瘦终端 | logs-client-android8.md | client-platform-android8.md |
| debian瘦终端 | logs-client-debian.md | client-platform-debian.md |
| TCI胖终端 | logs-client-tci.md | client-platform-tci.md |
| linux客户端 | logs-client-linux.md | client-platform-linux.md |
| mac客户端 | logs-client-mac.md | client-platform-mac.md |
| windows客户端 | logs-client-windows.md | client-platform-windows.md |
| PC一体化客户端 | logs-client-pc-integrated.md | client-platform-pc-integrated.md |
| iphone客户端 | logs-client-iphone.md | client-platform-iPhone.md |
| aphone客户端 | logs-client-aphone.md | client-platform-aPhone.md |
| sdxc客户端 | logs-client-sdxc.md | client-platform-sdxc.md |
| linux虚拟机 | logs-agent-linux.md | agent-platform-linux.md |
| windows虚拟机 | logs-agent-windows.md | agent-platform-windows.md |
| HCI虚拟机 | logs-agent-hcivm.md | agent-platform-hcivm.md |
| sbc1远程应用 | logs-agent-sbc1.md | agent-platform-rapp.md |
| sbc2远程应用 | logs-agent-sdx.md | agent-platform-sdx.md |
| pc工作站 | logs-agent-pc.md | agent-platform-pc.md |
| qemu | logs-server-qemu.md | server-platform-qemu.md |
| vdc | logs-server-vdc.md | server-platform-vdc.md |
| IOM | logs-server-iom.md | server-platform-iom.md |
| aspace | logs-server-aspace.md | server-platform-aspace.md |

## 文档章节结构

每份 logs-<端类型>.md 文档固定 4+1 章结构：

1. **日志目录结构** — 分「1.1 布局树（仅顶层分区关系）+ 1.2 目录规则表（行自包含，含完整相对路径）」。表行自包含，可被 grep / 局部读取安全消费；禁止依赖上级行缩进还原路径
2. **日志文件清单** — 该端所有日志文件表（文件名/模块/格式/说明）
3. **关键日志列表** — 按问题类别分子章节，列出该类问题应看的日志文件；含按问题现象反查的子章节（快速定位表 / 首查路径速查）。业务链路子章节若过长，拆分为同目录 `logs-<端类型>-flows.md`，主文档仅保留链路索引
4. **错误日志白名单** — 该端不影响正常流程的错误关键字/错误码表
5. **分析工具与最佳实践（可选）** — 该端特有的日志分析工具/脚本/命令、分析最佳实践清单

## 异常处理

| 异常场景 | 处理 |
|---|---|
| 未知端类型 | 返回错误提示，列出 21 个合法端类型值 |
| 文档缺失 | registry.json 指向的 logs-*.md 不存在时，建议人工查对应平台架构文档 |
| 平台源文档无日志章节 | 对无 ## 日志文件 章节的端类型，§2 由源码侧证据补齐（Go/C++ 服务的日志名、Linux 安装脚本的落盘目录）；无法从源码确认的部分显式标注来源，不写占位行 |
| 错误白名单无数据 | §4 按源码中 W 级语句的真实字面量填充（`file:line` 可回溯）；确实查不到 W 级的端才留空表头 |

## 关联

- 平台架构文档（数据源）：统一收敛到 `KB/product/`；尚未迁移的仍在本目录 `references/` 下，按 `registry.json` 的 `platform_source` 字段定位
- 日志目录框架：`vdi-log-normalizer/SKILL.md`（权威；主目录 `VDI日志目录框架-1202-V2.md` 为备份；case 目录固定九大类平铺结构）
- 路径解析责任方：`tools/inventory.py` 先确认文件存在；本 SKILL 只按端类型给定位指引，不解析调用方路径
