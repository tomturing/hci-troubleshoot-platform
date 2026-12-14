# 第三方工具与样本

本项目代码采用 MIT（见根目录 LICENSE）。上游工具和测试数据不因本项目打包而改变许可证。vendor 为未改动的官方发布包/wheel，URL、SHA256 和版本见 tools.lock.json；容器构建不执行联网安装脚本。

- ntoseye：MIT；源 https://github.com/dmaivel/ntoseye/tree/v0.53.0 。上游 THIRD-PARTY 说明随 docs/licenses 保存。
- rust-minidump：MIT；源 https://github.com/rust-minidump/rust-minidump/tree/v0.28.1 。其测试样本来自仓库 testdata；保留来源与 SHA256 于 tests/data/sources.json，源自 Breakpad 的代码/数据应保留相应 BSD 署名，参见上游 COPYRIGHT。
- Mozilla dump_syms：上游 LICENSE，源 https://github.com/mozilla/dump_syms/tree/v2.3.9 。tests/data 中 basic32-min.pdb 和 dump_syms_regtest64 PE/PDB 来自该仓库 test_data/windows，只用于测试，不是生产 Windows 系统资源。
- Volatility 3：Volatility Software License，属于 source-available 工具，不将其称为 MIT。源 https://github.com/volatilityfoundation/volatility3/tree/v2.28.2 。完整许可证同时在 wheel 的 dist-info 中。
- pefile：MIT，https://github.com/erocarrera/pefile 。许可在 wheel dist-info 中。
- Python 官方基础镜像及所有工具的传递依赖各自保留原许可证；二进制归档原样保留，安装时提取随包 LICENSE/COPYRIGHT/NOTICE 到 /licenses。

未附 Windows 系统 PE/PDB/ISF 库；仅收集用户有权使用的精确目标资源。未附任何用户生产 dump。
