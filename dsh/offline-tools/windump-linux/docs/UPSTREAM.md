# 固定版本与实际参数核实（2026-12-08）

核实方式：读取固定 tag 官方源码；下载官方 Linux x86_64 发布包并对照 GitHub release digest；在 Linux amd64 容器实际执行 `--help`、版本探测和测试。实际帮助全文保存在 `reports/upstream-help.txt`。锁文件不是浮动 latest。

| 工具 | 固定版本 | 已验证调用 |
|---|---|---|
| ntoseye | 0.53.0 | `ntoseye --dump FILE --sympath-append STORE --batch -c 'COMMANDS'`；`--version` |
| rust-minidump CLI | minidump-stackwalk 0.28.1 | `minidump-stackwalk --json FILE BREAKPAD_DIR`；`--version` |
| Mozilla Rust dump_syms | 2.3.9 | `dump_syms FILE.pdb` 输出 stdout；`--version`；不是 Google 同名 Windows 工具 |
| Volatility 3 | 2.28.2 | `vol --offline --cache-path DIR -s ISF_DIR -r json -f FILE windows.info.Info` |
| Volatility pdbconv | 随 2.28.2 | `python -m volatility3.framework.symbols.windows.pdbconv -f FILE.pdb -o OUT.json` |
| pefile | 2024.8.26 | Volatility 运行依赖；本项目 PE/PDB identity reader 使用标准库 |

**实测修正：Volatility 的 `vol --version` 不存在，退出 2。** doctor 通过 `importlib.metadata.version('volatility3')` 读取安装版本；没有伪造这个开关。Volatility 的可选 yara/crypto 插件会出现缺失依赖提示，MVP 不调用这些插件，不声明它们可用。

ntoseye 的官方固定源码：[CLI](https://github.com/dmaivel/ntoseye/blob/v0.53.0/src/hosts/cli.rs)、[支持表](https://github.com/dmaivel/ntoseye/blob/v0.53.0/README.md)、[dump 文档](https://github.com/dmaivel/ntoseye/blob/v0.53.0/docs/using/dumps.md)、[symbol 文档](https://github.com/dmaivel/ntoseye/blob/v0.53.0/docs/using/symbols.md)。x86 未支持；Server 2008 未单列。没有假定 `--offline` 存在。其启动符号路径默认包含微软服务器，因此通过容器网络关闭离线运行。

rust-minidump：[CLI 源码](https://github.com/rust-minidump/rust-minidump/blob/v0.28.1/minidump-stackwalk/src/main.rs)、[JSON schema 文档](https://github.com/rust-minidump/rust-minidump/blob/v0.28.1/minidump-processor/json-schema.md)。只给本地路径，不使用 `--symbols-url` 或原生调试信息实验特性。能读 MDMP 不代表能读 Windows PAGE 内核 dump。WOW64 混合上下文和缺失 CFI/FPO 另行验证。

Mozilla dump_syms：[README](https://github.com/mozilla/dump_syms/blob/v2.3.9/README.md)、[release](https://github.com/mozilla/dump_syms/releases/tag/v2.3.9)。Linux 可读独立 PDB 并输出 Breakpad。PDB-only 转换不承诺从 PE 合并全部 x64 unwind 信息；`--pe` 在本项目用于配对验证。

Volatility：[crash 层](https://github.com/volatilityfoundation/volatility3/blob/v2.28.2/volatility3/framework/layers/crash.py)、[pdbconv](https://github.com/volatilityfoundation/volatility3/blob/v2.28.2/volatility3/framework/symbols/windows/pdbconv.py)、[x86 header](https://github.com/volatilityfoundation/volatility3/blob/v2.28.2/volatility3/framework/symbols/windows/crash.json)、[AMD64 header](https://github.com/volatilityfoundation/volatility3/blob/v2.28.2/volatility3/framework/symbols/windows/crash64.json)。32/64 crash 层均 `supported_dumptypes=[1,5]`。物理层格式支持不是完整 OS/插件兼容承诺。只运行 info，不假称等价 `!analyze -v`。

已实测 x64 `dump_syms_regtest64.pdb` 经 pdbconv 报 `Unhandled leaf_type: 5636`；同一 PDB 经 dump_syms 转换成功。x86 `basic32-min.pdb` 两种转换成功。原始错误全文保留在 integration.json，兼容性失败不通过更改 GUID 或套用其它 ISF 绕过。

实测 Age=10 的 PDB：SymStore identity 后缀使用 A，dump_syms 的 Breakpad MODULE debug-id 后缀使用 a；本项目分别保存两种格式，并增加离线查找回归用例，避免在 Linux 大小写敏感目录中丢失符号。见 reports/age-probe.json。

DumpType 2 summary/kernel：固定版 Volatility 3.2.28 的 crash layer 明确只接受 1/5，因此项目增加了本地 Python summary reader。它按 `_SUMMARY_DUMP64` 的 `HeaderSize`、`BitmapSize`、`Pages` 和 bitmap 建立物理页映射，使用主头 `DirectoryTableBase` 做 AMD64 页表转换，再遍历 `PsLoadedModuleList`。它从内存中映射的 PE Debug Directory 读取 RSDS PDB identity；这条路径只承诺模块清单和资源身份提取，不承诺堆栈展开或根因归因。参考：[SUMMARY_DUMP64 字段定义](https://git.crustywindo.ws/modeco80/singrdk/src/commit/4e1c631ec85a8b05ec2a7c0d1805c47ba4f2138d/base/Windows/Inc/Dump.h)、[Windows 7 summary dump 示例](https://atakua.org/p/books/M.%20Russinovich%20%2C%20D.%20Solomon%20%2C%20A.%20Ionescu%20%20-%20Windows%20Internals%2C%206th%20ed.%2C%20vol.%202.pdf#page=580)。
