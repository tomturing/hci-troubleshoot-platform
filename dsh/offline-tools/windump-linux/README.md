# WinDump-Linux 0.1.0 源码副本

此目录纳入 DSH 仓库统一管理，原项目的 MIT 许可见 [LICENSE](LICENSE)，第三方组件与许可证见 [THIRD_PARTY.md](docs/THIRD_PARTY.md)。`tools.lock.json` 固定 vendor 版本和 SHA256。源码为 `windump/`，目标镜像为 Linux amd64。

DSH 镜像中的 `support_dump_analyze` 使用当前案件内的转储路径运行本项目。运行时显式选择具有离线行为的用户态 Minidump、AMD64 summary 或 Volatility 路由。无法选定已验证离线路由时只取头部信息。分析结果携带原转储指纹、状态、引擎和限制，交由 DSH 的证据复核处理。

独立镜像可在本目录作为 Docker 构建上下文构建。精确符号库和客户转储作为部署资源挂载，仓库只保存源码与固定软件依赖。已验证格式、限制与来源见 [验证记录](docs/TEST_RESULTS.md)。
