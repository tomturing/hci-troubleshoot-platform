# Changelog

## [2.41.0](https://github.com/tomturing/hci-troubleshoot-platform/compare/v2.40.0...v2.41.0) (2026-12-31)


### ✨ 新功能

* **admin-ui:** 日志收集任务详情完整展示客户下发参数 ([#1890](https://github.com/tomturing/hci-troubleshoot-platform/issues/1890)) ([07b4f94](https://github.com/tomturing/hci-troubleshoot-platform/commit/07b4f94671d358ea3ee9c4f1a52e118b9b60c6e5))
* **admin:** acli 插件页补齐 plugin_uuid 可见与重置入口 [no-ticket] ([#1919](https://github.com/tomturing/hci-troubleshoot-platform/issues/1919)) ([6cc877b](https://github.com/tomturing/hci-troubleshoot-platform/commit/6cc877b8f29bc049f7e226dd3d4b5f314ac89c02))
* **dsh:** 跨区域马来节点路由加固、SSH长连接保活与可观测性增强 ([#1883](https://github.com/tomturing/hci-troubleshoot-platform/issues/1883)) ([9fbf576](https://github.com/tomturing/hci-troubleshoot-platform/commit/9fbf57669ac5b939827e4675b9192fcba724e9ef))
* **log-collect:** 新增 P1 鉴权修复 spec 生成工具与页面导入清单 [Q2026121600687] ([#1894](https://github.com/tomturing/hci-troubleshoot-platform/issues/1894)) ([46fed57](https://github.com/tomturing/hci-troubleshoot-platform/commit/46fed57cebe85d700287c64ea1d3583e5f3ae258))
* **vdi:** normalize component log uploads with resumable transfer ([d81e558](https://github.com/tomturing/hci-troubleshoot-platform/commit/d81e5588e3d81ae03c9d409580dd919af82f030b))
* 优化 VDI 归类并支持人工预览补充 ([#1920](https://github.com/tomturing/hci-troubleshoot-platform/issues/1920)) ([5a95907](https://github.com/tomturing/hci-troubleshoot-platform/commit/5a95907aab03ac99b215e24931bd2e65b40a9ae6))
* 按归档内容分流 HCI 与 VDI 日志 ([#1915](https://github.com/tomturing/hci-troubleshoot-platform/issues/1915)) ([a7bb4e5](https://github.com/tomturing/hci-troubleshoot-platform/commit/a7bb4e5e557f8a8511f145e1b515c7123e3c5242))
* 缺失日志目录自动触发同步 ([#1935](https://github.com/tomturing/hci-troubleshoot-platform/issues/1935)) ([79d9313](https://github.com/tomturing/hci-troubleshoot-platform/commit/79d93138773072ab911e0c75158e6714595a907d))


### 🐛 Bug 修复

* **acli-plugin:** 内置覆盖保留出厂 manifest 的 container 运行属性 [no-ticket] ([#1910](https://github.com/tomturing/hci-troubleshoot-platform/issues/1910)) ([e3af21c](https://github.com/tomturing/hci-troubleshoot-platform/commit/e3af21c26fa53cf10c6a6055ff824afed0fcc857))
* **acli-plugin:** 内置覆盖支持显式 plugin 与 log_collect 打包加固配套 ([#1904](https://github.com/tomturing/hci-troubleshoot-platform/issues/1904)) ([eb19fdc](https://github.com/tomturing/hci-troubleshoot-platform/commit/eb19fdca64cc3ff8f72450dc4208e81931df54a6))
* **acli-plugin:** 容器型插件部署自检三源兜底与失败自证 ([#1898](https://github.com/tomturing/hci-troubleshoot-platform/issues/1898)) ([e5dae9f](https://github.com/tomturing/hci-troubleshoot-platform/commit/e5dae9f975b5d510f75e31d317d0397af367dce7))
* **acli-plugin:** 容器型插件部署自检改用 container_exec 绕过无 PTY 通道 ([#1896](https://github.com/tomturing/hci-troubleshoot-platform/issues/1896)) ([4e3c2df](https://github.com/tomturing/hci-troubleshoot-platform/commit/4e3c2df113a7a1a5333d7fe1770cf5f3b1f5f1ee))
* **api-gateway:** 补齐 /host-results 代理路由并取消前端静默吞错 ([#1893](https://github.com/tomturing/hci-troubleshoot-platform/issues/1893)) ([310afea](https://github.com/tomturing/hci-troubleshoot-platform/commit/310afea6732f795215825aaeab13f12533b62e88))
* **customer:** 指定工单号弹框先落库再连接 SSH 修复 acli_sync 取票 404 [no-ticket] ([#1912](https://github.com/tomturing/hci-troubleshoot-platform/issues/1912)) ([895eb50](https://github.com/tomturing/hci-troubleshoot-platform/commit/895eb5022314a5daa5f216692af0f2161463c690))
* **customer:** 终端可见时终端历史回放弹窗不再被隐藏 ([a206a17](https://github.com/tomturing/hci-troubleshoot-platform/commit/a206a1790a862494fed2a9c91b338c55b7f5d576))
* **dsh:** 修复马来群无 G 前缀工单误路由国内并增强 HTTP 探测日志 ([#1940](https://github.com/tomturing/hci-troubleshoot-platform/issues/1940)) ([ad0a140](https://github.com/tomturing/hci-troubleshoot-platform/commit/ad0a140ae488d94408bf9b734ce92368baf1d88a))
* **dsh:** 启用元数据探测时禁止按 Q 前缀跳过马来探测 ([#1941](https://github.com/tomturing/hci-troubleshoot-platform/issues/1941)) ([16cc39d](https://github.com/tomturing/hci-troubleshoot-platform/commit/16cc39d9b69fe07e7775fcb7087ba9bb1496e2e6))
* **log-collect:** 修复失败态快照漏采与告警证据行截断 [Q2026122101095] ([#1916](https://github.com/tomturing/hci-troubleshoot-platform/issues/1916)) ([afefd62](https://github.com/tomturing/hci-troubleshoot-platform/commit/afefd62ae1401fd5a2dda17b87d71df829e0faa4))
* **log-collect:** 修复收集脚本编辑覆盖文件名及保存拉取全表 bytea 慢问题 ([#1930](https://github.com/tomturing/hci-troubleshoot-platform/issues/1930)) ([55c611e](https://github.com/tomturing/hci-troubleshoot-platform/commit/55c611e953f2a23be7105da0ad1af280d12472c1))
* **log-collect:** 修复逐台明细查询键错位导致全库空白 ([#1891](https://github.com/tomturing/hci-troubleshoot-platform/issues/1891)) ([a5932a4](https://github.com/tomturing/hci-troubleshoot-platform/commit/a5932a49957c95b1820f8d70f99614c10df62624))
* **log-collect:** 打包失败现场补采磁盘inode与只读挂载证据 ([#1887](https://github.com/tomturing/hci-troubleshoot-platform/issues/1887)) ([6d86eb4](https://github.com/tomturing/hci-troubleshoot-platform/commit/6d86eb430e24e6fb63de1ed411e3811e4d8c9858))
* **log-collect:** 纠正 P2 首个异常点归因并新增 HCI 版本门禁 ([#1908](https://github.com/tomturing/hci-troubleshoot-platform/issues/1908)) ([f2c11c5](https://github.com/tomturing/hci-troubleshoot-platform/commit/f2c11c5b6becf859f8731df8dad6f9486f575857))
* **log-collect:** 细化 LC-SPC-012 根因并纠偏 LC-PLUGIN-015/LC-TRANSFER-008 提示 ([#1885](https://github.com/tomturing/hci-troubleshoot-platform/issues/1885)) ([3991ca4](https://github.com/tomturing/hci-troubleshoot-platform/commit/3991ca49efe8c57a4f593ffeac0e5242fc2a9c5c))
* **log-collect:** 透出收集专项并将 HCI 版本采集与 acli 解耦 ([#1888](https://github.com/tomturing/hci-troubleshoot-platform/issues/1888)) ([d4fe940](https://github.com/tomturing/hci-troubleshoot-platform/commit/d4fe940e44652cff1ee6310b51765602467c6e62))
* **log-server:** 5888 手动上传免弹窗允许覆盖并轮询真实归档终态 ([#1884](https://github.com/tomturing/hci-troubleshoot-platform/issues/1884)) ([4b9083f](https://github.com/tomturing/hci-troubleshoot-platform/commit/4b9083f94677037c889aaab0e5b9a29c09e36888))
* **log-server:** 5888 文件名校验提示不暴露具体位数规则 ([#1881](https://github.com/tomturing/hci-troubleshoot-platform/issues/1881)) ([b19ff5b](https://github.com/tomturing/hci-troubleshoot-platform/commit/b19ff5bad782df882519b7d003de804be9cbbf76))
* SDL 报告 21 项漏洞核实与无损加固 ([#1924](https://github.com/tomturing/hci-troubleshoot-platform/issues/1924)) ([6826ed2](https://github.com/tomturing/hci-troubleshoot-platform/commit/6826ed24367bac831dddc6b01c4d3000c4bf58f6))
* **session-bi:** 恢复返修会话 BI 记录并修复 VDI 导入弹窗 ([#1913](https://github.com/tomturing/hci-troubleshoot-platform/issues/1913)) ([b9ce74e](https://github.com/tomturing/hci-troubleshoot-platform/commit/b9ce74edd60d3403623cf7884cbb9bc375ba45e2))
* **ticket-sync:** 父路径预扫描捕获截断 gzip 的 EOFError 避免整单 extract-failed ([#1939](https://github.com/tomturing/hci-troubleshoot-platform/issues/1939)) ([9d02f7a](https://github.com/tomturing/hci-troubleshoot-platform/commit/9d02f7a779ad98a4f64833f95f5d22b73e043b47))
* **tls:** 四端口 HTTPS 整改收口 HTTP 调用方并补齐 ProxyFix ([#1902](https://github.com/tomturing/hci-troubleshoot-platform/issues/1902)) ([709e68a](https://github.com/tomturing/hci-troubleshoot-platform/commit/709e68a0e41d6c9d6f174c38ef6c58ee3b2f1a9b))
* 保留 VDI 实例目录与采集包 IP 契约 ([#1923](https://github.com/tomturing/hci-troubleshoot-platform/issues/1923)) ([699c87e](https://github.com/tomturing/hci-troubleshoot-platform/commit/699c87e476f31d5953e2fb58bad550748090ae7a))
* 修复 DSH 工作区软链接目录浏览 ([#1933](https://github.com/tomturing/hci-troubleshoot-platform/issues/1933)) ([4f17d29](https://github.com/tomturing/hci-troubleshoot-platform/commit/4f17d2997b340b5703f52a2e0e94419d66891cf2))
* 修复企微同步异常反馈与 VDI 合包自动归类 ([#1937](https://github.com/tomturing/hci-troubleshoot-platform/issues/1937)) ([78a78ff](https://github.com/tomturing/hci-troubleshoot-platform/commit/78a78ff536b152106b375259a6de827381c34dc1))
* 修复内层空文件名产物导致合包 VDI 归类失败 ([#1938](https://github.com/tomturing/hci-troubleshoot-platform/issues/1938)) ([4b674c7](https://github.com/tomturing/hci-troubleshoot-platform/commit/4b674c75650ce9449a364d96c1220c9ab98d516f))
* 完善 VDI 组件归类规则并记录矩阵 ([#1936](https://github.com/tomturing/hci-troubleshoot-platform/issues/1936)) ([23317a3](https://github.com/tomturing/hci-troubleshoot-platform/commit/23317a38b328348ca5715e9e27a7bf3bbb3b1964))
* 展开 VDI 纯压缩包装层 ([#1925](https://github.com/tomturing/hci-troubleshoot-platform/issues/1925)) ([5cda962](https://github.com/tomturing/hci-troubleshoot-platform/commit/5cda96273dc626d06c0e5bb53e20c05e69afe83f))
* 支持内层 VDI 多组件归档解压 ([#1934](https://github.com/tomturing/hci-troubleshoot-platform/issues/1934)) ([7f4c1c1](https://github.com/tomturing/hci-troubleshoot-platform/commit/7f4c1c12efd459f537909c9ecddf6dc009efdabf))
* 统一所有 VDI 日志原始目录契约 ([#1928](https://github.com/tomturing/hci-troubleshoot-platform/issues/1928)) ([112e685](https://github.com/tomturing/hci-troubleshoot-platform/commit/112e685ac7400929cb51ae548028720ee6352529))


### 📝 文档

* **acli-plugin:** 修正 log_collect 页面导入清单操作路径并脱敏环境信息 ([#1907](https://github.com/tomturing/hci-troubleshoot-platform/issues/1907)) ([26f049c](https://github.com/tomturing/hci-troubleshoot-platform/commit/26f049c717c6ff6339b48cf6b7d71e050758bfa9))
* **security:** 脱敏网络排查文档中的智谱 API Key ([#1895](https://github.com/tomturing/hci-troubleshoot-platform/issues/1895)) ([55a95b7](https://github.com/tomturing/hci-troubleshoot-platform/commit/55a95b70d7e8bb89e9bbe4672edabe4455bbc8a6))
* 更新 SDL 加固的 staging 部署生效记录 ([#1929](https://github.com/tomturing/hci-troubleshoot-platform/issues/1929)) ([61a3b5e](https://github.com/tomturing/hci-troubleshoot-platform/commit/61a3b5e8f9f7203a857a5d2880ac2322977b4b15))
* 补充 ticket-sync 业务评审流程 ([#1932](https://github.com/tomturing/hci-troubleshoot-platform/issues/1932)) ([48ec25b](https://github.com/tomturing/hci-troubleshoot-platform/commit/48ec25b808c2d5ce12f112ba106324f1418cfa88))

## [2.40.0](https://github.com/tomturing/hci-troubleshoot-platform/compare/v2.39.0...v2.40.0) (2026-12-18)


### ✨ 新功能

* **acli:** 适配定制包命名 custom-acli_&lt;架构&gt;_&lt;版本&gt;_&lt;时间戳&gt;.acli ([#1828](https://github.com/tomturing/hci-troubleshoot-platform/issues/1828)) ([1bc7343](https://github.com/tomturing/hci-troubleshoot-platform/commit/1bc73430b669b571c9bdeb667c00cf1c8e5991e6))
* **admin:** 任务进展支持批量删除本地副本并标记已删除 ([#1757](https://github.com/tomturing/hci-troubleshoot-platform/issues/1757)) ([92eaa66](https://github.com/tomturing/hci-troubleshoot-platform/commit/92eaa664cd06787fcf54ff4ddc576a210d03abe1))
* **admin:** 任务进展支持按工单号手动同步日志 ([#1756](https://github.com/tomturing/hci-troubleshoot-platform/issues/1756)) ([fb54376](https://github.com/tomturing/hci-troubleshoot-platform/commit/fb54376c98f8069f3a7cade5e31e7170b4a01c88))
* **admin:** 任务进展新增最近会话活动列与同步失败原因 ([#1764](https://github.com/tomturing/hci-troubleshoot-platform/issues/1764)) ([1b2c0ef](https://github.com/tomturing/hci-troubleshoot-platform/commit/1b2c0eff27d2bfe98c75ed4b8776559f2c7a39ed))
* **admin:** 任务进展移除「发起节点 IP」筛选框 ([#1760](https://github.com/tomturing/hci-troubleshoot-platform/issues/1760)) ([53ec969](https://github.com/tomturing/hci-troubleshoot-platform/commit/53ec969f72e0c6abd4e9caafa612f7c179b5a5a0))
* **admin:** 清理记录迁入任务进展，DSH 工单同步面板下线 ([#1758](https://github.com/tomturing/hci-troubleshoot-platform/issues/1758)) ([6399937](https://github.com/tomturing/hci-troubleshoot-platform/commit/63999376c525293265d3029434cae32533810d07))
* **customer-ui:** 无 SSH Bridge 时也能上传本地日志包 ([#1875](https://github.com/tomturing/hci-troubleshoot-platform/issues/1875)) ([f0e9051](https://github.com/tomturing/hci-troubleshoot-platform/commit/f0e905102d192b779e13941944a3e85aa590af6a))
* **dsh:** DSH-V2 规则改为直接引用版本目录并移除分析目录根 ([#1769](https://github.com/tomturing/hci-troubleshoot-platform/issues/1769)) ([ca2b216](https://github.com/tomturing/hci-troubleshoot-platform/commit/ca2b2166c8423e887554a94e8f71ef34a9ebe464))
* **dsh:** LLM 全量配置收敛到 dsh-llm-credentials Secret ([#1818](https://github.com/tomturing/hci-troubleshoot-platform/issues/1818)) ([c3c1a25](https://github.com/tomturing/hci-troubleshoot-platform/commit/c3c1a252789b60d20ede1ab6c1242a903bd0a9c4))
* **dsh:** 企微通道改为纯文本交互并新增规则资产只读工具 ([#1746](https://github.com/tomturing/hci-troubleshoot-platform/issues/1746)) ([114e104](https://github.com/tomturing/hci-troubleshoot-platform/commit/114e104c7458c5a59268fcba33a390caa1071161))
* **dsh:** 会话工作区与只读工单根分离并下发默认规则包 ([#1767](https://github.com/tomturing/hci-troubleshoot-platform/issues/1767)) ([359d31b](https://github.com/tomturing/hci-troubleshoot-platform/commit/359d31bee126d90108f0f11474b920463c89313a))
* **dsh:** 会话运营 BI 日志分析会话台账支持导出 Excel ([#1814](https://github.com/tomturing/hci-troubleshoot-platform/issues/1814)) ([984fad2](https://github.com/tomturing/hci-troubleshoot-platform/commit/984fad23d04aabb8434ba993b8c00a8db695c700))
* **dsh:** 会话运营台账重构与根因案例查重补方案评审稿 ([#1759](https://github.com/tomturing/hci-troubleshoot-platform/issues/1759)) ([a8a7e19](https://github.com/tomturing/hci-troubleshoot-platform/commit/a8a7e19552f3a2e210991334f00e0e94b74c3562))
* **dsh:** 升级规则包 1.6.0 并补齐离线解析与 Guest 补传 ([#1835](https://github.com/tomturing/hci-troubleshoot-platform/issues/1835)) ([7e9c18f](https://github.com/tomturing/hci-troubleshoot-platform/commit/7e9c18fa142598f101ed7cdbac53c975787e78db))
* **dsh:** 多轮诊断按问题接续并恢复证据账本 ([#1749](https://github.com/tomturing/hci-troubleshoot-platform/issues/1749)) ([bf838b8](https://github.com/tomturing/hci-troubleshoot-platform/commit/bf838b8657468d65f6b6768ce60be8889ef36adc))
* **dsh:** 工单责任人自动补录、首轮复盘与企微初始计划独立发送 ([#1751](https://github.com/tomturing/hci-troubleshoot-platform/issues/1751)) ([69b816b](https://github.com/tomturing/hci-troubleshoot-platform/commit/69b816bd7401aacfbb296967bbec720037cd6767))
* **dsh:** 技能文件工作台重做（目录树/多标签/高亮与预览编辑） ([#1753](https://github.com/tomturing/hci-troubleshoot-platform/issues/1753)) ([488a905](https://github.com/tomturing/hci-troubleshoot-platform/commit/488a905f9d5ab2611bc23d1e20d6716b15dd4a42))
* **dsh:** 技能热编辑与版本管理（管理台「DSH技能」页） ([#1747](https://github.com/tomturing/hci-troubleshoot-platform/issues/1747)) ([d66a537](https://github.com/tomturing/hci-troubleshoot-platform/commit/d66a5370e239869c73f792629185de593b462213))
* **dsh:** 接入混合执行路由器实现马来工单透明远端执行 ([#1811](https://github.com/tomturing/hci-troubleshoot-platform/issues/1811)) ([9fa87cf](https://github.com/tomturing/hci-troubleshoot-platform/commit/9fa87cfc6d256d094ebc6db30c19a3b18d77eede))
* **dsh:** 支持跨区域远端 SSH 日志分析基础能力（马来节点） ([#1806](https://github.com/tomturing/hci-troubleshoot-platform/issues/1806)) ([0d614f0](https://github.com/tomturing/hci-troubleshoot-platform/commit/0d614f0b4dfdd379778badf9bbf3e6c3ff6d51ba))
* **dsh:** 绑定工单诊断任务默认走 ai-troubleshoot 流水线 ([#1788](https://github.com/tomturing/hci-troubleshoot-platform/issues/1788)) ([684c0de](https://github.com/tomturing/hci-troubleshoot-platform/commit/684c0dedfbf44908637dc19ef8edb361a4e4af7b))
* **dsh:** 统一 DSH-V2 命名并优化取证与插件重装 ([#1742](https://github.com/tomturing/hci-troubleshoot-platform/issues/1742)) ([d013032](https://github.com/tomturing/hci-troubleshoot-platform/commit/d0130320db5dce58b353b1a56e954a3702572768))
* **dsh:** 诊断任务强制可见初始计划，新增规则知识/归档/SQLite 只读取证 ([#1739](https://github.com/tomturing/hci-troubleshoot-platform/issues/1739)) ([18b78ed](https://github.com/tomturing/hci-troubleshoot-platform/commit/18b78edc949d7d9a07238550c35ef8b8f2082279))
* **dsh:** 诊断实例接入 ai-troubleshoot 技能（PR1：技能包 + 镜像种子） ([#1745](https://github.com/tomturing/hci-troubleshoot-platform/issues/1745)) ([7e1ef2d](https://github.com/tomturing/hci-troubleshoot-platform/commit/7e1ef2d514eea1cfa312c9bed571f816ecf63f85))
* **log-collect:** 任务进展同步解压信息与本地副本管理 ([#1752](https://github.com/tomturing/hci-troubleshoot-platform/issues/1752)) ([75cb596](https://github.com/tomturing/hci-troubleshoot-platform/commit/75cb5964adc00a5e3ebd68abd4685360b8725aba))
* **log-collect:** 单脚本上限 4MiB 提升到 8MiB，全链路对齐 ([#1852](https://github.com/tomturing/hci-troubleshoot-platform/issues/1852)) ([83af8e9](https://github.com/tomturing/hci-troubleshoot-platform/commit/83af8e94df65144fdb4df2227adfbf1d8fa88ac6))
* **log-collect:** 平台页面支持上传本地日志包并内部签票据代传 ([#1874](https://github.com/tomturing/hci-troubleshoot-platform/issues/1874)) ([800c014](https://github.com/tomturing/hci-troubleshoot-platform/commit/800c014c9717a3006dbb37bc773f88d24451334e))
* **log-collect:** 收集脚本库支持同名脚本双架构二进制变体 ([#1841](https://github.com/tomturing/hci-troubleshoot-platform/issues/1841)) ([e87a6bf](https://github.com/tomturing/hci-troubleshoot-platform/commit/e87a6bf5c3d9920ac77ddf97e77d8356100fecfc))
* **log-server:** 5888 手动上传增加滑动拼图二次验证，防脚本单刷且不影响 P1/P2 ([#1880](https://github.com/tomturing/hci-troubleshoot-platform/issues/1880)) ([9b252a1](https://github.com/tomturing/hci-troubleshoot-platform/commit/9b252a1557be8ec1df257779083d68a078217a70))
* **log-server:** 5888 首页新增新版入口提示并统一 aCLI 大小写 ([#1870](https://github.com/tomturing/hci-troubleshoot-platform/issues/1870)) ([e369b2e](https://github.com/tomturing/hci-troubleshoot-platform/commit/e369b2eb03f9d7be310de8f3db5b3c407ab83b3b))
* **session-bi:** import issue fields from Excel ([8debbe7](https://github.com/tomturing/hci-troubleshoot-platform/commit/8debbe79c5e2c453aa2fa7a0ab7337e27b25d7f6))
* **session-bi:** 台账运行态实时写库并支持按需校验和批量补全 ([#1854](https://github.com/tomturing/hci-troubleshoot-platform/issues/1854)) ([0e8a877](https://github.com/tomturing/hci-troubleshoot-platform/commit/0e8a8774982a4ac915e7aa473880912124eebbfd))
* **session-bi:** 日志分析会话支持按规则包筛选 ([#1856](https://github.com/tomturing/hci-troubleshoot-platform/issues/1856)) ([e7f3c1e](https://github.com/tomturing/hci-troubleshoot-platform/commit/e7f3c1e1d5a1e59cc39b68cee23dcc0804cd4e3f))
* **wecom:** 完善入站队列、主动消息、返修编号与回显脱敏 ([003babc](https://github.com/tomturing/hci-troubleshoot-platform/commit/003babc51a4e2dc68d98dcc69967643e06b84c58))
* 会话台账增加双栏详情 ([57cbf6f](https://github.com/tomturing/hci-troubleshoot-platform/commit/57cbf6f5ec365d0c0a84c2f27d84b2e58dfb0b71))
* 增加会话独立交互面板 ([01a151c](https://github.com/tomturing/hci-troubleshoot-platform/commit/01a151c528e0d2baa7e0a041ca04e055a17deed0))
* 增加会话运营分析不彻底标签与备注 ([99cffb1](https://github.com/tomturing/hci-troubleshoot-platform/commit/99cffb1cc24913efb1d99af4481bdb8b1661570f))
* 完成 HCI 与 VDI 双产线日志排障闭环 ([#1825](https://github.com/tomturing/hci-troubleshoot-platform/issues/1825)) ([7744c20](https://github.com/tomturing/hci-troubleshoot-platform/commit/7744c208549ef030b18fc58aa0d46dc2323e800c))
* 完成 VDI 压缩包上传与双产线目录闭环 ([bd23bb9](https://github.com/tomturing/hci-troubleshoot-platform/commit/bd23bb92e0d104b2e853f2c324321a7fe650048e))
* 技能导入支持标准技能包（zip / 目录）解析 ([#1735](https://github.com/tomturing/hci-troubleshoot-platform/issues/1735)) ([155405c](https://github.com/tomturing/hci-troubleshoot-platform/commit/155405c6f50d714cb5caa0e3f7d637e764a09dc5))
* 接入 Windows DSH 异步返修与企微确认 ([88dee60](https://github.com/tomturing/hci-troubleshoot-platform/commit/88dee6075eea22455cd02dab4d0705b1ba3cc2c1))
* 新增 asyscol 外置存储专项并适配 admin-ui 与 customer-ui ([#1836](https://github.com/tomturing/hci-troubleshoot-platform/issues/1836)) ([1390713](https://github.com/tomturing/hci-troubleshoot-platform/commit/13907133e37d31fba7090886e0a8cbe00176e7d8))
* 落地企微返修单消息精细化管理 ([#1799](https://github.com/tomturing/hci-troubleshoot-platform/issues/1799)) ([4aed187](https://github.com/tomturing/hci-troubleshoot-platform/commit/4aed187f1658962094b91b322ef9a29d04f70c04))


### 🐛 Bug 修复

* acli 官方源下载默认直连并按链路事实定责 502 ([#1793](https://github.com/tomturing/hci-troubleshoot-platform/issues/1793)) ([e0130b2](https://github.com/tomturing/hci-troubleshoot-platform/commit/e0130b2b64e94ac40dc5fb8ee9afa9141b7acfc3))
* **admin:** DSH 两页标题与菜单图标统一 ([#1763](https://github.com/tomturing/hci-troubleshoot-platform/issues/1763)) ([2bf8e4c](https://github.com/tomturing/hci-troubleshoot-platform/commit/2bf8e4cd3b9779f4b9efaec330f3bf1838f60539))
* **admin:** DSH小服页标题收敛为单行 ([#1762](https://github.com/tomturing/hci-troubleshoot-platform/issues/1762)) ([855ca1b](https://github.com/tomturing/hci-troubleshoot-platform/commit/855ca1b60b12a6d7b1fae03dd65025a4070452bc))
* **admin:** 任务进展列宽按内容实测重定，左右留白对称 ([#1770](https://github.com/tomturing/hci-troubleshoot-platform/issues/1770)) ([f8b7c51](https://github.com/tomturing/hci-troubleshoot-platform/commit/f8b7c515289ae3f05a943f9e84c20ca949c7312a))
* **admin:** 任务进展工具栏收敛为单行，次要操作改图标 ([#1761](https://github.com/tomturing/hci-troubleshoot-platform/issues/1761)) ([7e8a65a](https://github.com/tomturing/hci-troubleshoot-platform/commit/7e8a65a9f6864c79aefec55cec122e5313fb16a8))
* **admin:** 修复校验报错弹框空白与 422 数组 detail 吞掉文案 ([#1873](https://github.com/tomturing/hci-troubleshoot-platform/issues/1873)) ([8ddc1a4](https://github.com/tomturing/hci-troubleshoot-platform/commit/8ddc1a4e69576c512d028fc6aed946979d926a6e))
* **admin:** 解压占用与压缩包体积同等醒目 ([#1754](https://github.com/tomturing/hci-troubleshoot-platform/issues/1754)) ([e5bb62e](https://github.com/tomturing/hci-troubleshoot-platform/commit/e5bb62e07e0904c85ebda0110ee7cf3607d38ad9))
* **case-service:** 交付未终结时不再丢弃传输停滞提示 ([#1833](https://github.com/tomturing/hci-troubleshoot-platform/issues/1833)) ([de9bd95](https://github.com/tomturing/hci-troubleshoot-platform/commit/de9bd95b542d308b486700c035acd79b8c389c12))
* **case-service:** 终态任务丢弃残留传输停滞快照，消除「已交付 + 传输已停滞」矛盾 ([#1824](https://github.com/tomturing/hci-troubleshoot-platform/issues/1824)) ([2f09b45](https://github.com/tomturing/hci-troubleshoot-platform/commit/2f09b45d0119895db158074081dc2a66de055194))
* **dsh-v2:** 兼容 Docker 构建阶段无 python3 的远程证据单测 ([#1821](https://github.com/tomturing/hci-troubleshoot-platform/issues/1821)) ([d258872](https://github.com/tomturing/hci-troubleshoot-platform/commit/d25887246bdad0d20dc529aa84d7d8310cbc63f5))
* **dsh-v2:** 证据工具接入马来远端 SSH 执行 ([#1820](https://github.com/tomturing/hci-troubleshoot-platform/issues/1820)) ([30a78f4](https://github.com/tomturing/hci-troubleshoot-platform/commit/30a78f4bb738a18af3e614f230d774456af4b38a))
* **dsh-v2:** 远端 Python 检索脚本改用 Base64 单行传参避免 SSH 拆行 ([#1822](https://github.com/tomturing/hci-troubleshoot-platform/issues/1822)) ([bc97ead](https://github.com/tomturing/hci-troubleshoot-platform/commit/bc97ead0d22a4971efb1b7e9e83848a6bff04410))
* **dsh:** 修复 K8s Pod 无 fsGroup 下 SSH Secret 权限与显式 -F 配置路径 ([#1810](https://github.com/tomturing/hci-troubleshoot-platform/issues/1810)) ([46ba183](https://github.com/tomturing/hci-troubleshoot-platform/commit/46ba183f37c860984ad3566d4495b63bc2789457))
* **dsh:** 修复技能列表 502 并收敛技能管理信息架构 ([#1748](https://github.com/tomturing/hci-troubleshoot-platform/issues/1748)) ([beabab0](https://github.com/tomturing/hci-troubleshoot-platform/commit/beabab0865e42401718aafb8af8d68f9188819c7))
* **dsh:** 兼容规则工具路径的 knowledge/ 前缀避免重复拼接读取失败 ([#1823](https://github.com/tomturing/hci-troubleshoot-platform/issues/1823)) ([0bdd5f2](https://github.com/tomturing/hci-troubleshoot-platform/commit/0bdd5f2de0a1c671003ad14b76519eeb325be721))
* **dsh:** 初始排查计划补回「诊断起点」，两实例门禁与提示同步收紧 ([#1740](https://github.com/tomturing/hci-troubleshoot-platform/issues/1740)) ([6a99f57](https://github.com/tomturing/hci-troubleshoot-platform/commit/6a99f57e21f997bde503acf216da80898d077450))
* **dsh:** 技能报告强制按模板输出并收敛取证 ([#1790](https://github.com/tomturing/hci-troubleshoot-platform/issues/1790)) ([b02833b](https://github.com/tomturing/hci-troubleshoot-platform/commit/b02833b55eb258084b5ee85f494da17f96fcb520))
* **dsh:** 统一修复全部技能路由缺失的 /skills 前缀 ([#1750](https://github.com/tomturing/hci-troubleshoot-platform/issues/1750)) ([70b84bf](https://github.com/tomturing/hci-troubleshoot-platform/commit/70b84bf9f054ebebb7bc3bb90e31538f02cb8cf2))
* **dsh:** 补充启动耗时埋点并兼容三级诊断起点计划 ([#1805](https://github.com/tomturing/hci-troubleshoot-platform/issues/1805)) ([64770b6](https://github.com/tomturing/hci-troubleshoot-platform/commit/64770b64ad8133cd340c67fbdab22adad5d3c197))
* **dsh:** 补齐 .env.example 与 Compose 对 remote-ssh-router 的契约引用 ([#1812](https://github.com/tomturing/hci-troubleshoot-platform/issues/1812)) ([b84df59](https://github.com/tomturing/hci-troubleshoot-platform/commit/b84df59d5d98cf5ae4419580d34b96ab1d4ce9a8))
* **dsh:** 补齐 remote-ssh-router package.json files 中的 .plugin-digest ([#1813](https://github.com/tomturing/hci-troubleshoot-platform/issues/1813)) ([2d497bc](https://github.com/tomturing/hci-troubleshoot-platform/commit/2d497bc15ec6650f3dadcf8b298034524cf42878))
* **helm:** db-migrate PreSync hook 超时放宽到 2400s，避免误杀冷缓存镜像拉取 ([#1842](https://github.com/tomturing/hci-troubleshoot-platform/issues/1842)) ([bf2ad2f](https://github.com/tomturing/hci-troubleshoot-platform/commit/bf2ad2f115f5fcd490f4beda76f1155b36c82b6e))
* **log-collect:** 5888 严格票据模式后管理端 P2 进度改走读口 upload_progress ([#1871](https://github.com/tomturing/hci-troubleshoot-platform/issues/1871)) ([463e86e](https://github.com/tomturing/hci-troubleshoot-platform/commit/463e86ec6869e70a467b71a6bd8889ec32af9d83))
* **log-collect:** P1上传失败归因与补交付兜底 ([e7ae72b](https://github.com/tomturing/hci-troubleshoot-platform/commit/e7ae72bb1ccfd1d162ffc39cdf10a60a1ab36ddd))
* **log-collect:** P2 代传撞人工同包 409 改为链尾确认而非无限重试 ([#1819](https://github.com/tomturing/hci-troubleshoot-platform/issues/1819)) ([7b48300](https://github.com/tomturing/hci-troubleshoot-platform/commit/7b48300cf09d9eb68948b26e7b4db9fd06112f50))
* **log-collect:** P2代传复用会话票据JTI不一致导致upload_status 403 ([#1872](https://github.com/tomturing/hci-troubleshoot-platform/issues/1872)) ([ebc1ace](https://github.com/tomturing/hci-troubleshoot-platform/commit/ebc1acef9d2a0c80982929e78fa26fd22bfff19f))
* **log-collect:** 交付令牌失效不再误判为需重连 SSH，同代际续签保留已传分片 ([#1775](https://github.com/tomturing/hci-troubleshoot-platform/issues/1775)) ([d00d272](https://github.com/tomturing/hci-troubleshoot-platform/commit/d00d272e54d2febc9325859d6df34f6c9fc320ba))
* **log-collect:** 交付重连失败按凭据事实分流，不再一律停成需重连 SSH ([#1782](https://github.com/tomturing/hci-troubleshoot-platform/issues/1782)) ([f41eaca](https://github.com/tomturing/hci-troubleshoot-platform/commit/f41eacaf1bfbb4950fa9deb944622d44a5fe9ca9))
* **log-collect:** 交付零字节活锁在界面上可辨识 ([#1778](https://github.com/tomturing/hci-troubleshoot-platform/issues/1778)) ([da2cfc5](https://github.com/tomturing/hci-troubleshoot-platform/commit/da2cfc517a07eafc5c32f71a819c4ce7e4991e0b))
* **log-collect:** 修复磁盘不足进度失败归因并动态估算采集空间 ([#1860](https://github.com/tomturing/hci-troubleshoot-platform/issues/1860)) ([b8347e1](https://github.com/tomturing/hci-troubleshoot-platform/commit/b8347e1038341cf5b5c3060e2280235c7f205a22))
* **log-collect:** 修复脚本与场景终态恢复非 PTY 轮询并接入平台兜底 ([#1865](https://github.com/tomturing/hci-troubleshoot-platform/issues/1865)) ([35d4e0e](https://github.com/tomturing/hci-troubleshoot-platform/commit/35d4e0e42ca74ba2c4aff0e2cbb0049dea004d6a))
* **log-collect:** 修复脚本版本详情500并展示MD5/SHA256摘要 ([#1859](https://github.com/tomturing/hci-troubleshoot-platform/issues/1859)) ([dc3ddd4](https://github.com/tomturing/hci-troubleshoot-platform/commit/dc3ddd4a13826a677b7ddee1e19e9509509e1a74))
* **log-collect:** 修正交付进度口径与P1降级P2的路径判据 ([#1876](https://github.com/tomturing/hci-troubleshoot-platform/issues/1876)) ([efdf272](https://github.com/tomturing/hci-troubleshoot-platform/commit/efdf2724dd7a12e0993a68582d40ba18b3c482f1))
* **log-collect:** 同参重复下发前置确认 + SSH 认证失败在预检阶段阻断 ([#1830](https://github.com/tomturing/hci-troubleshoot-platform/issues/1830)) ([13a0974](https://github.com/tomturing/hci-troubleshoot-platform/commit/13a0974e73f852eeab54252d957e098db2c7c08e))
* **log-collect:** 告警有界截断先保严重项，避免 003 被 002 挤出窗口 ([#1774](https://github.com/tomturing/hci-troubleshoot-platform/issues/1774)) ([7eb269d](https://github.com/tomturing/hci-troubleshoot-platform/commit/7eb269dba6f5da277e0a6f361d6266266e49aacb))
* **log-collect:** 周期筛选改为业务时区自然日，默认当天 ([#1755](https://github.com/tomturing/hci-troubleshoot-platform/issues/1755)) ([c7ff171](https://github.com/tomturing/hci-troubleshoot-platform/commit/c7ff17145365616a2cbb11ce6b788e6ea2a387dc))
* **log-collect:** 安装缺陷在探测与预检阶段暴露，缺场景原件不再误报专项名不一致 ([#1743](https://github.com/tomturing/hci-troubleshoot-platform/issues/1743)) ([6569529](https://github.com/tomturing/hci-troubleshoot-platform/commit/6569529df86b22b81f677d2506534d890b7cf587))
* **log-collect:** 已交付任务的补交付不再因会话已清理返回 500 ([#1776](https://github.com/tomturing/hci-troubleshoot-platform/issues/1776)) ([583bd9e](https://github.com/tomturing/hci-troubleshoot-platform/commit/583bd9ec7b0f5af9e8b2e49a50f73de5c746cb87))
* **log-collect:** 打包失败与漏收文件分成两个条件，不再共用「部分日志未收全」 ([#1771](https://github.com/tomturing/hci-troubleshoot-platform/issues/1771)) ([c071f6b](https://github.com/tomturing/hci-troubleshoot-platform/commit/c071f6b2c32c497c2642d476420cb411ff68b312))
* **log-collect:** 核验结论先提交再探测内容，detail 改库内原子合并 ([#1738](https://github.com/tomturing/hci-troubleshoot-platform/issues/1738)) ([022bc6b](https://github.com/tomturing/hci-troubleshoot-platform/commit/022bc6b7dc3f7ac5b0eca401ae524886ea8fa72f))
* **log-collect:** 管理端补取交付停滞判据所需的两个字段 ([#1779](https://github.com/tomturing/hci-troubleshoot-platform/issues/1779)) ([cd1cced](https://github.com/tomturing/hci-troubleshoot-platform/commit/cd1ccedf5d4aed7ff3e09e3a456f4555707875c8))
* **log-collect:** 节点已自证打包失败时不再显示「尚未探测包内容」 ([#1772](https://github.com/tomturing/hci-troubleshoot-platform/issues/1772)) ([00ba06e](https://github.com/tomturing/hci-troubleshoot-platform/commit/00ba06eed8c7090fde33f0efef98d21830b1208e))
* **log-collect:** 补齐任务响应脚本还原字段并同步创建响应回执 ([#1868](https://github.com/tomturing/hci-troubleshoot-platform/issues/1868)) ([ab4e416](https://github.com/tomturing/hci-troubleshoot-platform/commit/ab4e4162a83d37ef48f7d635b062fd33797dc159))
* **log-collect:** 识别包装脚本配套文件并修复未覆写默认场景脚本下发 ([#1861](https://github.com/tomturing/hci-troubleshoot-platform/issues/1861)) ([c0645ae](https://github.com/tomturing/hci-troubleshoot-platform/commit/c0645ae533a0a73d365f475e9d41b2c86dd37150))
* **log-collect:** 采集告警按节点合并，修复跨节点互相覆盖 ([#1773](https://github.com/tomturing/hci-troubleshoot-platform/issues/1773)) ([3bf5aec](https://github.com/tomturing/hci-troubleshoot-platform/commit/3bf5aec349f23654202de59a4279115a56ccb64f))
* **log-collect:** 采集报完成但包未落盘时不再立即判失败 ([#1780](https://github.com/tomturing/hci-troubleshoot-platform/issues/1780)) ([735f20c](https://github.com/tomturing/hci-troubleshoot-platform/commit/735f20cf8e04dd9a216d54640f63cd5198db3d73))
* **log-collect:** 零产物不再误判成功，并堵住同路径体积串味回填 ([#1765](https://github.com/tomturing/hci-troubleshoot-platform/issues/1765)) ([955085b](https://github.com/tomturing/hci-troubleshoot-platform/commit/955085be8b826d2096d3c4ba3bc9c1148cba2628))
* **log-server:** 发布门禁失败时打印原因，不再静默退出 ([#1736](https://github.com/tomturing/hci-troubleshoot-platform/issues/1736)) ([a675073](https://github.com/tomturing/hci-troubleshoot-platform/commit/a675073cb1dc54d25d2fcdcc57a921ae4870f6ff))
* **log-server:** 恢复 5888 首页免票据手动上传并保持 P1/P2 票据通道隔离 ([#1878](https://github.com/tomturing/hci-troubleshoot-platform/issues/1878)) ([fcbeaa5](https://github.com/tomturing/hci-troubleshoot-platform/commit/fcbeaa5788f0a0e900e21f64d6bf04feaec9c273))
* **obs:** ClickHouse system 日志表 TTL 用 postStart 幂等重放，防 Pod 重建丢失 ([#1845](https://github.com/tomturing/hci-troubleshoot-platform/issues/1845)) ([8ad2049](https://github.com/tomturing/hci-troubleshoot-platform/commit/8ad2049cbb7af1855e5ffeddf2c2f8eeca457470))
* **obs:** ClickHouse 内存 limit 4Gi→8Gi，根治后台合并 OOM 重试 ([#1849](https://github.com/tomturing/hci-troubleshoot-platform/issues/1849)) ([d7d95fb](https://github.com/tomturing/hci-troubleshoot-platform/commit/d7d95fbc05ad5a0bd6ea79b800b1f69b692fabe5))
* **obs:** ClickHouse 自诊断日志降载，根治 text_log 无限膨胀占满单核 ([#1844](https://github.com/tomturing/hci-troubleshoot-platform/issues/1844)) ([b7ee82a](https://github.com/tomturing/hci-troubleshoot-platform/commit/b7ee82a4ff3c1d33dcad03d9b52617dd93436e42))
* **obs:** postStart TTL 重放改为逐表重试，修复启动早期 UNKNOWN_TABLE 被吞 ([#1846](https://github.com/tomturing/hci-troubleshoot-platform/issues/1846)) ([5db0486](https://github.com/tomturing/hci-troubleshoot-platform/commit/5db04860cfa44bf5f610f87b9598c1652c317b14))
* **obs:** system 日志表 TTL 改配置级声明，替代 postStart 重放 ([#1847](https://github.com/tomturing/hci-troubleshoot-platform/issues/1847)) ([a25011b](https://github.com/tomturing/hci-troubleshoot-platform/commit/a25011be57df975cd871324f5d5023d8bab0b2a3))
* **obs:** 修复 langfuse-minio 镜像拉取失败 34 天 ([#1848](https://github.com/tomturing/hci-troubleshoot-platform/issues/1848)) ([dd3476a](https://github.com/tomturing/hci-troubleshoot-platform/commit/dd3476a6b133594400c987b0e5fd5f0910b7f188))
* **obs:** 补齐 Langfuse 根路径路由，修复刷新丢失 /langfuse 前缀 ([#1855](https://github.com/tomturing/hci-troubleshoot-platform/issues/1855)) ([28b7d73](https://github.com/tomturing/hci-troubleshoot-platform/commit/28b7d73749ba2962a82b9169acd92057bddeeeda))
* **obs:** 降低 ClickHouse 后台合并并发，防止系统表深层 part 反复 OOM ([#1851](https://github.com/tomturing/hci-troubleshoot-platform/issues/1851)) ([fd46be5](https://github.com/tomturing/hci-troubleshoot-platform/commit/fd46be5ec762d0228de07a4ff054e0c31e14a2ee))
* **security:** 加固 ticket-sync 解压目标校验与工具路径固定（SRC-2026-6775） ([#1807](https://github.com/tomturing/hci-troubleshoot-platform/issues/1807)) ([923ae99](https://github.com/tomturing/hci-troubleshoot-platform/commit/923ae997d4207c03b549e6495dcdd10837e6c6fd))
* **session-bi:** limit operations records to WeCom groups ([dae5af3](https://github.com/tomturing/hci-troubleshoot-platform/commit/dae5af37f75fb6857edde615db3e7a44362b6f76))
* **terminal_bridge:** 支持 WebSocket 分片消息重组，修复大脚本 create 丢失 ([#1863](https://github.com/tomturing/hci-troubleshoot-platform/issues/1863)) ([a2f2d31](https://github.com/tomturing/hci-troubleshoot-platform/commit/a2f2d31dafc9a99136d06f0b0813c72e4a252f04))
* **ticket-sync:** cleanup 墓碑不再阻断墓碑之后的新采集 ([#1826](https://github.com/tomturing/hci-troubleshoot-platform/issues/1826)) ([f642d4b](https://github.com/tomturing/hci-troubleshoot-platform/commit/f642d4b3d6f719e21ab793e164e1c4f31979e582))
* **ticket-sync:** 修复 UnrarPreferenceTest 未 patch _TOOL_UNRAR 缓存常量的单测问题 ([#1809](https://github.com/tomturing/hci-troubleshoot-platform/issues/1809)) ([599fccb](https://github.com/tomturing/hci-troubleshoot-platform/commit/599fccb76bf8ab509bb473a3ea2329c22e2b9a76))
* 交付路径事实优先于节点计划值，禁止回写覆盖 P2 中转 ([#1831](https://github.com/tomturing/hci-troubleshoot-platform/issues/1831)) ([502e804](https://github.com/tomturing/hci-troubleshoot-platform/commit/502e80462898af0f42267477ec0622691d690404))
* 修复三份 SRC 报告的鉴权与越权问题 ([#1803](https://github.com/tomturing/hci-troubleshoot-platform/issues/1803)) ([908a15b](https://github.com/tomturing/hci-troubleshoot-platform/commit/908a15b62510ddbbeb4dedd43a94b34c5cd25e36))
* 修复会话日志工具调用展示并增强企微交互视图 ([c648569](https://github.com/tomturing/hci-troubleshoot-platform/commit/c648569b2665669c925846f79d179ea2382cec8d))
* 修复日志收集交付活锁的 SSH 保活误杀与交付恢复闭环 ([f7dc384](https://github.com/tomturing/hci-troubleshoot-platform/commit/f7dc384c2d5dd75d98a09c7f7eadcc25269effb2))
* 修正 zip 超时误判为节点写盘空间不足 ([#1816](https://github.com/tomturing/hci-troubleshoot-platform/issues/1816)) ([60e5d47](https://github.com/tomturing/hci-troubleshoot-platform/commit/60e5d47ee60e52b67b7c33a23872966364b9e6b1))
* 区分正式报告与后续追问模板 ([8482de2](https://github.com/tomturing/hci-troubleshoot-platform/commit/8482de294ef83e15ad18a1cecfe870b25a432331))
* 固定 DSH WeCom 单连接发布策略 ([67b945b](https://github.com/tomturing/hci-troubleshoot-platform/commit/67b945b92f60762c6c8fee300ff23385232f1374))
* 完善 VDI 日志上传规则与前端进度反馈 ([e1f171a](https://github.com/tomturing/hci-troubleshoot-platform/commit/e1f171a0f521153524ba808315c30728c5693ebf))
* 强制企微首轮计划并完善会话 BI ([04400c8](https://github.com/tomturing/hci-troubleshoot-platform/commit/04400c84cd1fb40e63a5feee122817a6c43bbddd))
* 统一企微群初始排查计划与报告顺序 ([c90bf2b](https://github.com/tomturing/hci-troubleshoot-platform/commit/c90bf2b669473567ac40b5be46f02149f6832fa8))
* 补 asyscol 默认收集清单快照并修正文档 ([#1838](https://github.com/tomturing/hci-troubleshoot-platform/issues/1838)) ([cd6b5f0](https://github.com/tomturing/hci-troubleshoot-platform/commit/cd6b5f019e33100fa11016739458f724d3b62096))
* 调整企微诊断报告结构与计划文案 ([#1781](https://github.com/tomturing/hci-troubleshoot-platform/issues/1781)) ([2347c2c](https://github.com/tomturing/hci-troubleshoot-platform/commit/2347c2cc6157786a2460b8fd00dc07e1c274f3b7))


### 📝 文档

* **log-collect:** 修正交付路径覆盖事件文档统计并补部署后真链验证 ([#1832](https://github.com/tomturing/hci-troubleshoot-platform/issues/1832)) ([4682eca](https://github.com/tomturing/hci-troubleshoot-platform/commit/4682eca51334fc982904f591b259cf7ef1a310f1))
* **log-collect:** 补记迁移 073 已在 staging 执行且变更 0 行 ([#1777](https://github.com/tomturing/hci-troubleshoot-platform/issues/1777)) ([b3aa3c6](https://github.com/tomturing/hci-troubleshoot-platform/commit/b3aa3c6a058a723030c98cec68bf5874d4abb2cd))
* 脱敏事件文档中的历史默认口令明文 ([#1808](https://github.com/tomturing/hci-troubleshoot-platform/issues/1808)) ([5cef0b5](https://github.com/tomturing/hci-troubleshoot-platform/commit/5cef0b59d9d2e27f26766204d7976b19be26177f))
* 补齐 6773/6775 收口状态与事后审计结论 ([#1815](https://github.com/tomturing/hci-troubleshoot-platform/issues/1815)) ([f02375c](https://github.com/tomturing/hci-troubleshoot-platform/commit/f02375c5d087d54e90d7ad37647f3079f35986e3))

## [2.39.0](https://github.com/tomturing/hci-troubleshoot-platform/compare/v2.38.0...v2.39.0) (2026-12-01)


### ✨ 新功能

* **admin:** 优化日志收集任务进展面板展示 ([#1702](https://github.com/tomturing/hci-troubleshoot-platform/issues/1702)) ([147caf9](https://github.com/tomturing/hci-troubleshoot-platform/commit/147caf91eaadaebe5376cae603261a9c3a9862e4))
* **dsh:** 新会话默认完全权限并启用同轮次继承 workflow ([#1680](https://github.com/tomturing/hci-troubleshoot-platform/issues/1680)) ([4fac01a](https://github.com/tomturing/hci-troubleshoot-platform/commit/4fac01a4f82b7c54a4820cc3190c8bdfa8e9552d))
* **log-collect:** LC-INSTALL-010 失败态增加强制重装入口 ([1f04ee3](https://github.com/tomturing/hci-troubleshoot-platform/commit/1f04ee32d0a990ed66af4d0e19d78f6b2bce6a4d))
* **log-collect:** 内容核验改由 5888 归档件，消除已交付误判有疑点 ([#1708](https://github.com/tomturing/hci-troubleshoot-platform/issues/1708)) ([3b2c4de](https://github.com/tomturing/hci-troubleshoot-platform/commit/3b2c4deba05442ac757ba3ff14ec8abeb2439456))
* **log-collect:** 完成 terminal_bridge 持续上报与 custom-ui 三域状态机收口（PR 3+4） ([#1694](https://github.com/tomturing/hci-troubleshoot-platform/issues/1694)) ([d630675](https://github.com/tomturing/hci-troubleshoot-platform/commit/d630675805a395c1dd95be35e89b0088136e0b7c))
* **log-collect:** 完成后台对账韧性/可观测性与桥接端观测协程持久化收口 ([#1704](https://github.com/tomturing/hci-troubleshoot-platform/issues/1704)) ([4079998](https://github.com/tomturing/hci-troubleshoot-platform/commit/40799984819c36fe73b393374f9d542255cda8d9))
* **log-collect:** 旧版桥误判精确改判为升级提示 ([#1706](https://github.com/tomturing/hci-troubleshoot-platform/issues/1706)) ([4359478](https://github.com/tomturing/hci-troubleshoot-platform/commit/43594786f564cfb79f187de70bed2eae6654b370))
* **log-collect:** 重构日志收集三域状态机后端对账引擎与多客户端接管 ([#1693](https://github.com/tomturing/hci-troubleshoot-platform/issues/1693)) ([9646bd9](https://github.com/tomturing/hci-troubleshoot-platform/commit/9646bd967eaa2aee405f196036025483c1e20167))
* **log-server:** 上传页在传输前拦截未写完的 zip ([#1731](https://github.com/tomturing/hci-troubleshoot-platform/issues/1731)) ([bc8e48b](https://github.com/tomturing/hci-troubleshoot-platform/commit/bc8e48b96b1281301a23590859e4ba65e1746d42))
* **log-server:** 纳管 5888 日志服务器源码并新增完整工单状态查询接口 ([#1692](https://github.com/tomturing/hci-troubleshoot-platform/issues/1692)) ([c0e761f](https://github.com/tomturing/hci-troubleshoot-platform/commit/c0e761f91ffe093e11f3fadabaf130265e294d4f))
* **terminal:** 新增实时交互终端模式二并支持 PTY 窗口自适应与完整回放录制 ([#1682](https://github.com/tomturing/hci-troubleshoot-platform/issues/1682)) ([82d1389](https://github.com/tomturing/hci-troubleshoot-platform/commit/82d1389c63f109de440a0f32b7a519c663a4ef9f))
* **ticket-sync:** 手动同步放开内容判定，自动巡检保持不变 ([#1671](https://github.com/tomturing/hci-troubleshoot-platform/issues/1671)) ([09f1e7d](https://github.com/tomturing/hci-troubleshoot-platform/commit/09f1e7d20f4c43c7144c38e569dc3b6b467bf057))
* **ticket-sync:** 支持解压节点每日 tar.zst 归档 ([#1678](https://github.com/tomturing/hci-troubleshoot-platform/issues/1678)) ([44eda50](https://github.com/tomturing/hci-troubleshoot-platform/commit/44eda50e2aa717ae7a9df3d2378318588050343d))


### 🐛 Bug 修复

* **acli:** 插件单文件上限由 1MiB 上调至 5MiB ([#1663](https://github.com/tomturing/hci-troubleshoot-platform/issues/1663)) ([d7e15fa](https://github.com/tomturing/hci-troubleshoot-platform/commit/d7e15fa96725bede1cc68026d7d7f6ccb330121a))
* **bridge:** 修复 obslog worker 泄漏导致的 CI 临时目录清理失败 ([#1697](https://github.com/tomturing/hci-troubleshoot-platform/issues/1697)) ([dc06316](https://github.com/tomturing/hci-troubleshoot-platform/commit/dc063161e06b5be560bda48dc155402a36cc3d80))
* **case-service:** 修复认领 SQL 参数歧义导致 500 ([#1721](https://github.com/tomturing/hci-troubleshoot-platform/issues/1721)) ([b624bbc](https://github.com/tomturing/hci-troubleshoot-platform/commit/b624bbc53df25b6da0fdf8dbf635e935733a1746))
* **ci:** DSH 晋级远端复核补回 Offline values 与第三个实参 ([#1729](https://github.com/tomturing/hci-troubleshoot-platform/issues/1729)) ([fc288fb](https://github.com/tomturing/hci-troubleshoot-platform/commit/fc288fb57216ac0602684e11bf053b7c103c3816))
* **delivery:** 补齐等待阶段契约并修复交付会话跨节点误投 ([#1667](https://github.com/tomturing/hci-troubleshoot-platform/issues/1667)) ([0a1f20b](https://github.com/tomturing/hci-troubleshoot-platform/commit/0a1f20b4a63de3ed89dfd3b8ed0fcdecbd2fb34c))
* **dsh:** 0.2.3 制品换成可直装的标准 bundle ([#1668](https://github.com/tomturing/hci-troubleshoot-platform/issues/1668)) ([0e37f55](https://github.com/tomturing/hci-troubleshoot-platform/commit/0e37f555b1aaceff462d7b0283cb6d99ccd036be))
* **dsh:** 启动前清理失效 profile 依赖，修复镜像升级 CrashLoop ([#1674](https://github.com/tomturing/hci-troubleshoot-platform/issues/1674)) ([c8d95df](https://github.com/tomturing/hci-troubleshoot-platform/commit/c8d95df540b33e21e0629b730671c4decf8da0cd))
* **dsh:** 已满足 profile 时跳过插件安装，避免启动探针超时 ([#1675](https://github.com/tomturing/hci-troubleshoot-platform/issues/1675)) ([c8fee79](https://github.com/tomturing/hci-troubleshoot-platform/commit/c8fee794b1bc6712746216dbb304b9c22f7adc6b))
* **log-collect:** 不支持场景不展示并在建任务前阻断 ([#1676](https://github.com/tomturing/hci-troubleshoot-platform/issues/1676)) ([ff2a225](https://github.com/tomturing/hci-troubleshoot-platform/commit/ff2a22510f24a470e03f1db48dfbf4eda14b9dfe))
* **log-collect:** 任务进展翻页被查询逻辑重置回第 1 页 ([#1717](https://github.com/tomturing/hci-troubleshoot-platform/issues/1717)) ([d30bc7a](https://github.com/tomturing/hci-troubleshoot-platform/commit/d30bc7a232ec92f4a9cd8aeeeadbdf98d8d98497))
* **log-collect:** 体积已精确匹配时 mtime 不再拦人，只留痕 ([#1713](https://github.com/tomturing/hci-troubleshoot-platform/issues/1713)) ([11420b0](https://github.com/tomturing/hci-troubleshoot-platform/commit/11420b00a164822a0559ea71a1a51224cca00284))
* **log-collect:** 修复日志收集交付空转、预检越界、network-probe 500 与 P1 归档假失败 ([#1681](https://github.com/tomturing/hci-troubleshoot-platform/issues/1681)) ([b34210b](https://github.com/tomturing/hci-troubleshoot-platform/commit/b34210b03aaf8ee06c245aeef519f37eb3b8e705))
* **log-collect:** 加固三域状态机的写入鉴权、失败转正与并发收敛 ([#1696](https://github.com/tomturing/hci-troubleshoot-platform/issues/1696)) ([f016eba](https://github.com/tomturing/hci-troubleshoot-platform/commit/f016ebae50585bf4c4432bc5087f0ac7f96d9371))
* **log-collect:** 同节点探测恢复后自动清除 acli 失败态 [env:staging:aihci][agent:codebuddy] ([d49e9d2](https://github.com/tomturing/hci-troubleshoot-platform/commit/d49e9d2f0d2e9ee96958efbcc105638de017df4a))
* **log-collect:** 对账 detail 改原子合并，不再抹掉内容核验结论 ([#1716](https://github.com/tomturing/hci-troubleshoot-platform/issues/1716)) ([a15110c](https://github.com/tomturing/hci-troubleshoot-platform/commit/a15110c06689c23373088785350e780c61f4c364))
* **log-collect:** 快检未回时仍保留接管入口 ([#1720](https://github.com/tomturing/hci-troubleshoot-platform/issues/1720)) ([aece799](https://github.com/tomturing/hci-troubleshoot-platform/commit/aece799c086b47cd74f354506802cd92e17a136a))
* **log-collect:** 接管后不再误留接管提示且保留认领入口 ([#1718](https://github.com/tomturing/hci-troubleshoot-platform/issues/1718)) ([0b342d7](https://github.com/tomturing/hci-troubleshoot-platform/commit/0b342d7ec8193f03a2d03f1b997ba65fa54cb658))
* **log-collect:** 插件未落盘自动重装一次并修正 LC-INSTALL-010 处理文案 ([#1734](https://github.com/tomturing/hci-troubleshoot-platform/issues/1734)) ([eae32a1](https://github.com/tomturing/hci-troubleshoot-platform/commit/eae32a15ca26c4ad02e86fc031c590349308c327))
* **log-collect:** 放开 ck_lcam_source 约束，允许 log_server 来源 ([#1712](https://github.com/tomturing/hci-troubleshoot-platform/issues/1712)) ([7794e2c](https://github.com/tomturing/hci-troubleshoot-platform/commit/7794e2cacd3750d6da076b5f55e6d61d3d8e827c))
* **log-collect:** 核验证据链加固——上传回执、发送字节数、残留包基线 ([#1688](https://github.com/tomturing/hci-troubleshoot-platform/issues/1688)) ([f2f3663](https://github.com/tomturing/hci-troubleshoot-platform/commit/f2f36630a1ce5f0624b703cb4e266080e698778d))
* **log-collect:** 节点清单为空精确归因，纠正 5888 提示误导 ([#1707](https://github.com/tomturing/hci-troubleshoot-platform/issues/1707)) ([969f4f9](https://github.com/tomturing/hci-troubleshoot-platform/commit/969f4f924a49db6efc1cf69707d16920592c8a6c))
* **log-collect:** 节点清单获取失败落诊断并修正 LC-SPC-012 归因 ([#1709](https://github.com/tomturing/hci-troubleshoot-platform/issues/1709)) ([aee661c](https://github.com/tomturing/hci-troubleshoot-platform/commit/aee661cbb2a3505346c57620fcaf5ffc37a00d03))
* **log-collect:** 补偿扫描不得排除 unsupported，否则 5888 升级后无人接上 ([#1711](https://github.com/tomturing/hci-troubleshoot-platform/issues/1711)) ([0ca4738](https://github.com/tomturing/hci-troubleshoot-platform/commit/0ca473844d35b488d75d90b889ab5525d7f657dd))
* **log-collect:** 质量约束补齐 incomplete，收敛为单一字面量 ([#1715](https://github.com/tomturing/hci-troubleshoot-platform/issues/1715)) ([91cc35e](https://github.com/tomturing/hci-troubleshoot-platform/commit/91cc35e2ed55ad6893a36251d004fd23b6f2bb3e))
* **log-collect:** 重装后收起入口、静音空转回执、显式提示降级 ([#1727](https://github.com/tomturing/hci-troubleshoot-platform/issues/1727)) ([954a753](https://github.com/tomturing/hci-troubleshoot-platform/commit/954a7538cc467789b655ce51155546189a93e49f))
* **log-collect:** 重装过程与结果常驻可见，并说明历史诊断不可改写 ([b22d1c2](https://github.com/tomturing/hci-troubleshoot-platform/commit/b22d1c2ab93fb7fffa5367017649d0f0e599635d))
* **log-collect:** 闭合接管节点校验、跨端门禁、epoch 签发与同阶段状态单调 ([#1703](https://github.com/tomturing/hci-troubleshoot-platform/issues/1703)) ([b6eb974](https://github.com/tomturing/hci-troubleshoot-platform/commit/b6eb9744748954a41f35c27542c0b5dd3a94836f))
* **log-server:** /healthz 回报 build 标记，轮换脚本不再误报成功 ([#1714](https://github.com/tomturing/hci-troubleshoot-platform/issues/1714)) ([8a604c1](https://github.com/tomturing/hci-troubleshoot-platform/commit/8a604c16f521afbbe447f55905faa502c77f42ec))
* **log-server:** 5888 同工单并发收尾暂存件互删导致规范名丢失 ([#1722](https://github.com/tomturing/hci-troubleshoot-platform/issues/1722)) ([add1808](https://github.com/tomturing/hci-troubleshoot-platform/commit/add1808f333e81305256805874f853c1b20092cf))
* **log-server:** 发布脚本支持子目录运行时文件 ([#1732](https://github.com/tomturing/hci-troubleshoot-platform/issues/1732)) ([315ed9d](https://github.com/tomturing/hci-troubleshoot-platform/commit/315ed9dcf66f5e09d8a503e0254325a86b6d90ff))
* **log-server:** 发布门禁改按连接队列判空闲，不再被 keep-alive 挡住 ([#1728](https://github.com/tomturing/hci-troubleshoot-platform/issues/1728)) ([ae4116d](https://github.com/tomturing/hci-troubleshoot-platform/commit/ae4116df45492b77d369d558244640580889eaae))
* **log-sync:** 单包损坏不再拖死整单同步，5888 落盘前校验 zip 结构 ([#1725](https://github.com/tomturing/hci-troubleshoot-platform/issues/1725)) ([7be06e4](https://github.com/tomturing/hci-troubleshoot-platform/commit/7be06e486db9c064f61fd5e3c3a357675edb0237))
* **terminal:** 拦截侧栏折叠或展开初期极窄容器误触发 2 列 fit 与 resize ([#1683](https://github.com/tomturing/hci-troubleshoot-platform/issues/1683)) ([5257164](https://github.com/tomturing/hci-troubleshoot-platform/commit/52571648543d5573a9efed380cd9248a17282604))
* **ui:** 修正 retrying 阶段被渲染成上传中 ([#1670](https://github.com/tomturing/hci-troubleshoot-platform/issues/1670)) ([d157415](https://github.com/tomturing/hci-troubleshoot-platform/commit/d15741590738cb25d84ceb21823f6869d8584706))
* 日志收集修复残留收口 ([#1679](https://github.com/tomturing/hci-troubleshoot-platform/issues/1679)) ([55266b5](https://github.com/tomturing/hci-troubleshoot-platform/commit/55266b5a5e97beb6e0ed8449c4b46e278069291f))
* 日志收集归档体积误报——期望值绑定观测来源 ([#1686](https://github.com/tomturing/hci-troubleshoot-platform/issues/1686)) ([64b4ec3](https://github.com/tomturing/hci-troubleshoot-platform/commit/64b4ec3c8ddd8e9e5173991e78b7583805ad5adb))


### ♻️ 代码重构

* **dsh:** 插件改为固定源码目录装配，环境晋级同步两实例 tag ([#1724](https://github.com/tomturing/hci-troubleshoot-platform/issues/1724)) ([01f876e](https://github.com/tomturing/hci-troubleshoot-platform/commit/01f876e930003e828d13a3f9982b549482f8b744))


### 📝 文档

* **log-sync:** 补记残包工单的上线方式与现场状态 ([#1726](https://github.com/tomturing/hci-troubleshoot-platform/issues/1726)) ([11a9eb2](https://github.com/tomturing/hci-troubleshoot-platform/commit/11a9eb27777228e33c4c6eda3b126094e5032c27))

## [2.38.0](https://github.com/tomturing/hci-troubleshoot-platform/compare/v2.37.0...v2.38.0) (2026-11-25)


### ✨ 新功能

* **customer-ui:** 日志收集探测卡展示版本架构与 acli版本 ([#1638](https://github.com/tomturing/hci-troubleshoot-platform/issues/1638)) ([5a3623c](https://github.com/tomturing/hci-troubleshoot-platform/commit/5a3623c59276dd8b1a39987fab89bec9abc9bb19))
* **log-collect:** 桥接版本随证据请求上报，平台可归因 ([#1655](https://github.com/tomturing/hci-troubleshoot-platform/issues/1655)) ([75eed9c](https://github.com/tomturing/hci-troubleshoot-platform/commit/75eed9c5d967a3e3a3ee79c074195750a13fed49))


### 🐛 Bug 修复

* **acli:** 临时兼容旧命名安装包，恢复被 probe_failed 冻结的升级判定 ([#1651](https://github.com/tomturing/hci-troubleshoot-platform/issues/1651)) ([7908bc1](https://github.com/tomturing/hci-troubleshoot-platform/commit/7908bc1733f6f1c9daded058774a626b500c9e62))
* **acli:** 放宽插件单文件上限至 1MiB 并对齐保存校验与鉴权提示 ([#1660](https://github.com/tomturing/hci-troubleshoot-platform/issues/1660)) ([e4e4002](https://github.com/tomturing/hci-troubleshoot-platform/commit/e4e40024307710b69e03e8f127f0443b7e70bf78))
* **acli:** 自签证书平台补 tls_insecure 授权，修复插件同步 x509 失败 ([#1661](https://github.com/tomturing/hci-troubleshoot-platform/issues/1661)) ([6b6796b](https://github.com/tomturing/hci-troubleshoot-platform/commit/6b6796ba177d6ef93eaa5f98ffe8c6f999585d4d))
* **admin-ui:** 补 session-bi 新前缀转发，修复 /api/session-bi/* 404 ([#1636](https://github.com/tomturing/hci-troubleshoot-platform/issues/1636)) ([56b73ae](https://github.com/tomturing/hci-troubleshoot-platform/commit/56b73ae08efc36b3226326c6c11f684680e1118c))
* **delivery:** 交付等待阶段不再永久冻结，节点命令加硬超时 ([#1648](https://github.com/tomturing/hci-troubleshoot-platform/issues/1648)) ([7ea91e5](https://github.com/tomturing/hci-troubleshoot-platform/commit/7ea91e5df0e856d0e0918820169c1b2f729df55f))
* **log-collect:** 修复 LC-INSTALL-010 误报（运行时进度文件不得作为安装期判据） ([#1640](https://github.com/tomturing/hci-troubleshoot-platform/issues/1640)) ([d3438ed](https://github.com/tomturing/hci-troubleshoot-platform/commit/d3438ed4f0b8b056ab627b557591b56a56da6df4))
* **log-collect:** 修复英文 help 长标签误报节点不支持 ([#1646](https://github.com/tomturing/hci-troubleshoot-platform/issues/1646)) ([3303e67](https://github.com/tomturing/hci-troubleshoot-platform/commit/3303e67d84f8fc8d131bcfac082677692342b7ee))
* **log-collect:** 修复证据上报派生遮蔽 sqlalchemy.text 导致 500 ([#1658](https://github.com/tomturing/hci-troubleshoot-platform/issues/1658)) ([e00166e](https://github.com/tomturing/hci-troubleshoot-platform/commit/e00166e6f4c854c7289abb062abc468955cd5cde))
* **log-collect:** 清单快照不再被质量门槛吞掉，存量回填 069 ([#1659](https://github.com/tomturing/hci-troubleshoot-platform/issues/1659)) ([41966f6](https://github.com/tomturing/hci-troubleshoot-platform/commit/41966f63e7380c8e27f1262d3d13f50e50cc0b11))
* **log-collect:** 结果态重开面板必须重读平台快照 ([#1654](https://github.com/tomturing/hci-troubleshoot-platform/issues/1654)) ([7e2c577](https://github.com/tomturing/hci-troubleshoot-platform/commit/7e2c577f31b854918d81d0ae83a89947a53212df))
* **log-collect:** 采集等待预算耗尽不再误判失败 ([#1650](https://github.com/tomturing/hci-troubleshoot-platform/issues/1650)) ([ce777db](https://github.com/tomturing/hci-troubleshoot-platform/commit/ce777db31241bad33ae43834f204b6cb0795f8a7))
* 修复诊断会话子资源会话存在性校验（SRC 批量验证）([#1643](https://github.com/tomturing/hci-troubleshoot-platform/issues/1643)) ([d22a48e](https://github.com/tomturing/hci-troubleshoot-platform/commit/d22a48e305c7b5c0abc041124f58b21dbd43ddcd))
* 修正 Alloy token 脱敏正则与语法 ([#1642](https://github.com/tomturing/hci-troubleshoot-platform/issues/1642)) ([6301b5d](https://github.com/tomturing/hci-troubleshoot-platform/commit/6301b5dbc913f23e6f7f22d9fec77eb3fb9cb918))
* 日志收集旧包判定改为节点内相对时间并纠正提示 ([#1644](https://github.com/tomturing/hci-troubleshoot-platform/issues/1644)) ([cef9e5f](https://github.com/tomturing/hci-troubleshoot-platform/commit/cef9e5fc0fa2ebe393a369bbbfba4cb6762f4970))
* 日志采集观察模式支持页面重开恢复与交接审计 ([#1656](https://github.com/tomturing/hci-troubleshoot-platform/issues/1656)) ([7cbf9cb](https://github.com/tomturing/hci-troubleshoot-platform/commit/7cbf9cb44c117eb3a637cf5b28b3ba03790ab95b))
* 根治 DSH token 入日志泄露并收窄 Grafana 匿名权限 ([#1641](https://github.com/tomturing/hci-troubleshoot-platform/issues/1641)) ([8ab8bab](https://github.com/tomturing/hci-troubleshoot-platform/commit/8ab8bab9796effa7aa3e9f66401cf8074bf4e95d))
* 隔离 4443 公网入口与 4888 管理面的前后端 ([#1639](https://github.com/tomturing/hci-troubleshoot-platform/issues/1639)) ([249ba2d](https://github.com/tomturing/hci-troubleshoot-platform/commit/249ba2dc1d82943b2a547b1402edb59354bf61c9))

## [2.37.0](https://github.com/tomturing/hci-troubleshoot-platform/compare/v2.36.0...v2.37.0) (2026-11-23)


### ✨ 新功能

* **acli:** admin-ui 插件管理与平台服务端下发编排（重新设计） ([#1513](https://github.com/tomturing/hci-troubleshoot-platform/issues/1513)) ([cc882f1](https://github.com/tomturing/hci-troubleshoot-platform/commit/cc882f1024fa92223315a81c741aa98635d6cfe2))
* **acli:** 复用已登录 SSH 会话下发，支持全部环境；菜单与内置更新口径订正 ([#1518](https://github.com/tomturing/hci-troubleshoot-platform/issues/1518)) ([1bc82b2](https://github.com/tomturing/hci-troubleshoot-platform/commit/1bc82b2ca82989c97891927f297fc7e279a6e0c6))
* **admin-ui:** 内嵌页高度自适应 + 全屏入口，知识库改名移位 ([#1563](https://github.com/tomturing/hci-troubleshoot-platform/issues/1563)) ([27b2b36](https://github.com/tomturing/hci-troubleshoot-platform/commit/27b2b367bb1e3c93a39a07b773cc7d16171eb27d))
* **admin-ui:** 技能管理新增导入技能（SKILL.md 解析预填） ([#1556](https://github.com/tomturing/hci-troubleshoot-platform/issues/1556)) ([f7c8cd2](https://github.com/tomturing/hci-troubleshoot-platform/commit/f7c8cd2fb2e8987a640dbd52726abc7f1984c819))
* **admin-ui:** 日志收集默认进入任务进展并支持全周期筛选 ([#1534](https://github.com/tomturing/hci-troubleshoot-platform/issues/1534)) ([fef13ff](https://github.com/tomturing/hci-troubleshoot-platform/commit/fef13ff6fb0e68ceb30d150a54a38c79c2418f06))
* **admin:** acli 插件配置下发页面与全链路闭环 ([#1508](https://github.com/tomturing/hci-troubleshoot-platform/issues/1508)) ([e347942](https://github.com/tomturing/hci-troubleshoot-platform/commit/e3479428cc021929ece4948b798bc23036edd0bf))
* **bridge:** SSH 会话整体保活（心跳终身化 + 任务钉住 + 会话自愈） ([#1623](https://github.com/tomturing/hci-troubleshoot-platform/issues/1623)) ([ca5e1ff](https://github.com/tomturing/hci-troubleshoot-platform/commit/ca5e1ff4486b4cd91941ae7cdccde5f85c578df6))
* **deploy:** DSH v1/v2 插件装配分流（WeKnora v2）并补 ticket-sync 解包脚本 ([#1633](https://github.com/tomturing/hci-troubleshoot-platform/issues/1633)) ([456beb2](https://github.com/tomturing/hci-troubleshoot-platform/commit/456beb2604da355f1240fcdf1c6b791f3e230218))
* **deploy:** WeKnora full 部署闭环（Neo4j + MinIO） ([#1625](https://github.com/tomturing/hci-troubleshoot-platform/issues/1625)) ([8206569](https://github.com/tomturing/hci-troubleshoot-platform/commit/8206569be262afb71beee3e74eb68ce5baf710af))
* **dsh:** 新增 DSH 离线诊断实例并接入管理台，合并工单多次采集包 ([#1501](https://github.com/tomturing/hci-troubleshoot-platform/issues/1501)) ([1677994](https://github.com/tomturing/hci-troubleshoot-platform/commit/16779941d7f834ef72bc2eb839d910646a312f2b))
* **dsh:** 独立校验离线实例配置契约并收口插件制品 ([#1570](https://github.com/tomturing/hci-troubleshoot-platform/issues/1570)) ([8f783a8](https://github.com/tomturing/hci-troubleshoot-platform/commit/8f783a88feff83be2c1ba31c063a6c9a3debc6cd))
* **log-collect:** P2 交付终态以 5888 归档核验为准 ([#1539](https://github.com/tomturing/hci-troubleshoot-platform/issues/1539)) ([6d7e0d2](https://github.com/tomturing/hci-troubleshoot-platform/commit/6d7e0d2fa59cd5f6262b18fde11eb401f15dc3fe))
* **log-collect:** 三段五组件定界与首个异常点归因 ([#1499](https://github.com/tomturing/hci-troubleshoot-platform/issues/1499)) ([912982e](https://github.com/tomturing/hci-troubleshoot-platform/commit/912982e22c5a30fc6cf3ae515336e5d7428dfc34))
* **log-collect:** 失败兜底 P0——前置插件校验、产物对账、spc 自证与失败快照 ([#1617](https://github.com/tomturing/hci-troubleshoot-platform/issues/1617)) ([f4622bc](https://github.com/tomturing/hci-troubleshoot-platform/commit/f4622bcba21a1e8199ab9b9f0ed8a63afae6cced))
* **log-collect:** 失败兜底 P1（终态停轮询/失败产物补登记/参数快照/空包细分码） ([#1619](https://github.com/tomturing/hci-troubleshoot-platform/issues/1619)) ([e4d8be4](https://github.com/tomturing/hci-troubleshoot-platform/commit/e4d8be4d1b5b357daa12f4633effb1f9af15e0d7))
* **log-collect:** 收集脚本库管理与随任务下发 ([#1569](https://github.com/tomturing/hci-troubleshoot-platform/issues/1569)) ([87416a3](https://github.com/tomturing/hci-troubleshoot-platform/commit/87416a3dd4fab16ec7dd6bda4dd2e03b48218beb))
* **log-collect:** 日志收集可观测性与显示口径统一（方案 D 一次性交付） ([#1490](https://github.com/tomturing/hci-troubleshoot-platform/issues/1490)) ([f96b0bf](https://github.com/tomturing/hci-troubleshoot-platform/commit/f96b0bfbc4a252f024065e909ed8841eb9b83ea1))
* **log-collect:** 节点日志采集范围扩展到 acli 全目录 .log ([#1615](https://github.com/tomturing/hci-troubleshoot-platform/issues/1615)) ([efeb9ef](https://github.com/tomturing/hci-troubleshoot-platform/commit/efeb9efc956ad2587a78945421053df009006ea2))
* **observability:** 云端桥日志直传不依赖浏览器，补齐崩溃窗口 ([#1544](https://github.com/tomturing/hci-troubleshoot-platform/issues/1544)) ([d5f21a6](https://github.com/tomturing/hci-troubleshoot-platform/commit/d5f21a6818d9809aaa09a9aedc0423229dcd790c))
* **obs:** 补 node-exporter 数据源并静态采集 ticket-sync，让磁盘告警真正能响 ([#1494](https://github.com/tomturing/hci-troubleshoot-platform/issues/1494)) ([6e679c4](https://github.com/tomturing/hci-troubleshoot-platform/commit/6e679c4ecb98ef0826f895032dfe77570dad57e8))
* **terminal_bridge:** logpush L1-L4 完备性增强——全量补传/分段 outbox/stderr 包装，零静默丢弃 ([#1584](https://github.com/tomturing/hci-troubleshoot-platform/issues/1584)) ([08a44d0](https://github.com/tomturing/hci-troubleshoot-platform/commit/08a44d028fdbdd078525d77546185fdcca7d8680))
* **weknora:** admin-ui 同源内嵌 WeKnora 知识库（问答 + 管理台） ([#1559](https://github.com/tomturing/hci-troubleshoot-platform/issues/1559)) ([b5c1c11](https://github.com/tomturing/hci-troubleshoot-platform/commit/b5c1c11182fb57710abd654be7b314870630a3c4))
* 日志收集全链路报错文案收敛到唯一契约（含遗留项一次收口） ([2dd1d13](https://github.com/tomturing/hci-troubleshoot-platform/commit/2dd1d13daed5fc1cde63adfdc3839427edc33a1e))
* 统一服务 grace 并让滚动发布不中断在途任务 ([#1627](https://github.com/tomturing/hci-troubleshoot-platform/issues/1627)) ([d53f906](https://github.com/tomturing/hci-troubleshoot-platform/commit/d53f90630e60c862b8d5c357aa19a1878fdc9eb1))
* 采集告警统一派生与客户三问展示 ([#1626](https://github.com/tomturing/hci-troubleshoot-platform/issues/1626)) ([55b6324](https://github.com/tomturing/hci-troubleshoot-platform/commit/55b6324b3cdbf89c50aaf2d6c5e8d53e36db86df))


### 🐛 Bug 修复

* **acli:** P0 止血——回滚前提、非原子写、幂等三态、上传体积、env_code 迁移 ([#1548](https://github.com/tomturing/hci-troubleshoot-platform/issues/1548)) ([aa14ec2](https://github.com/tomturing/hci-troubleshoot-platform/commit/aa14ec2f2760659022f42c7af351f3cf87c03b58))
* **acli:** 内置覆盖补齐 stage 目录，避免 builtin_stage_copy_failed ([#1533](https://github.com/tomturing/hci-troubleshoot-platform/issues/1533)) ([133c5b4](https://github.com/tomturing/hci-troubleshoot-platform/commit/133c5b476e14614367650ff89a4fb08c5487b8f6))
* **acli:** 大脚本按多条 WS 命令分片下发 ([#1529](https://github.com/tomturing/hci-troubleshoot-platform/issues/1529)) ([21bcfde](https://github.com/tomturing/hci-troubleshoot-platform/commit/21bcfde6e1b0923107fa555be8429b1ff93b934d))
* **acli:** 拆分写入 SQL 的绑定参数避免 asyncpg 类型歧义 ([#1514](https://github.com/tomturing/hci-troubleshoot-platform/issues/1514)) ([2e5dcca](https://github.com/tomturing/hci-troubleshoot-platform/commit/2e5dcca5ed2fd26bcffc65a6d1bb602ea07bdad1))
* **acli:** 放行插件发布 10MB 请求体 ([#1525](https://github.com/tomturing/hci-troubleshoot-platform/issues/1525)) ([b8c754a](https://github.com/tomturing/hci-troubleshoot-platform/commit/b8c754a0ea72751a0fe63821a392b0b94d372921))
* **acli:** 无 RETURNING 的写语句不再读取结果集 ([#1515](https://github.com/tomturing/hci-troubleshoot-platform/issues/1515)) ([05e1369](https://github.com/tomturing/hci-troubleshoot-platform/commit/05e1369fcb9df4e7b55b83e96516bac9c0b0a595))
* **acli:** 服务端 WS 握手携带同源 Origin 以通过 cluster bridge 校验 ([#1516](https://github.com/tomturing/hci-troubleshoot-platform/issues/1516)) ([0045ef8](https://github.com/tomturing/hci-troubleshoot-platform/commit/0045ef8bfa8d8c9b5f2db5bdd46dafe2f4340b4a))
* **acli:** 目录出厂一致 + 工具管理子页面 ([#1530](https://github.com/tomturing/hci-troubleshoot-platform/issues/1530)) ([9634f3d](https://github.com/tomturing/hci-troubleshoot-platform/commit/9634f3dbe199e741c90c9ce0f233063b12ec69b9))
* **acli:** 补网关 /acli-plugins/sessions 代理路由 ([#1523](https://github.com/tomturing/hci-troubleshoot-platform/issues/1523)) ([b2f566e](https://github.com/tomturing/hci-troubleshoot-platform/commit/b2f566e3a21677b8f55649aae3ea92409ae16c39))
* **admin-ui:** acli 插件目标会话改为实时刷新并按会话下发 ([#1538](https://github.com/tomturing/hci-troubleshoot-platform/issues/1538)) ([14f407c](https://github.com/tomturing/hci-troubleshoot-platform/commit/14f407cc84cc1e067ebcbba133c8f4bda1f5d6cd))
* **admin-ui:** 修复日志收集过滤栏并标记停滞与压测任务 ([#1537](https://github.com/tomturing/hci-troubleshoot-platform/issues/1537)) ([bc6c16b](https://github.com/tomturing/hci-troubleshoot-platform/commit/bc6c16b46167d3c3441eb1d46861f40e7c008176))
* **admin-ui:** 工具管理改为单入口页内标签页（对齐日志收集子页面样式） ([#1531](https://github.com/tomturing/hci-troubleshoot-platform/issues/1531)) ([b7349b4](https://github.com/tomturing/hci-troubleshoot-platform/commit/b7349b4216a02e465c482b08c6a6ee209df678fd))
* **customer-ui:** 简化自定义场景文案并修复选中态注释对比度 ([d8e7347](https://github.com/tomturing/hci-troubleshoot-platform/commit/d8e73472eb9da4a3e0c7bf2ef882ecb679c32825))
* **customer:** 终端打开即让位中央，修正 1080/1366 屏开终端反而吞面板 ([#1505](https://github.com/tomturing/hci-troubleshoot-platform/issues/1505)) ([5ffe050](https://github.com/tomturing/hci-troubleshoot-platform/commit/5ffe0506d032ed72f466dfa9d5484f313cb37589))
* **deploy:** 拉齐 dev 与 staging 能力面并根治 GitOps 漂移 ([#1495](https://github.com/tomturing/hci-troubleshoot-platform/issues/1495)) ([338591a](https://github.com/tomturing/hci-troubleshoot-platform/commit/338591ac83f21573d059d7e5426fd37ab8818a9d))
* **dsh:** 为 dev 补齐绝对 publicUrl 消除主容器启动失败 ([#1496](https://github.com/tomturing/hci-troubleshoot-platform/issues/1496)) ([32c3a6f](https://github.com/tomturing/hci-troubleshoot-platform/commit/32c3a6f18846098b08dce44c04fdf2d8687395e6))
* **dsh:** 关闭 dev 独立 Ingress 消除 IP host 导致的 SyncError ([#1497](https://github.com/tomturing/hci-troubleshoot-platform/issues/1497)) ([cec78f5](https://github.com/tomturing/hci-troubleshoot-platform/commit/cec78f5a31d4587d23e170580b3b63f230b67531))
* **log-collect:** acli 降级误装五项修复 + 归档核验旧包竞态误报修复 ([#1540](https://github.com/tomturing/hci-troubleshoot-platform/issues/1540)) ([ab26943](https://github.com/tomturing/hci-troubleshoot-platform/commit/ab2694343bd17ecdcbee3b77cdf2851e33e8ee88))
* **log-collect:** SPC 目录改用固定路径，消除目录缺失误报与回滚假告警 ([#1535](https://github.com/tomturing/hci-troubleshoot-platform/issues/1535)) ([ad4ff2c](https://github.com/tomturing/hci-troubleshoot-platform/commit/ad4ff2c2d1433511b29b847024cc768fd8c67d6b))
* **log-collect:** 代传发布窗口不再误判成功与切断分片 ([#1620](https://github.com/tomturing/hci-troubleshoot-platform/issues/1620)) ([2bf0e1c](https://github.com/tomturing/hci-troubleshoot-platform/commit/2bf0e1c13358d7e35bbe2a9740a76320897b324f))
* **log-collect:** 传输中口径排除僵尸会话，失败一律可归因 ([#1486](https://github.com/tomturing/hci-troubleshoot-platform/issues/1486)) ([4766ddc](https://github.com/tomturing/hci-troubleshoot-platform/commit/4766ddc15ea71080362e765046deb0d16f279672))
* **log-collect:** 修复 S7 残余缺陷并上报真实逐台明细 ([7e189ad](https://github.com/tomturing/hci-troubleshoot-platform/commit/7e189ad8a3733df6bb91bf2d56576fd22d6f867b))
* **log-collect:** 修复失败工单交付事实误标并补齐归档巡检 ([717bbfe](https://github.com/tomturing/hci-troubleshoot-platform/commit/717bbfeb7576bbf041bf3a3375d7031c5d3d3e09))
* **log-collect:** 修复管理端任务详情可读性与 S1/S2 假阴性 ([a553196](https://github.com/tomturing/hci-troubleshoot-platform/commit/a5531963b8c05c4dddbfe8ec2141b8ab669540af))
* **log-collect:** 写入改用 printf 直写，去除宿主机 base64 依赖 ([#1542](https://github.com/tomturing/hci-troubleshoot-platform/issues/1542)) ([ec0a8fc](https://github.com/tomturing/hci-troubleshoot-platform/commit/ec0a8fcdc46a45330c54f2444908958c7f0317ff))
* **log-collect:** 场景语义与 modules 分离，S7 改为「证据到达即成功」 ([#1549](https://github.com/tomturing/hci-troubleshoot-platform/issues/1549)) ([6e1309a](https://github.com/tomturing/hci-troubleshoot-platform/commit/6e1309a14c774e3a6d04e032973c42a434df8329))
* **log-collect:** 壳工单可认领、数据按任务授权、补交付入口立即可见 ([#1502](https://github.com/tomturing/hci-troubleshoot-platform/issues/1502)) ([198fa92](https://github.com/tomturing/hci-troubleshoot-platform/commit/198fa929138bafd5c21eb33e1059d478cae53a41))
* **log-collect:** 报错精确化，按 SPC/专项/未接单三段归因并给出检查与处理建议 ([#1488](https://github.com/tomturing/hci-troubleshoot-platform/issues/1488)) ([ff0db13](https://github.com/tomturing/hci-troubleshoot-platform/commit/ff0db1337065b1f394d22842017f6e72d898d7a8))
* **log-collect:** 换会话主机即作废旧集群目标，回滚只针对已写入节点 ([#1546](https://github.com/tomturing/hci-troubleshoot-platform/issues/1546)) ([bf8361b](https://github.com/tomturing/hci-troubleshoot-platform/commit/bf8361bda274858f189b8874bd816718e494e990))
* **log-collect:** 探测快照不再停在安装前（Q2026112300145） ([#1614](https://github.com/tomturing/hci-troubleshoot-platform/issues/1614)) ([cef39b8](https://github.com/tomturing/hci-troubleshoot-platform/commit/cef39b8a76f34bd9b2f28afac467338b458b6fa3))
* **log-collect:** 收敛结果态提示，只保留已归档路径一条 ([#1520](https://github.com/tomturing/hci-troubleshoot-platform/issues/1520)) ([3cde9bf](https://github.com/tomturing/hci-troubleshoot-platform/commit/3cde9bf69462b11e7dce9a0f335cf940e9f2d34a))
* **log-collect:** 终态 P2 无代传会话时仍回溯归档事实 ([5974693](https://github.com/tomturing/hci-troubleshoot-platform/commit/5974693f70c7bfb69d5d27e373c04accbeb38580))
* **log-collect:** 结果态横幅改为带错误码与结论，不再劝盲目重试 ([#1489](https://github.com/tomturing/hci-troubleshoot-platform/issues/1489)) ([68be227](https://github.com/tomturing/hci-troubleshoot-platform/commit/68be2271172cdaff0859c3fc29713d55a75ba4fa))
* **log-collect:** 结果态自动对账回读任务快照，S7 不再停在「等待中」 ([#1551](https://github.com/tomturing/hci-troubleshoot-platform/issues/1551)) ([d89b1f8](https://github.com/tomturing/hci-troubleshoot-platform/commit/d89b1f881c3528a2480f6b549c0346ca30492ce0))
* **log-collect:** 脚本导入支持无后缀与子目录，抽屉内可拖拽重选 ([#1573](https://github.com/tomturing/hci-troubleshoot-platform/issues/1573)) ([3dc7f0c](https://github.com/tomturing/hci-troubleshoot-platform/commit/3dc7f0cd29d4c512d0de648a2934cb93f4962806))
* **log-collect:** 补齐证据数据面 ingress 直连规则修复 S7 404 ([2cfa7e2](https://github.com/tomturing/hci-troubleshoot-platform/commit/2cfa7e2d79d60e813a8554defcbed077d03f7023))
* **log-collect:** 进程日志全终态三轮采集与全设备扇出 ([#1632](https://github.com/tomturing/hci-troubleshoot-platform/issues/1632)) ([31943ad](https://github.com/tomturing/hci-troubleshoot-platform/commit/31943adc8fd1429e96636308571c49e42e89faa5))
* **logpush:** 修复 outbox 预算超限自死锁与 persistOK 单向闩锁 ([#1589](https://github.com/tomturing/hci-troubleshoot-platform/issues/1589)) ([563be4d](https://github.com/tomturing/hci-troubleshoot-platform/commit/563be4d3a80a9fe20c6c216d3b88032efcd063a3))
* **obs:** 新增 ScrapeTargetDown 并修正可用性告警标签口径 ([0406662](https://github.com/tomturing/hci-troubleshoot-platform/commit/04066623b2d36cb373a3f4945dc9c8686ce7ef4f))
* **reconcile:** 回执证据与失败归因加固 ([#1613](https://github.com/tomturing/hci-troubleshoot-platform/issues/1613)) ([7860d11](https://github.com/tomturing/hci-troubleshoot-platform/commit/7860d115071ecbaf89c8755fd1183c7b478f0413))
* **terminal_bridge:** acli 阶段二拉期望态命中自签证书时自动放宽并留痕 ([#1587](https://github.com/tomturing/hci-troubleshoot-platform/issues/1587)) ([8e63cfa](https://github.com/tomturing/hci-troubleshoot-platform/commit/8e63cfafc37c3f178ce2319a933f2c3aed7ada93))
* **terminal-bridge:** acli 包名解析改现行命名约定并版本优先判序 ([#1545](https://github.com/tomturing/hci-troubleshoot-platform/issues/1545)) ([642b5dd](https://github.com/tomturing/hci-troubleshoot-platform/commit/642b5ddb11aadc0818a3c0bd5015f809864dae62))
* **terminal-bridge:** 端口不可绑定改用 errno 判定，修复 9999 被占时双击闪退 ([#1566](https://github.com/tomturing/hci-troubleshoot-platform/issues/1566)) ([b4850cf](https://github.com/tomturing/hci-troubleshoot-platform/commit/b4850cf71e9a783483f44ce5b3b795d803208d9f))
* **terminal-bridge:** 记录控制台关闭事件并改用 IPv4 回环探测 ([#1577](https://github.com/tomturing/hci-troubleshoot-platform/issues/1577)) ([d9d2e04](https://github.com/tomturing/hci-troubleshoot-platform/commit/d9d2e045acf9e58c316a74a838284ea68ced6e8c))
* **ticket-sync:** 清理改为半分钟级并引入磁盘水位双阈值，消除写满盘导致的全栈中断 ([#1491](https://github.com/tomturing/hci-troubleshoot-platform/issues/1491)) ([7e9ff42](https://github.com/tomturing/hci-troubleshoot-platform/commit/7e9ff4210ead3958a32f21fab8528b7484ff6771))
* **ticket-sync:** 清理流水接口字段统一为 camelCase，修复前端「工单/当时余量」列空白 ([#1493](https://github.com/tomturing/hci-troubleshoot-platform/issues/1493)) ([171f3f7](https://github.com/tomturing/hci-troubleshoot-platform/commit/171f3f7550f05fd80acea08aa002a04ec9b6c306))
* **verify:** U0 取证脚本在 PowerShell 5.1 上静默不落盘 ([#1621](https://github.com/tomturing/hci-troubleshoot-platform/issues/1621)) ([8f9c04d](https://github.com/tomturing/hci-troubleshoot-platform/commit/8f9c04d66c24bdbd47c1da8da83451c9c5b3fae6))
* **weknora:** 改用 vite --base 构建前缀产物（v0.9.0 无 vite.config.ts） ([#1562](https://github.com/tomturing/hci-troubleshoot-platform/issues/1562)) ([93ccd2a](https://github.com/tomturing/hci-troubleshoot-platform/commit/93ccd2ae48e89744c1923594db2908e3712b8535))
* **weknora:** 显式传递 VITE_BASE_PATH，修复前缀产物静默退化为根路径 ([#1561](https://github.com/tomturing/hci-troubleshoot-platform/issues/1561)) ([ac6118f](https://github.com/tomturing/hci-troubleshoot-platform/commit/ac6118f87c6163ecb1f509db2b570ec8266e6602))
* 修复企微多确认项多卡片发送 ([d997e23](https://github.com/tomturing/hci-troubleshoot-platform/commit/d997e23ce8090f1bf4f5bddf194d6163c04d7aab))
* 修复管理端链路定界弹框可读性与配对错位 ([#1524](https://github.com/tomturing/hci-troubleshoot-platform/issues/1524)) ([08563b7](https://github.com/tomturing/hci-troubleshoot-platform/commit/08563b7579b04c3099fca3da9cf9c6725158d41d))
* 根治存量库 PreSync 数据迁移死锁与 /dsh 启动期 DNS 硬依赖 ([#1492](https://github.com/tomturing/hci-troubleshoot-platform/issues/1492)) ([db392d7](https://github.com/tomturing/hci-troubleshoot-platform/commit/db392d7639282ca438ad35bfa89b8770c84fe040))
* 空收尾也落 shutdown_drained / job_tasks_drained ([#1631](https://github.com/tomturing/hci-troubleshoot-platform/issues/1631)) ([b1cd6dd](https://github.com/tomturing/hci-troubleshoot-platform/commit/b1cd6ddae4c0342a27c98a375333c732b02b7481))
* 采集停滞可辨识，节点缺探测命令单列 LC-ENV-009 ([#1628](https://github.com/tomturing/hci-troubleshoot-platform/issues/1628)) ([bdd2e56](https://github.com/tomturing/hci-troubleshoot-platform/commit/bdd2e56ee167dc2d2feed1a0aeb79b1ecb372300))


### ⚡ 性能优化

* **obslog:** outbox 按上传轮次 group commit，补传合并改批量（P1-3/P1-6） ([#1607](https://github.com/tomturing/hci-troubleshoot-platform/issues/1607)) ([2b1da37](https://github.com/tomturing/hci-troubleshoot-platform/commit/2b1da37e517b40f9ce601370466db4759a9e4dc6))


### ♻️ 代码重构

* **acli:** 安装动作声明化 + 插件链路登记纠偏 ([#1608](https://github.com/tomturing/hci-troubleshoot-platform/issues/1608)) ([72eef2d](https://github.com/tomturing/hci-troubleshoot-platform/commit/72eef2d6895d3318bf3a7ee79801d167239b0173))
* **acli:** 插件下发执行权回归浏览器，删除全部服务端连桥实现 ([#1553](https://github.com/tomturing/hci-troubleshoot-platform/issues/1553)) ([ae8da1d](https://github.com/tomturing/hci-troubleshoot-platform/commit/ae8da1da11362d58e8f300391fa7ced5d2de5d8a))
* **acli:** 插件下发链路收口为客户侧 acli_sync 两阶段 ([#1554](https://github.com/tomturing/hci-troubleshoot-platform/issues/1554)) ([d9ab71e](https://github.com/tomturing/hci-troubleshoot-platform/commit/d9ab71e176ede224e7e726a60db9c79b0bd040ea))
* **acli:** 阶段 0/1 显式化为可测纯函数（W3 第一批） ([#1609](https://github.com/tomturing/hci-troubleshoot-platform/issues/1609)) ([3171707](https://github.com/tomturing/hci-troubleshoot-platform/commit/31717072e69dcac327fbe0e3f8540dbb36d3ccec))
* **acli:** 阶段 11 版本验证显式化，W3 判定层收口 ([#1612](https://github.com/tomturing/hci-troubleshoot-platform/issues/1612)) ([629aa80](https://github.com/tomturing/hci-troubleshoot-platform/commit/629aa80674318796fd5f5e26b3dd1a0af5af0df3))
* **acli:** 阶段 8/10 显式化为可测判定（W3 第二批） ([#1610](https://github.com/tomturing/hci-troubleshoot-platform/issues/1610)) ([471cba5](https://github.com/tomturing/hci-troubleshoot-platform/commit/471cba5762da2c8e8d266b4ca07bb774ec6ea98e))
* **acli:** 阶段 9 拿包策略/退避/重试上限显式化（W3 第三批） ([#1611](https://github.com/tomturing/hci-troubleshoot-platform/issues/1611)) ([fafb11c](https://github.com/tomturing/hci-troubleshoot-platform/commit/fafb11ca73d1cb1dad0956ac6a08dc0465e8d244))
* **bridge:** delivery/logcollect/sftp/acli 的 WS handler 归位并自声明路由 ([#1604](https://github.com/tomturing/hci-troubleshoot-platform/issues/1604)) ([e623870](https://github.com/tomturing/hci-troubleshoot-platform/commit/e6238705de1bb71eb5704c2eb045b1c701131589))
* **bridge:** terminal 三条 WS handler 归位 internal/terminal，装配层只剩会话边缘 ([#1605](https://github.com/tomturing/hci-troubleshoot-platform/issues/1605)) ([5725234](https://github.com/tomturing/hci-troubleshoot-platform/commit/572523473443f4df145a01bd35eb6e391ee7bc57))
* **bridge:** WS 派发上下文下沉 internal/wsctx，拆开 Hub 与 Life ([#1602](https://github.com/tomturing/hci-troubleshoot-platform/issues/1602)) ([018d3a4](https://github.com/tomturing/hci-troubleshoot-platform/commit/018d3a4e0bf2f07409baa22aabec919ca2848a2b))
* **bridge:** WS 路由注册表下沉 internal/wsctx，域可自注册（A5 第二步） ([#1603](https://github.com/tomturing/hci-troubleshoot-platform/issues/1603)) ([a9a6f44](https://github.com/tomturing/hci-troubleshoot-platform/commit/a9a6f4403e366dc0770035511169b8ab21994d33))
* **bridge:** 会话族 7 条归位终端域，A5 路由分权收口 ([#1606](https://github.com/tomturing/hci-troubleshoot-platform/issues/1606)) ([3fe235c](https://github.com/tomturing/hci-troubleshoot-platform/commit/3fe235c52d1af613de213e2530ad1f23c2d389fc))
* **bridge:** 节点同步链路统一收口（remote/reconcile 两轴 + acli_sync 两阶段插件同步） ([#1557](https://github.com/tomturing/hci-troubleshoot-platform/issues/1557)) ([1048492](https://github.com/tomturing/hci-troubleshoot-platform/commit/1048492330bbd921ff717dd17ef3d34c425e5607))
* **obslog:** logpush 更名为 shared/obslog、Blog 改 Emit，并补齐阶段 1 可靠性缺口 ([#1590](https://github.com/tomturing/hci-troubleshoot-platform/issues/1590)) ([a38e1a7](https://github.com/tomturing/hci-troubleshoot-platform/commit/a38e1a756c1c0a66431c07c80f73ca511df6d6ab))
* **terminal_bridge:** R0 目录骨架+纯搬迁+注册式路由（六域归位，523 测试零丢失） ([#1575](https://github.com/tomturing/hci-troubleshoot-platform/issues/1575)) ([2633e20](https://github.com/tomturing/hci-troubleshoot-platform/commit/2633e2083062b84da1f014a2606a766d5ce8a93b))
* **terminal_bridge:** S1 uplink 云面原语统一（Push/pace 抽入 shared/uplink，delivery/logcollect 改调） ([#1580](https://github.com/tomturing/hci-troubleshoot-platform/issues/1580)) ([d6ac96a](https://github.com/tomturing/hci-troubleshoot-platform/commit/d6ac96a919c9af2a0aec7a5693f40a3173b73f1a))
* **terminal_bridge:** U1 telemetry 门面 + build tag 双实现，桌面编译期零 otel ([#1582](https://github.com/tomturing/hci-troubleshoot-platform/issues/1582)) ([ba72c3b](https://github.com/tomturing/hci-troubleshoot-platform/commit/ba72c3b4bd6cdc8f2d7ca725bc85d1f367dd2874))
* **terminal_bridge:** 会话租约语义收口（夹具走 Set、refs 降级状态位、直传补长任务保护）([#1592](https://github.com/tomturing/hci-troubleshoot-platform/issues/1592)) ([2099e59](https://github.com/tomturing/hci-troubleshoot-platform/commit/2099e5929c05103f24e10ebf27de9fa9f58abf0c))
* **terminal_bridge:** 阶段2 A3 收尾 — 输出呈现下沉与证据端口化（域间依赖边清零） ([#1595](https://github.com/tomturing/hci-troubleshoot-platform/issues/1595)) ([32953c2](https://github.com/tomturing/hci-troubleshoot-platform/commit/32953c2ebc78e003494d902e26076fe3361491f4))
* **terminal_bridge:** 阶段2 S2/S3 — reconcile 链路登记册与接入程度守卫 ([#1597](https://github.com/tomturing/hci-troubleshoot-platform/issues/1597)) ([5e605ee](https://github.com/tomturing/hci-troubleshoot-platform/commit/5e605ee39fb1840cf2a5fe9b1cf7213f8496ecc5))
* **terminal_bridge:** 阶段2 架构解耦 — 拆 app.Bridge / obslog 门面 / logcollect 瘦身 / delivery 端口化 / 门禁加固 ([#1594](https://github.com/tomturing/hci-troubleshoot-platform/issues/1594)) ([cb0bfa5](https://github.com/tomturing/hci-troubleshoot-platform/commit/cb0bfa5658568365356bdafa2268371c7b63efa1))
* **terminal_bridge:** 阶段3 第2/3项 — 巨文件二拆与部署口径订正 ([#1599](https://github.com/tomturing/hci-troubleshoot-platform/issues/1599)) ([0965568](https://github.com/tomturing/hci-troubleshoot-platform/commit/09655684d923693db7cfd4dfad7fca16a76c1832))
* 自定义场景收敛冗余审核态与最后修改展示 ([72a6cde](https://github.com/tomturing/hci-troubleshoot-platform/commit/72a6cde263ee77d0f74544418fc54e0e3dc9e52e))
* 默认场景合并为两级页签并收敛冗余配置 ([c3c09f3](https://github.com/tomturing/hci-troubleshoot-platform/commit/c3c09f36d5dd6773dbd58410163438334d232511))


### 📝 文档

* **acli:** 设计文档更新至 v1.3（显式版本标识 + S5 包存储/S6 令牌改为复用既有实现） ([#1552](https://github.com/tomturing/hci-troubleshoot-platform/issues/1552)) ([30cceab](https://github.com/tomturing/hci-troubleshoot-platform/commit/30cceabd309f58c5d7e32cb6d99323141b384f80))
* **plans:** 阶段3 状态对账 — 用实测修正滞后标注 ([#1601](https://github.com/tomturing/hci-troubleshoot-platform/issues/1601)) ([7dfc339](https://github.com/tomturing/hci-troubleshoot-platform/commit/7dfc33925b4a8e3ce9da0ff7a172bc83f9ed7fa3))
* **s4:** W4 反推结论为不扩骨架 + 债务表与外部验证项收口 ([#1616](https://github.com/tomturing/hci-troubleshoot-platform/issues/1616)) ([691c1ad](https://github.com/tomturing/hci-troubleshoot-platform/commit/691c1adb620fd2cd440767dfa52e139495a37273))
* **verify:** U0 归档 Defender 首份实机取证（部分闭环） ([#1622](https://github.com/tomturing/hci-troubleshoot-platform/issues/1622)) ([5ec5a37](https://github.com/tomturing/hci-troubleshoot-platform/commit/5ec5a370b7bf94f7aa517c03cd4ba350b0fc00b0))
* **verify:** U0 范围收敛为 Windows Defender 并闭环 ([#1624](https://github.com/tomturing/hci-troubleshoot-platform/issues/1624)) ([2af392d](https://github.com/tomturing/hci-troubleshoot-platform/commit/2af392ddf6d6a8eb9c560ca154ebca07ae1edf37))
* **verify:** 阶段3 第5项 — U0 杀软抽样验证方案与 Defender 取证脚本 ([#1600](https://github.com/tomturing/hci-troubleshoot-platform/issues/1600)) ([f7cdebf](https://github.com/tomturing/hci-troubleshoot-platform/commit/f7cdebf8b5f5572dd45be157a55189d402b50b7b))
* 日志采集四项遗留关闭决策 ([#1629](https://github.com/tomturing/hci-troubleshoot-platform/issues/1629)) ([17d50bb](https://github.com/tomturing/hci-troubleshoot-platform/commit/17d50bbeee4ad47f09f5c4cf83f5664d231b6315))

## [2.36.0](https://github.com/tomturing/hci-troubleshoot-platform/compare/v2.35.0...v2.36.0) (2026-11-11)


### ✨ 新功能

* **ops:** 补齐 5888 P1 上传进度端点并修复已交付行进度可见性 ([e743543](https://github.com/tomturing/hci-troubleshoot-platform/commit/e743543855fbb8e8e9c0a87d9fa46e8bd8453239))
* **日志收集:** spc 场景条目模型与按通道序列化 ([#1472](https://github.com/tomturing/hci-troubleshoot-platform/issues/1472)) ([f1f9734](https://github.com/tomturing/hci-troubleshoot-platform/commit/f1f973403d38da8ac55f1ba32828c79570e7a6eb))
* **日志收集:** spc 场景逐台写入与生命周期还原 ([#1474](https://github.com/tomturing/hci-troubleshoot-platform/issues/1474)) ([c6507b1](https://github.com/tomturing/hci-troubleshoot-platform/commit/c6507b1a2c0bd39c17a1336c6f7470d622e7ea77))
* **日志收集:** spc 扇出原语与生命周期设计 ([#1473](https://github.com/tomturing/hci-troubleshoot-platform/issues/1473)) ([aa2480e](https://github.com/tomturing/hci-troubleshoot-platform/commit/aa2480ec4a8787d9f643e08bdff916b01b68ac0e))
* **日志收集:** spc 清单快照与 -c 可用性标注 ([#1469](https://github.com/tomturing/hci-troubleshoot-platform/issues/1469)) ([87cc10a](https://github.com/tomturing/hci-troubleshoot-platform/commit/87cc10a0e22194cea10c79387bbeb9719b2829df))
* **日志收集:** 支持额外收集路径（acli -p） ([#1461](https://github.com/tomturing/hci-troubleshoot-platform/issues/1461)) ([2900675](https://github.com/tomturing/hci-troubleshoot-platform/commit/2900675e8a5e8a5803d89b809c70321cef4e4515))
* **日志收集:** 管理端日志上传页与日志服务器真实进度代理 ([#1478](https://github.com/tomturing/hci-troubleshoot-platform/issues/1478)) ([2aa9fdf](https://github.com/tomturing/hci-troubleshoot-platform/commit/2aa9fdf5234ca23573d95a70d3e1607c75c2a49d))
* **日志收集:** 管理端自定义场景支持 spc 双通道编辑器 ([#1475](https://github.com/tomturing/hci-troubleshoot-platform/issues/1475)) ([9a327fb](https://github.com/tomturing/hci-troubleshoot-platform/commit/9a327fbd546017327e4befd63c7c7ba95d914283))
* **日志收集:** 自定义场景全链路下发（acli -c） ([#1466](https://github.com/tomturing/hci-troubleshoot-platform/issues/1466)) ([4b88c41](https://github.com/tomturing/hci-troubleshoot-platform/commit/4b88c411d426aa61661f18c053b8a604279fbf41))
* **日志收集:** 自定义场景数据模型、接口与管理台（acli -c） ([#1465](https://github.com/tomturing/hci-troubleshoot-platform/issues/1465)) ([e80485e](https://github.com/tomturing/hci-troubleshoot-platform/commit/e80485ebaf7d760cce4fac6d00b501d913477840))
* **日志收集:** 自定义场景第一屏平铺插件清单并补只读 JSON 视图 ([#1476](https://github.com/tomturing/hci-troubleshoot-platform/issues/1476)) ([67c1335](https://github.com/tomturing/hci-troubleshoot-platform/commit/67c1335a77445d5c42f0298c7cba04d75b78434e))
* **日志收集:** 默认场景清单可编辑与逐槽位下发，修复 create 任务 ID ([f29ca42](https://github.com/tomturing/hci-troubleshoot-platform/commit/f29ca42748481f6ec35d32d46a1690ee1ce5adb9))


### 🐛 Bug 修复

* **log-collect:** 时间范围超 30 天在下发前拦下，并让 422 校验原因可读 ([#1480](https://github.com/tomturing/hci-troubleshoot-platform/issues/1480)) ([f47c23e](https://github.com/tomturing/hci-troubleshoot-platform/commit/f47c23e68adca1a3b4e46398652c1ad67baba512))
* **日志收集:** create 未接单不再误报采集中断 ([#1470](https://github.com/tomturing/hci-troubleshoot-platform/issues/1470)) ([3b1b3d1](https://github.com/tomturing/hci-troubleshoot-platform/commit/3b1b3d1d065bec0a29a9d6d2ce887df45dce30ed))
* **日志收集:** DNS 域名不存在不再误报为平台暂时不可用 ([#1463](https://github.com/tomturing/hci-troubleshoot-platform/issues/1463)) ([f50ee05](https://github.com/tomturing/hci-troubleshoot-platform/commit/f50ee051cfd68c3336e83e5224a1c1dd88c0a4cc))
* **日志收集:** P1 归档核验不再把瞬时观测写成交付失败 ([#1477](https://github.com/tomturing/hci-troubleshoot-platform/issues/1477)) ([6821a86](https://github.com/tomturing/hci-troubleshoot-platform/commit/6821a8695aff3f9ab676e1e58f431bbe99f8e693))
* **日志收集:** P2 交付不再被状态机 409 打断，结果态不再把"采完"当"已交付" ([#1458](https://github.com/tomturing/hci-troubleshoot-platform/issues/1458)) ([6bcca1f](https://github.com/tomturing/hci-troubleshoot-platform/commit/6bcca1fbb215f373153d791d6602cabf40282bd4))
* **日志收集:** 代传终态 CAS 反向与存量僵尸收敛 ([#1468](https://github.com/tomturing/hci-troubleshoot-platform/issues/1468)) ([9a10350](https://github.com/tomturing/hci-troubleshoot-platform/commit/9a10350b6ea67c956b17c96b09ea6f49cba89f79))
* **日志收集:** 吞掉状态机 409 后必须用服务端状态裁决，避免把已取消的包传出去 ([#1460](https://github.com/tomturing/hci-troubleshoot-platform/issues/1460)) ([6ebf70e](https://github.com/tomturing/hci-troubleshoot-platform/commit/6ebf70ea6cafa4bc502a8073810a5ecbea4cfd5f))


### 📝 文档

* **archive:** 补归档 v1.3.0 云边端协同架构设计与实施规范 ([#1467](https://github.com/tomturing/hci-troubleshoot-platform/issues/1467)) ([1040dca](https://github.com/tomturing/hci-troubleshoot-platform/commit/1040dca18058b4d0e245a2ba3955c7930616fff1))
* **日志收集:** 登记交付链路 DNS 失败与状态不一致修复需求 ([#1462](https://github.com/tomturing/hci-troubleshoot-platform/issues/1462)) ([caef482](https://github.com/tomturing/hci-troubleshoot-platform/commit/caef482f3ee6a03248a46f38e4a5e4b5ef24cf41))

## [2.35.0](https://github.com/tomturing/hci-troubleshoot-platform/compare/v2.34.0...v2.35.0) (2026-11-06)


### ✨ 新功能

* **log-collect:** P1 交付结论改为证据驱动状态机 ([#1450](https://github.com/tomturing/hci-troubleshoot-platform/issues/1450)) ([941c899](https://github.com/tomturing/hci-troubleshoot-platform/commit/941c899b9e3410bd784479d69b33ed9512a97f6b))
* **log-collect:** P1 直传改用平台签发的 per-task 票据闭环 ([#1429](https://github.com/tomturing/hci-troubleshoot-platform/issues/1429)) ([ac8abbf](https://github.com/tomturing/hci-troubleshoot-platform/commit/ac8abbf60ab9f16dbd448318d4ac7be95d3dc597))
* **log-collect:** 交付并发准入，避免多作业叠加写满客户机磁盘 ([#1435](https://github.com/tomturing/hci-troubleshoot-platform/issues/1435)) ([1df5ccc](https://github.com/tomturing/hci-troubleshoot-platform/commit/1df5ccc9a6c5df883e9deabcdee00e6184c1e2ff))


### 🐛 Bug 修复

* **case:** 修复 DSH 归档 JSON 转义被破坏导致整批入库失败 ([#1433](https://github.com/tomturing/hci-troubleshoot-platform/issues/1433)) ([d155915](https://github.com/tomturing/hci-troubleshoot-platform/commit/d155915309f4a34e08115e3479d84eca72142489))
* **customer:** SSH 终端独立于工单，未连接统一走登录弹框 ([#1440](https://github.com/tomturing/hci-troubleshoot-platform/issues/1440)) ([23de0a9](https://github.com/tomturing/hci-troubleshoot-platform/commit/23de0a9ac15b17cc7f75f993b11215a40607e64f))
* **customer:** 统一 SSH 入口的 Bridge 引导，删除独立下载弹窗 ([#1441](https://github.com/tomturing/hci-troubleshoot-platform/issues/1441)) ([5f429ef](https://github.com/tomturing/hci-troubleshoot-platform/commit/5f429ef990a5bff78c0b713bfef9e7c477058c72))
* **log-collect:** P1 上传改用全局 -H 做隔离验证 ([#1442](https://github.com/tomturing/hci-troubleshoot-platform/issues/1442)) ([c8990c4](https://github.com/tomturing/hci-troubleshoot-platform/commit/c8990c4a492a28dae20192ecb77d838ac81ae205))
* **log-collect:** 上传状态判定改为语言无关，修复英文 P1 成功被判失败 ([#1453](https://github.com/tomturing/hci-troubleshoot-platform/issues/1453)) ([9e4b11f](https://github.com/tomturing/hci-troubleshoot-platform/commit/9e4b11f7883c3c8ee0c36b4e6c9b77b6d4f42ccf))
* **log-collect:** 交付以"包真正写完"为前提，并修复重试复用旧会话基线 ([#1437](https://github.com/tomturing/hci-troubleshoot-platform/issues/1437)) ([bf68e24](https://github.com/tomturing/hci-troubleshoot-platform/commit/bf68e2446710ae06e48329750fbb877210ea2e10))
* **log-collect:** 代传并发闸门与提高内存配额，避免 OOM 后把成功归档判成失败 ([#1446](https://github.com/tomturing/hci-troubleshoot-platform/issues/1446)) ([c536bfc](https://github.com/tomturing/hci-troubleshoot-platform/commit/c536bfca4d551d19bdd75107edd45932ac2d992e))
* **log-collect:** 代传接管改为周期执行，修复发布滚动后 pending 永久卡住 ([#1439](https://github.com/tomturing/hci-troubleshoot-platform/issues/1439)) ([310c106](https://github.com/tomturing/hci-troubleshoot-platform/commit/310c1062318aeb7293f8ba67b9a0e5ac57ca40f3))
* **log-collect:** 客户机磁盘满导致交付失败时给出真实归因并回收中转副本 ([#1432](https://github.com/tomturing/hci-troubleshoot-platform/issues/1432)) ([b3a8f20](https://github.com/tomturing/hci-troubleshoot-platform/commit/b3a8f2016c006ff06592242eeda6d2c85951eed6))
* **log-collect:** 结果态清理提示只给准确节点路径，不再展示删除命令 ([#1448](https://github.com/tomturing/hci-troubleshoot-platform/issues/1448)) ([b7ed089](https://github.com/tomturing/hci-troubleshoot-platform/commit/b7ed089d22ac8b77c7b7ffd8ff02dfefb73295fe))
* **log-collect:** 进度解析改为语言无关，修复英文输出导致任务卡死 ([#1445](https://github.com/tomturing/hci-troubleshoot-platform/issues/1445)) ([c4eceed](https://github.com/tomturing/hci-troubleshoot-platform/commit/c4eceede4c7a5bbc35698821b9f3b0aee32d5377))
* **ticket-sync:** 同工单多份归档时取最新包，避免同步到过期日志 ([#1443](https://github.com/tomturing/hci-troubleshoot-platform/issues/1443)) ([1ea5c86](https://github.com/tomturing/hci-troubleshoot-platform/commit/1ea5c8650b002503f2c6f759f467c204eb04c5fc))
* 交付一致性与会话代际治理，彻底修复换包撞车与终态分叉 ([a4bb8d5](https://github.com/tomturing/hci-troubleshoot-platform/commit/a4bb8d569ed9c9d15585aa7c38fb3b9a83c775f9))
* **日志收集:** P1 登记 delivered 时清空残留失败码 ([#1457](https://github.com/tomturing/hci-troubleshoot-platform/issues/1457)) ([1974370](https://github.com/tomturing/hci-troubleshoot-platform/commit/1974370df0317318e0cf3e4688eb75477651a081))
* **日志收集:** 增加会话归属 L1/L2/L3 三层门禁，拦截「假完成」 ([#1455](https://github.com/tomturing/hci-troubleshoot-platform/issues/1455)) ([c730e9a](https://github.com/tomturing/hci-troubleshoot-platform/commit/c730e9a1e718bba3992a60cc0da33bd8d80a5206))
* **日志收集:** 弱网交付自适应收敛 + 僵尸作业 fencing ([9a40851](https://github.com/tomturing/hci-troubleshoot-platform/commit/9a40851cd2c4c77145bb958b3d53b38263292690))


### 📝 文档

* 记录 P1 直传鉴权放宽与两阶段开关事件 ([#1449](https://github.com/tomturing/hci-troubleshoot-platform/issues/1449)) ([9decee9](https://github.com/tomturing/hci-troubleshoot-platform/commit/9decee98f80d539a5c275f90f5d04c3aa74a6e61))

## [2.34.0](https://github.com/tomturing/hci-troubleshoot-platform/compare/v2.33.0...v2.34.0) (2026-11-02)


### ✨ 新功能

* **case:** 工单详情关联日志收集选项与 DSH 诊断记录 ([#1425](https://github.com/tomturing/hci-troubleshoot-platform/issues/1425)) ([6e03c3c](https://github.com/tomturing/hci-troubleshoot-platform/commit/6e03c3ce410ab85283b197fe88d5572828ce82db))
* **customer-ui:** 交付链路新增 bridge 版本不一致提示 ([#1386](https://github.com/tomturing/hci-troubleshoot-platform/issues/1386)) ([f9282a8](https://github.com/tomturing/hci-troubleshoot-platform/commit/f9282a809e952816c98e5bd3840e6c2a5e025cdc))
* **customer-ui:** 排障前置 bridge 与 SSH 门禁 ([#1420](https://github.com/tomturing/hci-troubleshoot-platform/issues/1420)) ([a10933b](https://github.com/tomturing/hci-troubleshoot-platform/commit/a10933b34d5c3c5d5e6cd808fcc62b247d7d44d6))
* **deploy:** preStop 全量覆盖 13 个 Deployment + 网关 5xx 告警补首次故障盲区 ([#1391](https://github.com/tomturing/hci-troubleshoot-platform/issues/1391)) ([98369a0](https://github.com/tomturing/hci-troubleshoot-platform/commit/98369a052188abf4f0b1a10c7754ba772dc8f198))
* **deploy:** 注入 5888 代传鉴权 token 到 hci-secrets ([#1401](https://github.com/tomturing/hci-troubleshoot-platform/issues/1401)) ([5d803b0](https://github.com/tomturing/hci-troubleshoot-platform/commit/5d803b09ba1387de8f690adea736b122fd692b82))
* **deploy:** 观测持久化 + 网关 5xx 可定论 + PDB 覆盖面硬化 ([#1398](https://github.com/tomturing/hci-troubleshoot-platform/issues/1398)) ([dc90ccf](https://github.com/tomturing/hci-troubleshoot-platform/commit/dc90ccf68da848fc200300692bdf5a1ced6dc401))
* **deploy:** 集群 DNS 上游显式声明，阻断节点 Clash fake-ip 污染 ([#1422](https://github.com/tomturing/hci-troubleshoot-platform/issues/1422)) ([54aa3c2](https://github.com/tomturing/hci-troubleshoot-platform/commit/54aa3c2adc3d3c4de639a7713366c856cc936681))
* **log-collect:** 中继进度透出轮次与上次失败原因，卡顿不再与在传同形 ([#1393](https://github.com/tomturing/hci-troubleshoot-platform/issues/1393)) ([e382918](https://github.com/tomturing/hci-troubleshoot-platform/commit/e3829184d7f893ef64ab0a811be39ae3054c7463))
* **obs:** 把 Loki 配置文件纳入 Git 管理（此前完全来自镜像自带） ([#1404](https://github.com/tomturing/hci-troubleshoot-platform/issues/1404)) ([948be19](https://github.com/tomturing/hci-troubleshoot-platform/commit/948be19b6271a345d02c32c9680bf214a6fb8c78))
* **obs:** 补齐 staging 可观测性与网关 5xx 度量 ([#1383](https://github.com/tomturing/hci-troubleshoot-platform/issues/1383)) ([af21382](https://github.com/tomturing/hci-troubleshoot-platform/commit/af2138265db14c095d671d11da99b2ff518e836a))
* **obs:** 补齐网关 5xx 的入口维度告警，堵住「0 告警=无故障」的盲区 ([#1409](https://github.com/tomturing/hci-troubleshoot-platform/issues/1409)) ([42d6d95](https://github.com/tomturing/hci-troubleshoot-platform/commit/42d6d958b922ad6583b29cf6b57a1e89a910b932))
* **ticket-sync:** 任务状态落 SQLite + 产物用量增量对账 ([#1397](https://github.com/tomturing/hci-troubleshoot-platform/issues/1397)) ([baaf1c0](https://github.com/tomturing/hci-troubleshoot-platform/commit/baaf1c0d7b672333db3543597564f7760e2e0685))
* **ticket-sync:** 墓碑记录 + 退避状态持久化，堵住「删了又拉」与「重启重拉」 ([#1411](https://github.com/tomturing/hci-troubleshoot-platform/issues/1411)) ([a875a18](https://github.com/tomturing/hci-troubleshoot-platform/commit/a875a18709b97ce9f87cc7b17b9dc7b7d2358bd9))
* **ticket-sync:** 手动任务优先通道 + 自动同步识别远端换包 ([#1414](https://github.com/tomturing/hci-troubleshoot-platform/issues/1414)) ([31db6a2](https://github.com/tomturing/hci-troubleshoot-platform/commit/31db6a208350cb3331b2f41e25f241487d86a0b0))
* **ticket-sync:** 新增放弃/恢复自动重试接口 ([#1416](https://github.com/tomturing/hci-troubleshoot-platform/issues/1416)) ([beba0c9](https://github.com/tomturing/hci-troubleshoot-platform/commit/beba0c92185bd5851df2cf536d7ac2d617521c7e))


### 🐛 Bug 修复

* **case-service:** 发布空窗归零——临时文件按写者唯一化 + RollingUpdate ([#1384](https://github.com/tomturing/hci-troubleshoot-platform/issues/1384)) ([a894b29](https://github.com/tomturing/hci-troubleshoot-platform/commit/a894b2925ee85ee5cd25e74316c2f73b6363f6e1))
* **case-service:** 补 preStop 等待，消除发布瞬间打到旧 Pod 的 502 ([#1388](https://github.com/tomturing/hci-troubleshoot-platform/issues/1388)) ([caacb18](https://github.com/tomturing/hci-troubleshoot-platform/commit/caacb18dda382fa0c02e51eba8249d76b874726f))
* **case:** DSH 归档入库前清洗 NUL，避免整条会话被 PostgreSQL 拒绝 ([#1428](https://github.com/tomturing/hci-troubleshoot-platform/issues/1428)) ([1f31801](https://github.com/tomturing/hci-troubleshoot-platform/commit/1f318011512d942465a998a35a326876c2537e85))
* **case:** 补齐证据端点数据库注入并修正 DSH 会话目录层级 ([#1427](https://github.com/tomturing/hci-troubleshoot-platform/issues/1427)) ([6d9bd0a](https://github.com/tomturing/hci-troubleshoot-platform/commit/6d9bd0adcaa7badfdf6f552a734abd986fcccdc7))
* **customer-ui:** 交付失败原因不再被前端覆盖，展示真实错误码与原因 ([#1390](https://github.com/tomturing/hci-troubleshoot-platform/issues/1390)) ([2bbd10f](https://github.com/tomturing/hci-troubleshoot-platform/commit/2bbd10f276badc19359179dd00dca70c5fb2a2b6))
* **customer:** 日志收集未连接时主按钮改为可点的「连接 SSH」 ([#1426](https://github.com/tomturing/hci-troubleshoot-platform/issues/1426)) ([409c8da](https://github.com/tomturing/hci-troubleshoot-platform/commit/409c8da9c8cbf7f358ddf642ecfdeb2fc5a61d7c))
* **helm:** 分片大小环境变量被渲染成科学计数法导致 case-service 起不来 ([#1375](https://github.com/tomturing/hci-troubleshoot-platform/issues/1375)) ([672796c](https://github.com/tomturing/hci-troubleshoot-platform/commit/672796c71f384c5e4dbd99e930fc0fa5039ff9a8))
* **log-collect:** 代传改为租约制，发布/重启后自动接管 ([#1381](https://github.com/tomturing/hci-troubleshoot-platform/issues/1381)) ([dd061ad](https://github.com/tomturing/hci-troubleshoot-platform/commit/dd061ad2074f2ea4f138b57d87dbae14c320f407))
* **log-collect:** 分片上传撞网关 60s 读超时导致 HTTP 502 卡死 ([#1373](https://github.com/tomturing/hci-troubleshoot-platform/issues/1373)) ([064f664](https://github.com/tomturing/hci-troubleshoot-platform/commit/064f6641a6d4e03883a9d41f49b4728959b17c98))
* **log-collect:** 分片几何必须取自会话 meta，否则改默认值后旧会话续传全部 500 ([#1378](https://github.com/tomturing/hci-troubleshoot-platform/issues/1378)) ([003f834](https://github.com/tomturing/hci-troubleshoot-platform/commit/003f834d2c4976c9e6ea9671614a15d188ae515a))
* **log-collect:** 建议路径只留两个取值，日志服务器不可达改为多次采样定论 ([#1374](https://github.com/tomturing/hci-troubleshoot-platform/issues/1374)) ([d6bf88d](https://github.com/tomturing/hci-troubleshoot-platform/commit/d6bf88dd761e033a9100936bc81733a675101d2e))
* **log-collect:** 消费日志服务器失败态，归档失败不再干等 30 分钟 ([#1396](https://github.com/tomturing/hci-troubleshoot-platform/issues/1396)) ([e157920](https://github.com/tomturing/hci-troubleshoot-platform/commit/e157920d88a9dfeecd4466b7d87f221eebf3b58a))
* **log-collect:** 进度条改为整条链路分段映射，修复「0 字节却显示 100%」 ([#1368](https://github.com/tomturing/hci-troubleshoot-platform/issues/1368)) ([f314b4f](https://github.com/tomturing/hci-troubleshoot-platform/commit/f314b4f634c4112b645cf957fc7b4e18131a1409))
* **obs:** 修复 Alloy 配置缺逗号导致的 CrashLoop，并补语法真解析门禁 ([#1399](https://github.com/tomturing/hci-troubleshoot-platform/issues/1399)) ([ffdc7fc](https://github.com/tomturing/hci-troubleshoot-platform/commit/ffdc7fc02432462f76f8ae38cd6584d6da867675))
* **obs:** 显式声明 imagePullPolicy，堵住无外网集群重建必挂的缺陷 ([#1406](https://github.com/tomturing/hci-troubleshoot-platform/issues/1406)) ([9512b8d](https://github.com/tomturing/hci-troubleshoot-platform/commit/9512b8d89fe85144b0b1e79a3ab43af6f49db615))
* **obs:** 网关 5xx 兜底告警补数据连续性门控，并回填发布可用性验收实测 ([#1392](https://github.com/tomturing/hci-troubleshoot-platform/issues/1392)) ([8416195](https://github.com/tomturing/hci-troubleshoot-platform/commit/8416195ae0aa4c05157d9f0d6978bc75f2a4378e))
* **terminal_bridge:** acli 安装包全链路校验与失败重试兜底 ([#1371](https://github.com/tomturing/hci-troubleshoot-platform/issues/1371)) ([3a59845](https://github.com/tomturing/hci-troubleshoot-platform/commit/3a59845ee421a6a6e18e5c96065dd67c346a79a0))
* **terminal_bridge:** 交付源包被重新生成时提前判死，避免分片上传全 500 ([#1380](https://github.com/tomturing/hci-troubleshoot-platform/issues/1380)) ([d187c09](https://github.com/tomturing/hci-troubleshoot-platform/commit/d187c09074160797aa4398f52baa96dd9c45c81e))
* **terminal-bridge:** NetworkPolicy 放行 Prometheus 抓取 /metrics ([#1385](https://github.com/tomturing/hci-troubleshoot-platform/issues/1385)) ([60c0573](https://github.com/tomturing/hci-troubleshoot-platform/commit/60c057372c3a222d56975c680d1ef9d621e3424e))
* **ticket-sync:** 产物可用性判据支持多层 vs/节点目录结构 ([#1415](https://github.com/tomturing/hci-troubleshoot-platform/issues/1415)) ([40db73b](https://github.com/tomturing/hci-troubleshoot-platform/commit/40db73b0ffd3623cba6f2cac20321879e3a9f115))
* **ticket-sync:** 固化历史产物 completedAt，修复过期清理永不生效 ([#1400](https://github.com/tomturing/hci-troubleshoot-platform/issues/1400)) ([ef83a6e](https://github.com/tomturing/hci-troubleshoot-platform/commit/ef83a6ebaaf4e173c3b3ccc3d8a11f47a073d3b2))
* **ticket-sync:** 墓碑测试改用真实时钟基准，消除每天 12:00 后的必红 ([#1424](https://github.com/tomturing/hci-troubleshoot-platform/issues/1424)) ([f5973ee](https://github.com/tomturing/hci-troubleshoot-platform/commit/f5973ee6178e1ccc585895b1dfbe0d19de3b16e3))
* **ticket-sync:** 失败重试可续传，收尾失败不再否定已落盘产物 ([#1408](https://github.com/tomturing/hci-troubleshoot-platform/issues/1408)) ([20f3cfc](https://github.com/tomturing/hci-troubleshoot-platform/commit/20f3cfc348810d49e9476f2f077abce8527ba28f))
* **ticket-sync:** 归档按魔数识别格式 + 重试终态，堵住坏包无限重试 ([#1413](https://github.com/tomturing/hci-troubleshoot-platform/issues/1413)) ([90ac792](https://github.com/tomturing/hci-troubleshoot-platform/commit/90ac7925f715bc2212c91b119d331da9e0778524))
* **ticket-sync:** 成员级损坏同样降级，顶层降级判据改为本次解出增量 ([#1419](https://github.com/tomturing/hci-troubleshoot-platform/issues/1419)) ([9aa033a](https://github.com/tomturing/hci-troubleshoot-platform/commit/9aa033a9614f71f5ced32c1fcf7acbcdd9ffef14))
* **ticket-sync:** 截断归档保留可读内容，损坏归 archive-corrupt 并即刻终态 ([#1417](https://github.com/tomturing/hci-troubleshoot-platform/issues/1417)) ([0d187ff](https://github.com/tomturing/hci-troubleshoot-platform/commit/0d187ff5650ab0e31e68225179b373cf858c2434))
* **ticket-sync:** 截断降级分支补做权限归一化 ([#1421](https://github.com/tomturing/hci-troubleshoot-platform/issues/1421)) ([924804c](https://github.com/tomturing/hci-troubleshoot-platform/commit/924804c7483451d568baa67078e4851cd4942d85))
* **ticket-sync:** 把 completedAt 固化纳入对账的跳过判据 ([#1405](https://github.com/tomturing/hci-troubleshoot-platform/issues/1405)) ([8f858be](https://github.com/tomturing/hci-troubleshoot-platform/commit/8f858be460e2f4be489431bd46a172d87ad2252a))
* **ticket-sync:** 清理改显式元数据 + 阻塞 IO 移出事件循环 + 转储识别与指标 ([#1395](https://github.com/tomturing/hci-troubleshoot-platform/issues/1395)) ([781cfd9](https://github.com/tomturing/hci-troubleshoot-platform/commit/781cfd9ad6cc3532f1a5b2c80ce8bca19f2284b2))
* **ticket-sync:** 终态优先于远端换包，人工放弃不再被自动复活 ([#1418](https://github.com/tomturing/hci-troubleshoot-platform/issues/1418)) ([a6fa8b7](https://github.com/tomturing/hci-troubleshoot-platform/commit/a6fa8b7c00f900506f20a0558f5752357a6e5a3b))
* **ticket-sync:** 自动发现改为「当天 + 失败补扫」并加单轮限流 ([#1412](https://github.com/tomturing/hci-troubleshoot-platform/issues/1412)) ([a135ece](https://github.com/tomturing/hci-troubleshoot-platform/commit/a135ece401b6328f67443e9507941f16991e8f43))
* **ticket-sync:** 解压韧性优化，修复层级/文件数/坏包/权限四类失败 ([#1379](https://github.com/tomturing/hci-troubleshoot-platform/issues/1379)) ([e416adf](https://github.com/tomturing/hci-troubleshoot-platform/commit/e416adf524e1dc1170ed565cbe4f462645bd208d))
* **ticket-sync:** 远端列目录按魔数选解压器，修复裸 tar 包探测失效 ([#1423](https://github.com/tomturing/hci-troubleshoot-platform/issues/1423)) ([886ea83](https://github.com/tomturing/hci-troubleshoot-platform/commit/886ea8367a7a5cea843978fe8b0fa158b0dff033))
* **ticket-sync:** 阈值改为护栏语义 + RAR5 双通道 + ssh 失败可归因 ([#1389](https://github.com/tomturing/hci-troubleshoot-platform/issues/1389)) ([41c797a](https://github.com/tomturing/hci-troubleshoot-platform/commit/41c797a8799a63eea9e0f7da71f54627d5e820bb))
* 日志收集探测失败自动重试与事实复查 ([#1369](https://github.com/tomturing/hci-troubleshoot-platform/issues/1369)) ([e4eb34f](https://github.com/tomturing/hci-troubleshoot-platform/commit/e4eb34ffe58017d3433040ba3770c994976ce1e6))


### 📝 文档

* **deploy:** 回填验收实测数据，并推翻一条错判据（PDB drain） ([#1402](https://github.com/tomturing/hci-troubleshoot-platform/issues/1402)) ([c5008cc](https://github.com/tomturing/hci-troubleshoot-platform/commit/c5008cc2b9c351ab7c7dd520fc20cce21d5c13d3))
* **deploy:** 订正 prod OutOfSync 的性质，并列清 prod 落地的三项前置条件 ([#1403](https://github.com/tomturing/hci-troubleshoot-platform/issues/1403)) ([5f59eeb](https://github.com/tomturing/hci-troubleshoot-platform/commit/5f59eeb9a1d30ab13b2765571bf6ab8f75c32bef))
* **events:** 补 5888 鉴权启用的实测记录与防护边界订正 ([#1407](https://github.com/tomturing/hci-troubleshoot-platform/issues/1407)) ([c34bba0](https://github.com/tomturing/hci-troubleshoot-platform/commit/c34bba0fcf34095fa7ad9a6902b6ce890c34cd9a))
* **events:** 补门控反向验证实测——真阳性注入 FirstSeen 精确 fire 1 条 ([#1394](https://github.com/tomturing/hci-troubleshoot-platform/issues/1394)) ([338914a](https://github.com/tomturing/hci-troubleshoot-platform/commit/338914abc9cb1ce0168a463f8e027d61fb1c0333))
* **events:** 订正事件文档 frontmatter 并补 staging 落地观察 ([#1410](https://github.com/tomturing/hci-troubleshoot-platform/issues/1410)) ([323bb3b](https://github.com/tomturing/hci-troubleshoot-platform/commit/323bb3bc5cfcbfb8adfa54645f691ed5a0d92a1c))
* 更新 2026-10-30 全量preStop 事件文档（第五节改为分场景验收结果）与 ([8416195](https://github.com/tomturing/hci-troubleshoot-platform/commit/8416195ae0aa4c05157d9f0d6978bc75f2a4378e))

## [2.33.0](https://github.com/tomturing/hci-troubleshoot-platform/compare/v2.32.0...v2.33.0) (2026-10-29)


### ✨ 新功能

* **customer-ui:** 文件下载提为右栏独立页签并复用统一 SSH 登录门禁 ([#1335](https://github.com/tomturing/hci-troubleshoot-platform/issues/1335)) ([cfec6ef](https://github.com/tomturing/hci-troubleshoot-platform/commit/cfec6ef28a21696862a510d38478cfd0054cde48))
* **log-collect:** P2 交付增加端到端完整性校验（节点基线 → 拉取 → 平台 → 代传） ([#1352](https://github.com/tomturing/hci-troubleshoot-platform/issues/1352)) ([29eca6c](https://github.com/tomturing/hci-troubleshoot-platform/commit/29eca6cdb113be54d376141f6e1ef94a079fbc63))
* **log-collect:** 故障场景字典入库 + 采集期间收起中央 Agent ([#1355](https://github.com/tomturing/hci-troubleshoot-platform/issues/1355)) ([cfc2cc2](https://github.com/tomturing/hci-troubleshoot-platform/commit/cfc2cc2c97d4e30f28e2f90ae606887904c93d76))
* 增加 DSH 工单目录搜索 ([f3b3946](https://github.com/tomturing/hci-troubleshoot-platform/commit/f3b39461f873669bd7f27bafdbae4c4629a3cffc))
* 增强 ticket-sync 自动巡检与 DSH 工单状态展示 ([153e829](https://github.com/tomturing/hci-troubleshoot-platform/commit/153e829a38e03a6996ff2750adaa2752245eadf3))
* 完善 DSH 双仓部署与 Compose 运行链路 ([31903e3](https://github.com/tomturing/hci-troubleshoot-platform/commit/31903e3e9cc7a9190769b75fd5811bb13d67ac17))


### 🐛 Bug 修复

* **customer-ui:** 修复弹框遮罩被内容列限宽裁成 860px（半屏阴影） ([#1337](https://github.com/tomturing/hci-troubleshoot-platform/issues/1337)) ([713ad2a](https://github.com/tomturing/hci-troubleshoot-platform/commit/713ad2a5d310191d61ff7e810cce6ccc25b1fad8))
* **db:** 场景字典种子改走 seeds 通道，修复 staging PreSync 失败 ([#1358](https://github.com/tomturing/hci-troubleshoot-platform/issues/1358)) ([178171c](https://github.com/tomturing/hci-troubleshoot-platform/commit/178171cd184de31eb79060a08fc602948d33e943))
* **db:** 种子打进 db-migrate 镜像并由 Step 5 执行，修复「seed 改动到不了集群」 ([#1359](https://github.com/tomturing/hci-troubleshoot-platform/issues/1359)) ([2af5615](https://github.com/tomturing/hci-troubleshoot-platform/commit/2af56151d23e6f26ada00a09b61b8ba015807678))
* **deploy:** 补齐 DB 迁移触发链路的漂移可见性与 hook 自愈链 ([#1362](https://github.com/tomturing/hci-troubleshoot-platform/issues/1362)) ([58d62e0](https://github.com/tomturing/hci-troubleshoot-platform/commit/58d62e02809041982ff0753ae794f0e647630d87))
* **log-collect:** 交付期间 SSH 会话掉线自动重连节点并续传 ([#1346](https://github.com/tomturing/hci-troubleshoot-platform/issues/1346)) ([4b540d3](https://github.com/tomturing/hci-troubleshoot-platform/commit/4b540d30321241964d803e7b2d11f6eef8726460))
* **log-collect:** 包存在性判定可自证，不再把「未探测」说成「已删除」 ([#1341](https://github.com/tomturing/hci-troubleshoot-platform/issues/1341)) ([8d86cb9](https://github.com/tomturing/hci-troubleshoot-platform/commit/8d86cb9380666528101f564d9cbae10827590bf5))
* **log-collect:** 压缩包存在性探测三态化，受限 shell 无 stat 不再误判包已删除 ([#1356](https://github.com/tomturing/hci-troubleshoot-platform/issues/1356)) ([28d8163](https://github.com/tomturing/hci-troubleshoot-platform/commit/28d81631e66c908fc32ca61c14d87a151fc952ed))
* **log-collect:** 合并成品幂等复用，交付重试不再被 SSH 断连否决 ([#1343](https://github.com/tomturing/hci-troubleshoot-platform/issues/1343)) ([85441ea](https://github.com/tomturing/hci-troubleshoot-platform/commit/85441ea44f72da96eb0c047dd2ba7a1b0937a2c9))
* **log-collect:** 失败任务结果卡按终态展示，收敛双状态源 ([#1348](https://github.com/tomturing/hci-troubleshoot-platform/issues/1348)) ([f7de2ab](https://github.com/tomturing/hci-troubleshoot-platform/commit/f7de2abafbc311c063c7ffcf841fff2118554461))
* **log-collect:** 彻底修复大包交付与桥日志直传失败 ([#1339](https://github.com/tomturing/hci-troubleshoot-platform/issues/1339)) ([ee182de](https://github.com/tomturing/hci-troubleshoot-platform/commit/ee182de109781a2ea04fb9b8ed066d847238b2d1))
* **log-collect:** 探测准确性加固与下发事实留痕 + 收尾长事务/幂等修复 ([#1338](https://github.com/tomturing/hci-troubleshoot-platform/issues/1338)) ([d09b486](https://github.com/tomturing/hci-troubleshoot-platform/commit/d09b486d6f3db69dfdbbf1d6529da8fd8bc0c344))
* **log-collect:** 探测卡可读性修复（场景短名/漏项/catalog JSON/建议路径） ([#1350](https://github.com/tomturing/hci-troubleshoot-platform/issues/1350)) ([aaf5c74](https://github.com/tomturing/hci-troubleshoot-platform/commit/aaf5c742b29ac5e07915f24385d90bd512a2d46f))
* **log-collect:** 落库后立即提交，消除代传触发的行锁自死锁 ([#1342](https://github.com/tomturing/hci-troubleshoot-platform/issues/1342)) ([6f5d7c7](https://github.com/tomturing/hci-troubleshoot-platform/commit/6f5d7c7830b156e8dde7a6d6279dac16508258a6))
* **terminal_bridge:** 交互 shell 空闲退出不再连坐会话，并在同一连接上自动重建 ([#1349](https://github.com/tomturing/hci-troubleshoot-platform/issues/1349)) ([df36842](https://github.com/tomturing/hci-troubleshoot-platform/commit/df36842e54b0de93e155ca36ff12345e9430e84e))
* 日志收集面板会话状态自愈与中继瞬时失败退避重试 ([#1354](https://github.com/tomturing/hci-troubleshoot-platform/issues/1354)) ([50ec5a6](https://github.com/tomturing/hci-troubleshoot-platform/commit/50ec5a62ebf12ba2387a43a2f43fcc041ecb1891))


### 📝 文档

* **deploy:** 回写触发链路的合并后实测数据与仍未闭合项 ([#1365](https://github.com/tomturing/hci-troubleshoot-platform/issues/1365)) ([7520620](https://github.com/tomturing/hci-troubleshoot-platform/commit/75206204a9d5906610577b6322964368ac853841))
* **ticket-sync:** 新增服务 README（服务介绍/部署方式/脚本用法） ([#1366](https://github.com/tomturing/hci-troubleshoot-platform/issues/1366)) ([801cb04](https://github.com/tomturing/hci-troubleshoot-platform/commit/801cb04302aac3515960a42e6f79065fa5f19deb))

## [2.32.0](https://github.com/tomturing/hci-troubleshoot-platform/compare/v2.31.0...v2.32.0) (2026-10-27)


### ✨ 新功能

* aCLI 命令快照双源同步并接入 risk_hint 风险分级 ([#1188](https://github.com/tomturing/hci-troubleshoot-platform/issues/1188)) ([99271ce](https://github.com/tomturing/hci-troubleshoot-platform/commit/99271ce447b256b154a38107605b699c73a44a57))
* **bridge:** acli 命令强制分配伪终端（PTY） ([#1189](https://github.com/tomturing/hci-troubleshoot-platform/issues/1189)) ([99b6ea4](https://github.com/tomturing/hci-troubleshoot-platform/commit/99b6ea44cf04f78e396732976eddb65d4c45ed78))
* **bridge:** 新增 acli log_collect 执行通道（探测/创建/进度/取消） ([#1191](https://github.com/tomturing/hci-troubleshoot-platform/issues/1191)) ([739cbf4](https://github.com/tomturing/hci-troubleshoot-platform/commit/739cbf4481ebc54e4782902536b7795e2d4f2bbe))
* **bridge:** 新增日志包拉取与分块上传（P3 段①+段②） ([#1198](https://github.com/tomturing/hci-troubleshoot-platform/issues/1198)) ([7157675](https://github.com/tomturing/hci-troubleshoot-platform/commit/71576758df878dea8e50f0bf5ed6543bc00819de))
* **bridge:** 日志直传通道，自动回采不再依赖浏览器 ([#1308](https://github.com/tomturing/hci-troubleshoot-platform/issues/1308)) ([f263137](https://github.com/tomturing/hci-troubleshoot-platform/commit/f2631377f0ca3b8be193b224c2d78c41afa91e0a))
* **bridge:** 补齐会话与连接生命周期事件、进程退出留痕与回采缺口 ([#1305](https://github.com/tomturing/hci-troubleshoot-platform/issues/1305)) ([01212cc](https://github.com/tomturing/hci-troubleshoot-platform/commit/01212ccf6d7d8768116408586bad999ad4ac5d60))
* **case:** 收敛日志收集交付路径并补充大文件续传字段 ([#1194](https://github.com/tomturing/hci-troubleshoot-platform/issues/1194)) ([b62389f](https://github.com/tomturing/hci-troubleshoot-platform/commit/b62389f243e9f302148598cf4f40da9440e4d0a9))
* **case:** 新增日志包代传 5888（P3 段③） ([#1200](https://github.com/tomturing/hci-troubleshoot-platform/issues/1200)) ([6b5f1ad](https://github.com/tomturing/hci-troubleshoot-platform/commit/6b5f1ad3b37e5a7f0aec46b4b8d4ca90fd2b66f2))
* **case:** 新增日志收集任务控制面（表/状态机/API） ([#1192](https://github.com/tomturing/hci-troubleshoot-platform/issues/1192)) ([2f02f6f](https://github.com/tomturing/hci-troubleshoot-platform/commit/2f02f6ffb7edde500d5a74f26d6ada38dc893d96))
* **case:** 新增日志收集分块上传接口（P3 段②） ([#1197](https://github.com/tomturing/hci-troubleshoot-platform/issues/1197)) ([ada2028](https://github.com/tomturing/hci-troubleshoot-platform/commit/ada2028aa77f405c52cdc5f390fac05f371feeaa))
* **custom-ui:** SSH 终端下方新增 SFTP 文件下载（远端主机 → bridge 所在机器） ([#1310](https://github.com/tomturing/hci-troubleshoot-platform/issues/1310)) ([332079e](https://github.com/tomturing/hci-troubleshoot-platform/commit/332079edd16135331afcd5b13a66f527412ab538))
* **customer:** 工作区三栏自适应布局（展开/侧滑/压缩/覆盖） ([#1290](https://github.com/tomturing/hci-troubleshoot-platform/issues/1290)) ([d00dc2f](https://github.com/tomturing/hci-troubleshoot-platform/commit/d00dc2f73a7bee4d5e778f5539c60a60cc391aa0))
* **customer:** 新增日志收集面板与安装确认框（PR-3c） ([#1201](https://github.com/tomturing/hci-troubleshoot-platform/issues/1201)) ([35e5545](https://github.com/tomturing/hci-troubleshoot-platform/commit/35e5545d2ef5f1cf8a122c1338534fab8b403f25))
* **customer:** 日志收集入口常驻并支持人工指定工单号 ([#1209](https://github.com/tomturing/hci-troubleshoot-platform/issues/1209)) ([72c73ef](https://github.com/tomturing/hci-troubleshoot-platform/commit/72c73ef9b63bc4849422f133941a7d68e00d685f))
* **customer:** 日志收集完成态优先展示，重开面板不再默认要求重新收集 ([#1233](https://github.com/tomturing/hci-troubleshoot-platform/issues/1233)) ([12deaa4](https://github.com/tomturing/hci-troubleshoot-platform/commit/12deaa4aa36e5f45fceac5581e9f81a7a7881cbe))
* **customer:** 日志收集抽屉对齐历史工单/SSH终端，并补进度查询与自动刷新 ([#1231](https://github.com/tomturing/hci-troubleshoot-platform/issues/1231)) ([c0b1749](https://github.com/tomturing/hci-troubleshoot-platform/commit/c0b1749577ba5e505378900af7b706ca19f2000f))
* **dsh:** 从二开源构建镜像以装配 ticket-sync ([#1202](https://github.com/tomturing/hci-troubleshoot-platform/issues/1202)) ([d26653d](https://github.com/tomturing/hci-troubleshoot-platform/commit/d26653d44cd3cc8dd9d094fe26b6c0d5911a5b84))
* **dsh:** 只读挂载工单日志产物并纳入 CI 校验（S4） ([#1218](https://github.com/tomturing/hci-troubleshoot-platform/issues/1218)) ([90ee98b](https://github.com/tomturing/hci-troubleshoot-platform/commit/90ee98b5a7944876e56d7b9543c9481101750ace))
* **frontend:** 日志收集弹框「确定」一步完成登录并直开面板 ([#1265](https://github.com/tomturing/hci-troubleshoot-platform/issues/1265)) ([c38c964](https://github.com/tomturing/hci-troubleshoot-platform/commit/c38c964a657b378cdd3152c3f199e43632775c84))
* **log-collect:** 工单号统一为平台 case_id，禁止两套号 ([#1210](https://github.com/tomturing/hci-troubleshoot-platform/issues/1210)) ([b8194c0](https://github.com/tomturing/hci-troubleshoot-platform/commit/b8194c0a9874fc1539952458aab58a283780d1ba))
* **log-collect:** 建立两端状态对齐机制（节点为唯一真相源） ([#1277](https://github.com/tomturing/hci-troubleshoot-platform/issues/1277)) ([cb74c1c](https://github.com/tomturing/hci-troubleshoot-platform/commit/cb74c1c82eb24070de89b380df61b204a8c3ad97))
* **log-collect:** 支持用户指定工单号并在日志收集中复用/建档 ([#1214](https://github.com/tomturing/hci-troubleshoot-platform/issues/1214)) ([e56612b](https://github.com/tomturing/hci-troubleshoot-platform/commit/e56612bb1d98b79cce1f185e7dcae5ff75c17a01))
* **log-collect:** 日志包交付作业化，断点续传且不依赖浏览器 ([#1311](https://github.com/tomturing/hci-troubleshoot-platform/issues/1311)) ([6cad025](https://github.com/tomturing/hci-troubleshoot-platform/commit/6cad025ed3b5506507074aa8978d915e398efce7))
* **log-collect:** 补齐网关控制面代理并新增建单后日志收集引导 ([#1205](https://github.com/tomturing/hci-troubleshoot-platform/issues/1205)) ([c3cb163](https://github.com/tomturing/hci-troubleshoot-platform/commit/c3cb16383c3e253b40604a5d7a4527647ceebef6))
* **sop:** 建立变量声明契约与三道闸，根治「填了还要填」（Q2026102600003） ([#1270](https://github.com/tomturing/hci-troubleshoot-platform/issues/1270)) ([58e142c](https://github.com/tomturing/hci-troubleshoot-platform/commit/58e142c74fe9aa627f0e0ff99b63635a873ba859))
* **terminal_bridge:** WS 断开改为释放持有权+空闲租约，修复会话连坐清理 ([#1314](https://github.com/tomturing/hci-troubleshoot-platform/issues/1314)) ([370e27f](https://github.com/tomturing/hci-troubleshoot-platform/commit/370e27fc79955059b25c564f43238a25dea68814))
* **terminal-bridge,customer-ui:** 日志收集场景目录与节点清单改由集群提供 ([#1225](https://github.com/tomturing/hci-troubleshoot-platform/issues/1225)) ([6fba8ce](https://github.com/tomturing/hci-troubleshoot-platform/commit/6fba8ce0cff791772e29a8be1c23169b1e500f6d))
* **ticket-sync:** admin-ui 增加同步入口与进度轮询（S2b） ([#1215](https://github.com/tomturing/hci-troubleshoot-platform/issues/1215)) ([fc77545](https://github.com/tomturing/hci-troubleshoot-platform/commit/fc7754528d1d5b61b81e8bb26e3250f4b92392b4))
* **ticket-sync:** FastAPI 同步服务 S2a（受理 / 进度 / 取消） ([#1213](https://github.com/tomturing/hci-troubleshoot-platform/issues/1213)) ([d0de6d1](https://github.com/tomturing/hci-troubleshoot-platform/commit/d0de6d1ff0b6c2c6a476cbb8be49d64e5c5a661c))
* **ticket-sync:** 工单日志同步内核 S1（拉取 + 分层解压 + 原子发布） ([#1211](https://github.com/tomturing/hci-troubleshoot-platform/issues/1211)) ([067555f](https://github.com/tomturing/hci-troubleshoot-platform/commit/067555fa1de38a50ba1f4c42b54ee0f15c12dceb))
* **ticket-sync:** 无 root 的用户级 systemd 安装（S3） ([#1219](https://github.com/tomturing/hci-troubleshoot-platform/issues/1219)) ([b05e72f](https://github.com/tomturing/hci-troubleshoot-platform/commit/b05e72f41bdff9e04c14ef14f917be03b3128474))
* 为 DSH 接入 LLM 提供商（阿里 MaaS qwen3.8-flash） ([#1187](https://github.com/tomturing/hci-troubleshoot-platform/issues/1187)) ([7ff8b8b](https://github.com/tomturing/hci-troubleshoot-platform/commit/7ff8b8b8fce8985188aae03442757ef1f2f42d74))
* 日志收集交付路径可设置 + 已采集完成可直接上传（P2 direct 补交付） ([#1323](https://github.com/tomturing/hci-troubleshoot-platform/issues/1323)) ([a2a8f17](https://github.com/tomturing/hci-troubleshoot-platform/commit/a2a8f17688beb632c5855daf689d083857709adf))
* 部署 DSH 诊断工作台并在 admin-ui 内嵌「DSH诊断」页面 ([#1185](https://github.com/tomturing/hci-troubleshoot-platform/issues/1185)) ([0c21122](https://github.com/tomturing/hci-troubleshoot-platform/commit/0c21122d4bd17e04591d010f535ad34deacc193e))


### 🐛 Bug 修复

* **acli:** 版本按日期比较、事件名去变量、安装输出修编码并保留结论 ([#1241](https://github.com/tomturing/hci-troubleshoot-platform/issues/1241)) ([f5cf846](https://github.com/tomturing/hci-troubleshoot-platform/commit/f5cf846b2589b2c6b8d5d540b63e02724aa6ed06))
* **acli:** 补齐 acli_sync 的 node_ip 与会话兜底，修复从未安装成功 ([#1239](https://github.com/tomturing/hci-troubleshoot-platform/issues/1239)) ([e39d11d](https://github.com/tomturing/hci-troubleshoot-platform/commit/e39d11d2f27fbb522917734bd9fd5c06981c1159))
* **bridge-logs:** 越权工单逐条过滤，修复日志回采整批 403 静默失效 ([#1236](https://github.com/tomturing/hci-troubleshoot-platform/issues/1236)) ([4752c19](https://github.com/tomturing/hci-troubleshoot-platform/commit/4752c19d84c595588120e7b27947396a865f0580))
* **bridge,ui:** 补齐 SSH 保活并消除日志收集的假连接与失败定位错位 ([#1271](https://github.com/tomturing/hci-troubleshoot-platform/issues/1271)) ([8fdccf6](https://github.com/tomturing/hci-troubleshoot-platform/commit/8fdccf645e34299418ddffb6a43d8b609a3f9513))
* **case-resolve:** 日志收集工单解析返回 owned，跨身份复用提前告警 ([#1237](https://github.com/tomturing/hci-troubleshoot-platform/issues/1237)) ([e63aca6](https://github.com/tomturing/hci-troubleshoot-platform/commit/e63aca62e99f60011fcab81f8e2a5c5c71dc7ae6))
* **ci:** 修复 docs 增量门禁三重空转（中文路径/静默降级/存量大面积阻断） ([#1261](https://github.com/tomturing/hci-troubleshoot-platform/issues/1261)) ([1a654d4](https://github.com/tomturing/hci-troubleshoot-platform/commit/1a654d448a21f449cfb6128a2b900ac3e03e460a))
* **ci:** 修复模块文档同步门禁的映射遮蔽，schema 指向错误文档 ([#1256](https://github.com/tomturing/hci-troubleshoot-platform/issues/1256)) ([bffe62d](https://github.com/tomturing/hci-troubleshoot-platform/commit/bffe62d3da57687ceae66d7ce80856dfb9d710f8))
* **ci:** 发布基线解析容忍单个 run 的 Jobs API 502 ([#1259](https://github.com/tomturing/hci-troubleshoot-platform/issues/1259)) [env:staging:aihci][agent:codebuddy] ([d4db862](https://github.com/tomturing/hci-troubleshoot-platform/commit/d4db862e2dd82fa73735c2c3db36a5c43384cd0d))
* **custom-ui:** 提示条移出滚动层、品牌图标改机器人、包大小探测降级 ([#1299](https://github.com/tomturing/hci-troubleshoot-platform/issues/1299)) ([ef45f06](https://github.com/tomturing/hci-troubleshoot-platform/commit/ef45f06ffec952c085f535800b1bfe52e1992c03))
* **customer-ui:** delivery_submit 直连协议载荷，修复 P2 交付从未送达 ([#1327](https://github.com/tomturing/hci-troubleshoot-platform/issues/1327)) ([67e9368](https://github.com/tomturing/hci-troubleshoot-platform/commit/67e9368f8c8e67cf7b308249bf898136b169e451))
* **customer-ui:** 修复日志采集「继续交付」接管后空转 60 分钟的死锁 ([#1317](https://github.com/tomturing/hci-troubleshoot-platform/issues/1317)) ([4f35bd3](https://github.com/tomturing/hci-troubleshoot-platform/commit/4f35bd37c1837b1865a3a6c465096521c3a9915b))
* **customer-ui:** 结果态展示最近一次发起的任务，而不是任意一条已完成 ([#1328](https://github.com/tomturing/hci-troubleshoot-platform/issues/1328)) ([49154b2](https://github.com/tomturing/hci-troubleshoot-platform/commit/49154b2f6cf5edbb1203e8829cd792022d8dcad0))
* **customer:** Bridge 下载入口收敛为单一按钮，修复下载响应重复 Content-Type ([#1254](https://github.com/tomturing/hci-troubleshoot-platform/issues/1254)) [env:staging:aihci][agent:codebuddy] ([e3c4836](https://github.com/tomturing/hci-troubleshoot-platform/commit/e3c48362154a3f97605f44c6e81934379ea2c659))
* **customer:** Bridge 下载按钮占满整块，消除右侧无归属空白 ([#1258](https://github.com/tomturing/hci-troubleshoot-platform/issues/1258)) [env:staging:aihci][agent:codebuddy] ([7612400](https://github.com/tomturing/hci-troubleshoot-platform/commit/761240030150085aa8b80668cdb874ecda7786ec))
* **customer:** 中央区铺满消除空白带，抽屉退出动画左右统一 ([#1292](https://github.com/tomturing/hci-troubleshoot-platform/issues/1292)) ([0893c6b](https://github.com/tomturing/hci-troubleshoot-platform/commit/0893c6b35d58f1032b6fbcfdb4438dbac3c13192))
* **customer:** 交互细节四项修正（报错常驻/底条分层/品牌图标/上条命令） ([#1295](https://github.com/tomturing/hci-troubleshoot-platform/issues/1295)) ([bc4765d](https://github.com/tomturing/hci-troubleshoot-platform/commit/bc4765dc75039d7e2f40df65a080265087207c41))
* **customer:** 发起节点改为只读事实，取自已登录的 SSH 会话 ([#1232](https://github.com/tomturing/hci-troubleshoot-platform/issues/1232)) ([470b689](https://github.com/tomturing/hci-troubleshoot-platform/commit/470b689aaec740870d32be08248f8f4ed1164c9b))
* **customer:** 完成态展示对齐（在线跑完即切结果页 + P1 上传阶段可见） ([#1289](https://github.com/tomturing/hci-troubleshoot-platform/issues/1289)) ([ecf5417](https://github.com/tomturing/hci-troubleshoot-platform/commit/ecf54177c065099ffc5939ae38c97f25885503b3))
* **customer:** 客服端图标统一改用 SVG 组件，修复 Windows 空白/黑块图标 ([#1247](https://github.com/tomturing/hci-troubleshoot-platform/issues/1247)) ([819a315](https://github.com/tomturing/hci-troubleshoot-platform/commit/819a315531a974ecab3955ca613f8bb4d5b0d3dc))
* **customer:** 接管任务时回填下发参数，修复「只看得到进度、看不到收了什么」 ([#1288](https://github.com/tomturing/hci-troubleshoot-platform/issues/1288)) ([d317abf](https://github.com/tomturing/hci-troubleshoot-platform/commit/d317abf1d4ee524515dd80c1c4b3e6d3e34f8894))
* **customer:** 提示条被 flex 压缩裁半行，补子项禁收缩守卫 ([#1303](https://github.com/tomturing/hci-troubleshoot-platform/issues/1303)) ([1078258](https://github.com/tomturing/hci-troubleshoot-platform/commit/1078258f1a093dc6cffe498347c01079c26f310f))
* **customer:** 收敛日志收集面板归档终态 ([#1204](https://github.com/tomturing/hci-troubleshoot-platform/issues/1204)) ([000bf97](https://github.com/tomturing/hci-troubleshoot-platform/commit/000bf976376605f91fbb167f0c43c3df8ed74309))
* **customer:** 日志收集图标改用 SVG，修复 Windows/Edge 显示黑块 ([#1243](https://github.com/tomturing/hci-troubleshoot-platform/issues/1243)) ([c20cfa9](https://github.com/tomturing/hci-troubleshoot-platform/commit/c20cfa9251dd407c82900f71d19f11df3eac39c5))
* **customer:** 日志收集结果态对老记录兜底交付路径，不暴露内部枚举 ([#1235](https://github.com/tomturing/hci-troubleshoot-platform/issues/1235)) ([7211fa5](https://github.com/tomturing/hci-troubleshoot-platform/commit/7211fa52712655137254b6d9cd3f1d5b9d933cbd))
* **customer:** 环境数据状态徽标改为自绘，修复图标与文字被压成两行 ([#1252](https://github.com/tomturing/hci-troubleshoot-platform/issues/1252)) ([46fa5c4](https://github.com/tomturing/hci-troubleshoot-platform/commit/46fa5c44ca36d47a8a335823e62839d272090a73))
* **customer:** 环境数据状态按真实数据判定，修复"已采集却无数据"与空色块 ([#1250](https://github.com/tomturing/hci-troubleshoot-platform/issues/1250)) ([434328c](https://github.com/tomturing/hci-troubleshoot-platform/commit/434328cd87e8f542fd77d29a2b5304205b7c7d02))
* **customer:** 顶栏四个入口按钮统一底色，消除四种背景并存 ([#1249](https://github.com/tomturing/hci-troubleshoot-platform/issues/1249)) ([8ac8642](https://github.com/tomturing/hci-troubleshoot-platform/commit/8ac8642cbddb9409f999e174bf75964605e5e229))
* **dsh:** 修复工单同步链路可用性并补齐秒级验证回路 ([#1206](https://github.com/tomturing/hci-troubleshoot-platform/issues/1206)) ([d6bfc2d](https://github.com/tomturing/hci-troubleshoot-platform/commit/d6bfc2d970d2ec3b2fb211e7b6994f0e17b3506d))
* **dsh:** 修正新会话默认模型路由，避免首轮对话即失败 ([#1224](https://github.com/tomturing/hci-troubleshoot-platform/issues/1224)) ([c2caa3f](https://github.com/tomturing/hci-troubleshoot-platform/commit/c2caa3f967f16471f0c27b798c4b1e7a45e7aa2b))
* **dsh:** 修正镜像构建的上游 tag 与 ARG 作用域 ([#1207](https://github.com/tomturing/hci-troubleshoot-platform/issues/1207)) ([69e14ce](https://github.com/tomturing/hci-troubleshoot-platform/commit/69e14cef0ba99889800408a9047006d613d68efa))
* **dsh:** 反代保留 Host 端口，修复 RPC/WebSocket 全量 403 ([#1220](https://github.com/tomturing/hci-troubleshoot-platform/issues/1220)) ([3060f41](https://github.com/tomturing/hci-troubleshoot-platform/commit/3060f411a9dab43418a230721135530090448599))
* **dsh:** 配置变更触发滚动重启，消除"合并了没生效" ([#1223](https://github.com/tomturing/hci-troubleshoot-platform/issues/1223)) ([aef99bd](https://github.com/tomturing/hci-troubleshoot-platform/commit/aef99bd7317cd95035658ff7ef1b2c005bf9b595))
* **frontend:** 终端显示不再压住最后一行，acli 安装后自动生效 ([#1267](https://github.com/tomturing/hci-troubleshoot-platform/issues/1267)) ([44253bb](https://github.com/tomturing/hci-troubleshoot-platform/commit/44253bbd24de46258d852b4cdaefd6568d1a13fc))
* **gateway:** 删除 7 条从未落地的 /api/v1/kb 代理并订正架构设计契约 ([#1263](https://github.com/tomturing/hci-troubleshoot-platform/issues/1263)) ([098c9c8](https://github.com/tomturing/hci-troubleshoot-platform/commit/098c9c8704e064f6c8451c11c676461f8d7e0291))
* **log-collect:** acli 版本探测改用绝对路径并显示完整 build ([#1268](https://github.com/tomturing/hci-troubleshoot-platform/issues/1268)) ([4841ba4](https://github.com/tomturing/hci-troubleshoot-platform/commit/4841ba42e7be3c91fe442fbc04b8053e9a58860e))
* **log-collect:** acli 调用统一绝对路径解析，修复采集报 command not found ([#1304](https://github.com/tomturing/hci-troubleshoot-platform/issues/1304)) ([9426b6f](https://github.com/tomturing/hci-troubleshoot-platform/commit/9426b6f946aecd6a77c77fdf2b63bce864c9e97b))
* **log-collect:** P1 压缩包大小改为「上传窗口内量到并记住」 ([#1296](https://github.com/tomturing/hci-troubleshoot-platform/issues/1296)) ([383637a](https://github.com/tomturing/hci-troubleshoot-platform/commit/383637a79d1ab764246ae2a261429cbc0036f164))
* **log-collect:** 上传存储卷与错误可定因，消除裸 500 ([#1307](https://github.com/tomturing/hci-troubleshoot-platform/issues/1307)) ([b1d11b4](https://github.com/tomturing/hci-troubleshoot-platform/commit/b1d11b4891f41536cd8fdcbe33a665a4a6825a02))
* **log-collect:** 交付重试可续签令牌，阶段区分中间态与终态 ([#1329](https://github.com/tomturing/hci-troubleshoot-platform/issues/1329)) ([cab7598](https://github.com/tomturing/hci-troubleshoot-platform/commit/cab75983119758a6ed5a3c5d398809cd332b125b))
* **log-collect:** 判据改为「下发锚定 + 节点态直映射」，修复真完成被判不可信 ([#1286](https://github.com/tomturing/hci-troubleshoot-platform/issues/1286)) ([ff272c3](https://github.com/tomturing/hci-troubleshoot-platform/commit/ff272c3e6dd6ec901c56bde26247c0e2d07083a8))
* **log-collect:** 取消必须同时终止 HCI 侧采集任务 ([#1274](https://github.com/tomturing/hci-troubleshoot-platform/issues/1274)) ([1339ec2](https://github.com/tomturing/hci-troubleshoot-platform/commit/1339ec26db10fcfc0200c22e1edbc01500ce1e01))
* **log-collect:** 响应模型将 INET 列序列化为字符串 ([#1216](https://github.com/tomturing/hci-troubleshoot-platform/issues/1216)) ([539bfa3](https://github.com/tomturing/hci-troubleshoot-platform/commit/539bfa31b0e4a0aa536e321fd431ebc503792ae8))
* **log-collect:** 失败可定因与接管可达性修复 ([#1301](https://github.com/tomturing/hci-troubleshoot-platform/issues/1301)) ([7607a35](https://github.com/tomturing/hci-troubleshoot-platform/commit/7607a354dae11d2c8fe5649b1c429d2d3ba9b467))
* **log-collect:** 完成态判定改用任务目标节点数，阶段条上移到集群信息表下方 ([#1281](https://github.com/tomturing/hci-troubleshoot-platform/issues/1281)) ([53abd05](https://github.com/tomturing/hci-troubleshoot-platform/commit/53abd05ad57963133fc5594a90fd60796e785d7c))
* **log-collect:** 对齐 SSH 会话键，消除"终端能跑 acli 但采集无会话" ([#1229](https://github.com/tomturing/hci-troubleshoot-platform/issues/1229)) ([78a5d90](https://github.com/tomturing/hci-troubleshoot-platform/commit/78a5d909cc3da1fa34f7d86dca3b176636e98340))
* **log-collect:** 收尾请求体不再发空 sha256，修平台 422 导致分片白传 ([#1331](https://github.com/tomturing/hci-troubleshoot-platform/issues/1331)) ([f798da8](https://github.com/tomturing/hci-troubleshoot-platform/commit/f798da8184be78e991193cdf42f44fa08815ee0a))
* **log-collect:** 用报告指纹判定完成归属，修复新任务被上一次报告秒判完成 ([#1284](https://github.com/tomturing/hci-troubleshoot-platform/issues/1284)) ([fefb584](https://github.com/tomturing/hci-troubleshoot-platform/commit/fefb584bc8de70ef675908458b40d61cd5f9bfad))
* **log-collect:** 节点清单为空时给出可执行提示，并在安装 acli 后重探 ([#1244](https://github.com/tomturing/hci-troubleshoot-platform/issues/1244)) ([023546d](https://github.com/tomturing/hci-troubleshoot-platform/commit/023546dac888c03fe7c9f8150b0fc68ab488d716))
* **log-collect:** 错误码目录兼容镜像布局并在缺失时降级 ([#1217](https://github.com/tomturing/hci-troubleshoot-platform/issues/1217)) ([aa09bec](https://github.com/tomturing/hci-troubleshoot-platform/commit/aa09bec00256b6a8fd357f794a3b15849dadf364))
* **log-collect:** 面板打开即探测生效、会话按节点复用、场景与主机改勾选 ([#1227](https://github.com/tomturing/hci-troubleshoot-platform/issues/1227)) ([d2241e0](https://github.com/tomturing/hci-troubleshoot-platform/commit/d2241e0c297dd5d58021a7faf728c4e5e08c1334))
* **security:** 移除仓库内明文凭据并新增安全基线 ([#1196](https://github.com/tomturing/hci-troubleshoot-platform/issues/1196)) ([67ec6d8](https://github.com/tomturing/hci-troubleshoot-platform/commit/67ec6d86186c9dd5d104fee83ee5d370712fab66))
* **sop:** 收敛 acquisition_args_template 契约 + 加固运行时类型守卫 ([#1291](https://github.com/tomturing/hci-troubleshoot-platform/issues/1291)) ([3bed5ea](https://github.com/tomturing/hci-troubleshoot-platform/commit/3bed5eacdb3ad6f5a6516ac1c605ac4245db147b))
* **terminal_bridge:** 重试窗口覆盖发版空窗，桥日志直传自动放宽自签证书 ([#1333](https://github.com/tomturing/hci-troubleshoot-platform/issues/1333)) ([f99beb6](https://github.com/tomturing/hci-troubleshoot-platform/commit/f99beb64c99502a1a970294bd1091178d91f8dde))
* **terminal:** 修复 SSH 输入被静默丢弃与空工单日志丢失 ([#1245](https://github.com/tomturing/hci-troubleshoot-platform/issues/1245)) ([131e42b](https://github.com/tomturing/hci-troubleshoot-platform/commit/131e42b21713196a352dfe4e0994f5c9ab9a2021))
* **ticket-sync:** 内层归档与同名文件冲突导致解压中断 ([#1212](https://github.com/tomturing/hci-troubleshoot-platform/issues/1212)) ([db45d7e](https://github.com/tomturing/hci-troubleshoot-platform/commit/db45d7e45265cd935935951f7c6d3e615392ba0e))
* 交付判据重构 —— 解开「不能新建也不能补交付」死锁（Q2026102701193） ([#1325](https://github.com/tomturing/hci-troubleshoot-platform/issues/1325)) ([7f4df6f](https://github.com/tomturing/hci-troubleshoot-platform/commit/7f4df6fa705346b82b07789de9c88f00d7b9a4cc))
* 修复 delivery_submit 字段名 camelCase/snake_case 契约错配（[#1318](https://github.com/tomturing/hci-troubleshoot-platform/issues/1318) 起参数从未送达 bridge） ([#1322](https://github.com/tomturing/hci-troubleshoot-platform/issues/1322)) ([bf8a7e6](https://github.com/tomturing/hci-troubleshoot-platform/commit/bf8a7e6e1a133e55db39252e7af344486f9372f1))
* 修复 DSH 镜像发布链路（ImagePullBackOff） ([#1186](https://github.com/tomturing/hci-troubleshoot-platform/issues/1186)) ([fc5357c](https://github.com/tomturing/hci-troubleshoot-platform/commit/fc5357c0f81996af570c93f609d3a2d1032c9a64))
* 修复自签平台日志包上传 x509 失败（断链根因为 tls_insecure 漏传） ([#1319](https://github.com/tomturing/hci-troubleshoot-platform/issues/1319)) ([3f21e77](https://github.com/tomturing/hci-troubleshoot-platform/commit/3f21e77945bd2d5bdadb771fa6a730155ef09d9b))
* 解除日志采集"平台失败+节点完成"的交付死锁 ([#1313](https://github.com/tomturing/hci-troubleshoot-platform/issues/1313)) ([bc19afb](https://github.com/tomturing/hci-troubleshoot-platform/commit/bc19afb1593d9f9945b18d51b77ca30dde07dbf3))


### ♻️ 代码重构

* **customer:** 工作区面板化，用 flex 三栏替换 el-drawer ([#1293](https://github.com/tomturing/hci-troubleshoot-platform/issues/1293)) ([179f82d](https://github.com/tomturing/hci-troubleshoot-platform/commit/179f82db59b25a3f0dee9295b773ac5d9e6d7608))
* **customer:** 抽取 SshConnectSection 作为唯一 SSH 登录模板 ([#1221](https://github.com/tomturing/hci-troubleshoot-platform/issues/1221)) ([41cca3c](https://github.com/tomturing/hci-troubleshoot-platform/commit/41cca3ca364fc42bee7e259d0b9f96daa556013e))
* **eval:** 废弃从未落地的评分体系（跨 3 服务 + 前端 customer，-2747 行） ([#1260](https://github.com/tomturing/hci-troubleshoot-platform/issues/1260)) ([3e66b87](https://github.com/tomturing/hci-troubleshoot-platform/commit/3e66b87cb9909a5bed806e0f0ff7bb67e5e80930))
* **kb:** 删除遗留 SOP-ORM 层（两个模型文件 + /sop/import 端点 + 网关代理） ([#1257](https://github.com/tomturing/hci-troubleshoot-platform/issues/1257)) ([8f369da](https://github.com/tomturing/hci-troubleshoot-platform/commit/8f369daf19f7fbac0a31e9f4ce2c1c3f2d914d9e))
* **log-collect:** 交付路径编号归一，P3 经平台中转更名 P2 ([#1273](https://github.com/tomturing/hci-troubleshoot-platform/issues/1273)) ([3baa97b](https://github.com/tomturing/hci-troubleshoot-platform/commit/3baa97b9cb699f1f2a7f868815d1b80e1272c26f))
* 三域瘦身 —— 删死目录与死服务、修三处事实源断链 ([#1248](https://github.com/tomturing/hci-troubleshoot-platform/issues/1248)) ([6a429aa](https://github.com/tomturing/hci-troubleshoot-platform/commit/6a429aa6cd3bf3b053019a635f8f08d2851d2ed8))


### 📝 文档

* §7.1 变更历史从「无 CI 强制」升为增量阻断门禁（Wave 5） ([#1294](https://github.com/tomturing/hci-troubleshoot-platform/issues/1294)) ([f93cd85](https://github.com/tomturing/hci-troubleshoot-platform/commit/f93cd8555fc8bfb0cf234f04a5b090b09b4fd7c2))
* **bridge-logs:** 修正回采事件的落库时间线，区分"本人单正常/越权单整批被拒" ([#1238](https://github.com/tomturing/hci-troubleshoot-platform/issues/1238)) ([7649554](https://github.com/tomturing/hci-troubleshoot-platform/commit/76495548eae9d73a28db3cd7cc6bdf3d0de6975e))
* **db:** 补全表总览至 77 张并新增 Schema 审查与修复方案 ([#1253](https://github.com/tomturing/hci-troubleshoot-platform/issues/1253)) ([1b81394](https://github.com/tomturing/hci-troubleshoot-platform/commit/1b81394be3b07662aac3a58a501fd1a6ac4a4f0f))
* **log-collect:** 回填 5888 续传语义实测结论 ([#1195](https://github.com/tomturing/hci-troubleshoot-platform/issues/1195)) ([a9c1b35](https://github.com/tomturing/hci-troubleshoot-platform/commit/a9c1b351e3584dbe041d21e45046782ed486c56c))
* Wave 6 —— C4/C7 判据按语境重建，两端归零并修完 5 处真腐化 ([#1297](https://github.com/tomturing/hci-troubleshoot-platform/issues/1297)) ([956f4e4](https://github.com/tomturing/hci-troubleshoot-platform/commit/956f4e41160cbe25bb0c317de4b6953c1e98fe45))
* 数据库清理收尾——补 review_required 机制并阻断 atlas-migrations 返祖 ([#1251](https://github.com/tomturing/hci-troubleshoot-platform/issues/1251)) ([5b50867](https://github.com/tomturing/hci-troubleshoot-platform/commit/5b508675d55fb3c47f595dee9b7871b55df35722))
* 文档瘦身 P0——AGENTS.md 注入成本 −85.6%、清理 RAG 粘贴事故、第一屏回到 30 秒 ([#1183](https://github.com/tomturing/hci-troubleshoot-platform/issues/1183)) ([035e7ad](https://github.com/tomturing/hci-troubleshoot-platform/commit/035e7ad9455a1702cc85e57dbece7acfc9cc473e))
* 文档瘦身 Wave 2 —— frontmatter 规范化补齐 + 两条文档门禁缺陷修复 ([#1276](https://github.com/tomturing/hci-troubleshoot-platform/issues/1276)) ([ee8fdc8](https://github.com/tomturing/hci-troubleshoot-platform/commit/ee8fdc87d12b48348301e366cc135da7c60b9820))
* 文档瘦身 Wave 3 —— 现行文档准确性治理 + 现行层失效引用升阻断级门禁 ([#1279](https://github.com/tomturing/hci-troubleshoot-platform/issues/1279)) ([b63451b](https://github.com/tomturing/hci-troubleshoot-platform/commit/b63451b7f501c114443dd85b36a3248c357af87f))
* 文档瘦身 Wave 4 —— 事件层史料分诊口径入规范 + 订正 8 条被证伪断言 ([#1283](https://github.com/tomturing/hci-troubleshoot-platform/issues/1283)) ([370bbb2](https://github.com/tomturing/hci-troubleshoot-platform/commit/370bbb23f7dfb6d3b694c39e08149c34b7fec9b3))
* 瘦身 P1 —— 归档 18 篇外部实现描述，订正被证伪的 PreSync 假设，修门禁纯改名误判 ([#1266](https://github.com/tomturing/hci-troubleshoot-platform/issues/1266)) ([5410a2a](https://github.com/tomturing/hci-troubleshoot-platform/commit/5410a2a5bd07828140e4a4c836b392d6d00a442b))

## [2.31.0](https://github.com/tomturing/hci-troubleshoot-platform/compare/v2.30.0...v2.31.0) (2026-10-21)


### ✨ 新功能

* **admin-ui:** 分类基线统一为 v2.0 全树快照，DB 为事实源消除拖拽漂移 ([#1137](https://github.com/tomturing/hci-troubleshoot-platform/issues/1137)) ([ebf7e96](https://github.com/tomturing/hci-troubleshoot-platform/commit/ebf7e96414b2e5b7e46d765d18ef53721b5f776d))
* **admin-ui:** 分类树新增「合并子分类到本节点」原子折叠为叶子 ([#1141](https://github.com/tomturing/hci-troubleshoot-platform/issues/1141)) ([6a92dae](https://github.com/tomturing/hci-troubleshoot-platform/commit/6a92dae2e8f5e5be5f9852a8d48187c804f2ceaf))
* **kb-service:** 根因信号轨阶段二落地（生产抽取+审核UI+全库回刷） ([#1147](https://github.com/tomturing/hci-troubleshoot-platform/issues/1147)) ([4f35817](https://github.com/tomturing/hci-troubleshoot-platform/commit/4f35817c48129e97ef095bbdc1b5646420fe8bde))
* **kbd:** 关键信号抽取 Prompt 侧加固——去 null 诱因 + 禁空占位 + match/produces 二选一 ([#1164](https://github.com/tomturing/hci-troubleshoot-platform/issues/1164)) ([229a584](https://github.com/tomturing/hci-troubleshoot-platform/commit/229a584fc495ba58a9686e510e30050e5cd59158))
* **kbd:** 根因信号接入运行时两轨消费（PR B / [#2](https://github.com/tomturing/hci-troubleshoot-platform/issues/2)） ([#1161](https://github.com/tomturing/hci-troubleshoot-platform/issues/1161)) ([4dbc3ae](https://github.com/tomturing/hci-troubleshoot-platform/commit/4dbc3aef211ad538b029f2e0fd11b7f0698eceba))
* **kbd:** 根因信号逐条编辑 + 修正陈旧 docstring ([#1160](https://github.com/tomturing/hci-troubleshoot-platform/issues/1160)) ([a0b3bf2](https://github.com/tomturing/hci-troubleshoot-platform/commit/a0b3bf22cd4fa34b220f13af7d520d9228b7afa7))
* **kb:** 分类基线命名规范治理与叶子统一（解A 角色无关统一 ID） ([#1132](https://github.com/tomturing/hci-troubleshoot-platform/issues/1132)) ([83389c1](https://github.com/tomturing/hci-troubleshoot-platform/commit/83389c1ad9227dba038cdf0cadbbb4499c2dc518))
* **kb:** 分类树拖拽重排即时物化 code（解A 顺序即序号落地） ([#1133](https://github.com/tomturing/hci-troubleshoot-platform/issues/1133)) ([865175e](https://github.com/tomturing/hci-troubleshoot-platform/commit/865175e0d74884da04e288bf78ca0a57eabc969d))
* **kb:** 根因抽取闭环 PR-1 底座——evaluate_root_closure 纯函数 + 四态分级 ([#1163](https://github.com/tomturing/hci-troubleshoot-platform/issues/1163)) ([d1338b0](https://github.com/tomturing/hci-troubleshoot-platform/commit/d1338b055855bc0914c1a22b02222d930639b6f2))
* **kb:** 根因抽取闭环 PR-2 文本抽取底座——_FEATURE_PATTERNS 扩 interface_name 括号形态 + 新增 local_interface_name/ipv4 ([#1165](https://github.com/tomturing/hci-troubleshoot-platform/issues/1165)) ([6891ba3](https://github.com/tomturing/hci-troubleshoot-platform/commit/6891ba3326be0ca3e5e702a2f4274fe4d7795fa6))
* **kb:** 根因抽取闭环 PR-3（option-A 渐进安全）——闭包裁决接入 + 拒绝候选落库 + 全拒显式收口 ([#1166](https://github.com/tomturing/hci-troubleshoot-platform/issues/1166)) ([a73d0b0](https://github.com/tomturing/hci-troubleshoot-platform/commit/a73d0b0bf5260b0d2ef90581e89031c266e9c9a7))
* **kb:** 根因抽取闭环 PR-4——编辑端闭包硬切分 + 发布门禁软告警 + 审核UI闭包/拒绝候选呈现 + 存量只读审计 ([#1167](https://github.com/tomturing/hci-troubleshoot-platform/issues/1167)) ([b4c5893](https://github.com/tomturing/hci-troubleshoot-platform/commit/b4c5893202488b25a706292770558919c2620f72))
* **kb:** 根因抽取闭环 PR-5——Prompt 侧注入本 KBD produces 清单提升闭环自洽率 ([#1168](https://github.com/tomturing/hci-troubleshoot-platform/issues/1168)) ([7c04f75](https://github.com/tomturing/hci-troubleshoot-platform/commit/7c04f75347e99d74f49e74f9be72bb17f11b0693))
* **live-e2e:** 硬盘坏道 L3 Live E2E Smoke 守跨层契约缝隙，杜绝挤牙膏 (V-022) ([#1152](https://github.com/tomturing/hci-troubleshoot-platform/issues/1152)) ([1108cde](https://github.com/tomturing/hci-troubleshoot-platform/commit/1108cdedfbc848fa243c4eaaa39ea59b03761396))
* **signal:** 关键信号与根因信号双路并行 + 最少充分集判据体系 ([cf9abc8](https://github.com/tomturing/hci-troubleshoot-platform/commit/cf9abc85db458d8486a9084b71a1969cc9adf2d5))
* **signal:** 关键信号与根因信号双路并行 + 最少充分集判据体系 ([#1172](https://github.com/tomturing/hci-troubleshoot-platform/issues/1172)) ([cf9abc8](https://github.com/tomturing/hci-troubleshoot-platform/commit/cf9abc85db458d8486a9084b71a1969cc9adf2d5))
* **signal:** 补齐关键链路的信号级赛马指标，并修正淘汰路径的方向性表述 ([#1174](https://github.com/tomturing/hci-troubleshoot-platform/issues/1174)) ([6a579ec](https://github.com/tomturing/hci-troubleshoot-platform/commit/6a579eca41672340fac36b3dc8f873be23e88f8b))
* **terminal_bridge:** 桌面端口冲突自愈 主 9999 + 备 47324 ([#1120](https://github.com/tomturing/hci-troubleshoot-platform/issues/1120)) ([74c6c24](https://github.com/tomturing/hci-troubleshoot-platform/commit/74c6c2492463194be8c5e313e67cad6f91193390))
* 打通硬盘坏道 live E2E 真采集，terminal_bridge 仿真会话跳过 PATH 前缀 ([#1154](https://github.com/tomturing/hci-troubleshoot-platform/issues/1154)) ([d8b743f](https://github.com/tomturing/hci-troubleshoot-platform/commit/d8b743ffffe1c8578e52403813a0507d446d2df3))


### 🐛 Bug 修复

* **admin-ui,kb-service:** 折叠后整域重排消除 code 空洞 + 修复父节点折叠被重弹 ([#1143](https://github.com/tomturing/hci-troubleshoot-platform/issues/1143)) ([921ccbf](https://github.com/tomturing/hci-troubleshoot-platform/commit/921ccbff19daeb22398accfbdd45a4d2776ce4c5))
* **admin-ui:** KBD 列表搜索栏去横向滚动条并精简文案与案例ID宽度 ([#1170](https://github.com/tomturing/hci-troubleshoot-platform/issues/1170)) ([4852902](https://github.com/tomturing/hci-troubleshoot-platform/commit/4852902eae8f8d0786e8f5ebcf7aaec94b83ec4a))
* **admin-ui:** KBD 列表案例 ID 输入框占位符仅保留「案例 ID」 ([#1171](https://github.com/tomturing/hci-troubleshoot-platform/issues/1171)) ([11378eb](https://github.com/tomturing/hci-troubleshoot-platform/commit/11378eb56ca91bf5f23dd4a1fb97a9d6126c6c79))
* **admin-ui:** 修正分类树展开/折叠事件回写空操作致折叠分组被同步重弹 ([#1140](https://github.com/tomturing/hci-troubleshoot-platform/issues/1140)) ([6083eda](https://github.com/tomturing/hci-troubleshoot-platform/commit/6083edab5ce46a164a9321cb4b0703cd454f2583))
* **admin-ui:** 分类「相关分支子树」纳入展开态持久化，消除点击即全展开 ([#1138](https://github.com/tomturing/hci-troubleshoot-platform/issues/1138)) ([e197bac](https://github.com/tomturing/hci-troubleshoot-platform/commit/e197bac3a48368582987bbee25cba50c493f27ec))
* **admin-ui:** 分类树折叠展开状态跨拖拽/点击持久化，不再被强制全开 ([#1136](https://github.com/tomturing/hci-troubleshoot-platform/issues/1136)) ([e8c5618](https://github.com/tomturing/hci-troubleshoot-platform/commit/e8c56187221fb5fc616dc5476336583600df0bb4))
* **agent:** 根因轨准入路径 HOST 确定性派生（probe3 实锤第 4 层缺口） ([#1178](https://github.com/tomturing/hci-troubleshoot-platform/issues/1178)) ([9c5fa7b](https://github.com/tomturing/hci-troubleshoot-platform/commit/9c5fa7b549becd2bde4008706fed53ee0a3f2d0f))
* **agent:** 根因轨编排层独立准入，修复真 live E2E 实锤三缺陷 ([#1177](https://github.com/tomturing/hci-troubleshoot-platform/issues/1177)) ([b43cf42](https://github.com/tomturing/hci-troubleshoot-platform/commit/b43cf4265cf5e558e697f7f69b56b1ac981d894d))
* **ai-client:** 修复 SSE 流末尾 choices=[] 收尾块触发 IndexError 误报模型不可用 ([#1128](https://github.com/tomturing/hci-troubleshoot-platform/issues/1128)) ([8714a7c](https://github.com/tomturing/hci-troubleshoot-platform/commit/8714a7c9da7a88a20e2b61e3983a9b7e9222a53f))
* **api-gateway:** 修复管理台仿真测试创建 TestRun 401 回归 ([#1124](https://github.com/tomturing/hci-troubleshoot-platform/issues/1124)) ([b8ced62](https://github.com/tomturing/hci-troubleshoot-platform/commit/b8ced622a0d8992cb62b50f602f7def231b140e4))
* **api-gateway:** 管理台终端历史与关联 KBD 预览改走 admin 真实路径 ([#1118](https://github.com/tomturing/hci-troubleshoot-platform/issues/1118)) ([2d9a70a](https://github.com/tomturing/hci-troubleshoot-platform/commit/2d9a70aa8f725662b8ecbffde44860b853e20422))
* **api-gateway:** 补 collapse-to-leaf 网关代理路由，修复合并子分类点击 404 ([#1142](https://github.com/tomturing/hci-troubleshoot-platform/issues/1142)) ([5db0aea](https://github.com/tomturing/hci-troubleshoot-platform/commit/5db0aea4042b4b627d69b5dd0368d0f687143cbf))
* **case-service:** 管理台工单详情改走 admin 专用端点修复归属校验 404 ([#1116](https://github.com/tomturing/hci-troubleshoot-platform/issues/1116)) ([cc76158](https://github.com/tomturing/hci-troubleshoot-platform/commit/cc76158f97867d9721085527aa2a35b059ec3671))
* **ci:** compose 显式声明 db-migrate 的 MIRROR_MODE，修复海外 Runner 的 apk 404 ([#1182](https://github.com/tomturing/hci-troubleshoot-platform/issues/1182)) ([8026913](https://github.com/tomturing/hci-troubleshoot-platform/commit/8026913cdbe2c707dc7582128ea33ef30487f936))
* **conversation-service:** 修复管理台详情页对话 403 与审计日志 500 回归 ([#1119](https://github.com/tomturing/hci-troubleshoot-platform/issues/1119)) ([8163a5c](https://github.com/tomturing/hci-troubleshoot-platform/commit/8163a5c0561760bfc87d814f06dcec97c0b759ec))
* **conversation:** 直连 case-service 补 HMAC 身份签名，修复 env_context 恒空 ([#1179](https://github.com/tomturing/hci-troubleshoot-platform/issues/1179)) ([7297533](https://github.com/tomturing/hci-troubleshoot-platform/commit/729753378f185d49de0201a948fc330020b15d7e))
* **customer-ui:** 根治SOP变量弹框提交后假报错与重复提交（Q2026101496655） ([#1149](https://github.com/tomturing/hci-troubleshoot-platform/issues/1149)) ([812b8a9](https://github.com/tomturing/hci-troubleshoot-platform/commit/812b8a9c90f5a1704b76e8c66b98dcb8ef3995d6))
* **diagnosis-service:** 内部管理面响应脱敏采集器模板与KBD内部字段 ([#1114](https://github.com/tomturing/hci-troubleshoot-platform/issues/1114)) ([9062388](https://github.com/tomturing/hci-troubleshoot-platform/commit/9062388b158adb238f5cfa8f40af70cdc646cb22))
* **kb-service:** 修复 KBD 关键信号抽取候选全拒退化掩盖真因与画像自锁 ([#1159](https://github.com/tomturing/hci-troubleshoot-platform/issues/1159)) ([0acee9a](https://github.com/tomturing/hci-troubleshoot-platform/commit/0acee9a2149b80afd687bb4383d2a5536ef0b313))
* **kb-service:** 关键信号 orchestrate 显式 null 归一 + 契约拒收消息可定位（KBD 16368） ([#1162](https://github.com/tomturing/hci-troubleshoot-platform/issues/1162)) ([a5db7f0](https://github.com/tomturing/hci-troubleshoot-platform/commit/a5db7f0e16179b315455f4331f10f4e4d141e61d))
* **kb-service:** 已发布KBD分类审计与6条定向纠绑迁移(044,review_required) ([#1146](https://github.com/tomturing/hci-troubleshoot-platform/issues/1146)) ([a3dce36](https://github.com/tomturing/hci-troubleshoot-platform/commit/a3dce3671543799381d6ad39e4c709b7f8358307))
* **kb:** 分类手动入口补 code 合规校验与退化护栏 ([#1130](https://github.com/tomturing/hci-troubleshoot-platform/issues/1130)) ([9f73fe8](https://github.com/tomturing/hci-troubleshoot-platform/commit/9f73fe8ad2fa9efc11e46994597cd09fa276d897))
* **kb:** 分类重排 remap 补全采集映射与诊断链路的 code 引用列 ([#1134](https://github.com/tomturing/hci-troubleshoot-platform/issues/1134)) ([9288605](https://github.com/tomturing/hci-troubleshoot-platform/commit/9288605ffe290e56d27f7d1695d4374fa57c70d0))
* **kb:** 根因信号人工编辑全拒不再静默清空既有信号 + 移除回刷 root_cause 长度门槛 ([#1180](https://github.com/tomturing/hci-troubleshoot-platform/issues/1180)) ([f68989d](https://github.com/tomturing/hci-troubleshoot-platform/commit/f68989dd9c621a20620abb375824d2e604108e4d))
* **kb:** 根因抽取全拒收口不得丢弃同批 accepted text 信号 ([#1169](https://github.com/tomturing/hci-troubleshoot-platform/issues/1169)) ([b04a283](https://github.com/tomturing/hci-troubleshoot-platform/commit/b04a283fb56cf14d70ff2d6efeebfd0d307d8659))
* **kb:** 错挂分组的 KBD 重分类 + 叶子绑定写入门禁防回潮 ([#1139](https://github.com/tomturing/hci-troubleshoot-platform/issues/1139)) ([f5e1b06](https://github.com/tomturing/hci-troubleshoot-platform/commit/f5e1b0686982f23ae00018c8a600008dfef0cdb2))
* **ops:** PostgreSQL 备份升级为 GFS 分级保留 + 半年上限 ([#1131](https://github.com/tomturing/hci-troubleshoot-platform/issues/1131)) ([12a7dec](https://github.com/tomturing/hci-troubleshoot-platform/commit/12a7dec7bd1f5f5678a1fe1380f6959f161cace3))
* S0 意图识别改用 JSON 结构化输出解耦模型风格与解析契约 ([#1150](https://github.com/tomturing/hci-troubleshoot-platform/issues/1150)) ([3b10696](https://github.com/tomturing/hci-troubleshoot-platform/commit/3b10696fc24c61216b1f62f604aa8eccc62c96d4))
* **s0:** 分类 code 形态契约收口与漂移自愈，消除隐形分类 ([#1129](https://github.com/tomturing/hci-troubleshoot-platform/issues/1129)) ([382ce73](https://github.com/tomturing/hci-troubleshoot-platform/commit/382ce7366d158603714e64e2fc73e174b50562c0))
* **security:** 根治匿名身份Cookie静默轮换导致的会话归属403误报「上游服务暂时不可用」 ([#1148](https://github.com/tomturing/hci-troubleshoot-platform/issues/1148)) ([f099d90](https://github.com/tomturing/hci-troubleshoot-platform/commit/f099d904b9a05fb69f00b775cf63d8d72a0609f7))
* **sop:** S2/S3 user_questions 事实源约束，消除硬盘坏道重复/幻觉追问 (Q2026101511258) ([#1151](https://github.com/tomturing/hci-troubleshoot-platform/issues/1151)) ([e36d922](https://github.com/tomturing/hci-troubleshoot-platform/commit/e36d922126ac2740db9c48e2158607dd369c7851))
* **sop:** 编排执行门禁加固 + terminal_bridge 可观测性增强 (Q2026100812343) ([#1122](https://github.com/tomturing/hci-troubleshoot-platform/issues/1122)) ([10cdc6c](https://github.com/tomturing/hci-troubleshoot-platform/commit/10cdc6c1e4aaf8d62a00d25a27c03d1c9f8b8557))
* **sop:** 落实 SOP 编排门禁设计文档遗漏项 (device_absent/jq/硬拦截) ([#1125](https://github.com/tomturing/hci-troubleshoot-platform/issues/1125)) ([f683868](https://github.com/tomturing/hci-troubleshoot-platform/commit/f683868d330258721e8863f1d867fc1d54e618c7))
* 修复 [#1153](https://github.com/tomturing/hci-troubleshoot-platform/issues/1153) 遗留单测回归，对齐 case_id 自增契约与 create_case mock ([#1155](https://github.com/tomturing/hci-troubleshoot-platform/issues/1155)) ([5d37562](https://github.com/tomturing/hci-troubleshoot-platform/commit/5d3756227e7c00faf538d8cd774ee8f6fd218793))
* 修复 kbd_batch_job job_type 约束缺失 set_review_owner/set_unpublishable 导致批量设置审核责任人报错 ([#1117](https://github.com/tomturing/hci-troubleshoot-platform/issues/1117)) ([dd9f9ba](https://github.com/tomturing/hci-troubleshoot-platform/commit/dd9f9ba92cca2dea0f3109fb48dc1a1254b6b287))
* 统一 case_id 为 DB 自增并修复工单/会话一致性 ([#1153](https://github.com/tomturing/hci-troubleshoot-platform/issues/1153)) ([db30f91](https://github.com/tomturing/hci-troubleshoot-platform/commit/db30f91d563c94a366bf1f06af288b24d3616edb))


### ♻️ 代码重构

* **kb,agent,deploy:** 根因信号两轨瘦身收敛（删指纹/收敛两模式/软告警定稿/补 Helm） ([#1181](https://github.com/tomturing/hci-troubleshoot-platform/issues/1181)) ([a04a16a](https://github.com/tomturing/hci-troubleshoot-platform/commit/a04a16ab42ceecc5c9d404887a52f2cd60e376fa))
* **kb:** 分类拖拽换父+重排合并为单事务原子（消除两步分提交的部分成功态） ([#1135](https://github.com/tomturing/hci-troubleshoot-platform/issues/1135)) ([96d6f1e](https://github.com/tomturing/hci-troubleshoot-platform/commit/96d6f1e0f6b84af1528553a8d0c240439488ba94))
* **signal:** 根因信号与关键信号拆为两条完全独立链路，结论级晚融合 ([#1173](https://github.com/tomturing/hci-troubleshoot-platform/issues/1173)) ([1930701](https://github.com/tomturing/hci-troubleshoot-platform/commit/1930701f0360b6a876cd14698cfc5b0fc49b6e76))


### 📝 文档

* **governance:** 整理 docs 目录结构与文档命名规范 ([#1175](https://github.com/tomturing/hci-troubleshoot-platform/issues/1175)) ([0b5b5f4](https://github.com/tomturing/hci-troubleshoot-platform/commit/0b5b5f4ddb23f4aafe6d67c9315d9cab9efa7040))
* 新增项目级技能 live-e2e-real-sim（真仿真端到端验证 runbook） ([#1158](https://github.com/tomturing/hci-troubleshoot-platform/issues/1158)) ([c2ae99b](https://github.com/tomturing/hci-troubleshoot-platform/commit/c2ae99bc173a8d7846fa9e6e1e5399d6dceabc33))
* 知识库设计.md/架构设计.md/knowledge-base README/Agent 可靠性改造任务清单/AGENTS.md 同步。 ([4dbc3ae](https://github.com/tomturing/hci-troubleshoot-platform/commit/4dbc3aef211ad538b029f2e0fd11b7f0698eceba))

## [2.30.0](https://github.com/tomturing/hci-troubleshoot-platform/compare/v2.29.0...v2.30.0) (2026-10-08)


### ✨ 新功能

* 添加 auth-service 容器配置和 aCLI 自动安装功能 ([#1104](https://github.com/tomturing/hci-troubleshoot-platform/issues/1104)) ([4ca96cb](https://github.com/tomturing/hci-troubleshoot-platform/commit/4ca96cbf27f1d8d24c63429a596849a97ab9011e))


### 🐛 Bug 修复

* **api-gateway:** 闭环 SRC-2026-5358 残留项，/api/diagnosis-scenarios 不再匿名可读 ([#1110](https://github.com/tomturing/hci-troubleshoot-platform/issues/1110)) ([bbef24e](https://github.com/tomturing/hci-troubleshoot-platform/commit/bbef24e31ff7a646ea75044383a903c166022c5b))
* **deploy:** PR-D②清理 ADMIN_API_AUTHORIZATION 共享令牌后门注入 ([#1101](https://github.com/tomturing/hci-troubleshoot-platform/issues/1101)) ([96c73ab](https://github.com/tomturing/hci-troubleshoot-platform/commit/96c73ab2a17d50cd37b575c68ae020a59fee678f))
* **deps:** 后端服务补 sqlalchemy[asyncio],修复 greenlet 缺失导致启动崩溃 ([#1109](https://github.com/tomturing/hci-troubleshoot-platform/issues/1109)) ([7884a3c](https://github.com/tomturing/hci-troubleshoot-platform/commit/7884a3c84460a8a1021ed2eaaebc7b80b01f06e4))
* **security:** SRC-L2 移除占位符 Token 并将客户写入路由改为签名归属校验 ([#1111](https://github.com/tomturing/hci-troubleshoot-platform/issues/1111)) ([6b01eaf](https://github.com/tomturing/hci-troubleshoot-platform/commit/6b01eaf8d2f283450d488c48491d9b76b182018b))
* 修复 SOP 变量配置和系统提示词（工单 Q2026092889831） ([#1102](https://github.com/tomturing/hci-troubleshoot-platform/issues/1102)) ([fc84267](https://github.com/tomturing/hci-troubleshoot-platform/commit/fc842670634587f28483ccbecd0b3acd7ceac3ca))


### 📝 文档

* 回填 SRC-L1/L3 任务阶段5-7 与 staging 运行态验证结论 ([#1113](https://github.com/tomturing/hci-troubleshoot-platform/issues/1113)) ([5e614b1](https://github.com/tomturing/hci-troubleshoot-platform/commit/5e614b14aba7f89d7e02bebdd4a29d4dbb3c137b))

## [2.29.0](https://github.com/tomturing/hci-troubleshoot-platform/compare/v2.28.0...v2.29.0) (2026-09-24)


### ✨ 新功能

* **admin:** 优化 QKV 产出变量处理默认行为为断言判断与关键字匹配 ([#1008](https://github.com/tomturing/hci-troubleshoot-platform/issues/1008)) ([9b665a4](https://github.com/tomturing/hci-troubleshoot-platform/commit/9b665a4a0d8a2b2e16c7dc01906ac6825795a4ec))
* **auth:** L0 固定 RSA 签名私钥持久化 + fail-fast（管理台强制认证前置） ([#1089](https://github.com/tomturing/hci-troubleshoot-platform/issues/1089)) ([39ec77d](https://github.com/tomturing/hci-troubleshoot-platform/commit/39ec77dd0fbf0d0ae903f414d06d04b311719199))
* **auth:** PR-D 落地 apiGateway.authnEnforceAdmin 强认证开关（默认 false） ([#1097](https://github.com/tomturing/hci-troubleshoot-platform/issues/1097)) ([bd03631](https://github.com/tomturing/hci-troubleshoot-platform/commit/bd0363112ca9832cb5c918b8d5d3af3353cb254c))
* **auth:** 共享令牌→admin 回退加审计埋点（关后门实测判据） ([#1100](https://github.com/tomturing/hci-troubleshoot-platform/issues/1100)) ([29d6f0e](https://github.com/tomturing/hci-troubleshoot-platform/commit/29d6f0e93d8e0d6ab08363713a0a61ce0bb85452))
* **auth:** 统一认证阶段0 — schema 基础 + auth-service 骨架 ([#1077](https://github.com/tomturing/hci-troubleshoot-platform/issues/1077)) ([1942a20](https://github.com/tomturing/hci-troubleshoot-platform/commit/1942a20c76056f0c9fb862fbfa9132d25e06f031))
* **auth:** 阶段1 网关 JWT 验签 + admin 灰度 flag（PR [#1078](https://github.com/tomturing/hci-troubleshoot-platform/issues/1078)） ([#1079](https://github.com/tomturing/hci-troubleshoot-platform/issues/1079)) ([4ff6eff](https://github.com/tomturing/hci-troubleshoot-platform/commit/4ff6eff4f146d45f4e947383ef8fa81fb60f54bb))
* **auth:** 阶段1.x 默认管理员登录打通（admin/&lt;初始密码&gt;） ([#1080](https://github.com/tomturing/hci-troubleshoot-platform/issues/1080)) ([0db5a83](https://github.com/tomturing/hci-troubleshoot-platform/commit/0db5a83befab7be28d33b639d77ee80ab13a6b43))
* Bundle 迁移功能完整实现 ([#1023](https://github.com/tomturing/hci-troubleshoot-platform/issues/1023)) ([f18e4c8](https://github.com/tomturing/hci-troubleshoot-platform/commit/f18e4c8195ba969d1381756e53382d78032ac2fa))
* **custom-ui:** SSH 连接后 acli 自动检测与静默安装更新 ([#1058](https://github.com/tomturing/hci-troubleshoot-platform/issues/1058)) ([be0789b](https://github.com/tomturing/hci-troubleshoot-platform/commit/be0789b892e17db0d38305bca8ffb249a64f9511))
* KBD 审核责任人与无法发布状态功能 ([#1090](https://github.com/tomturing/hci-troubleshoot-platform/issues/1090)) ([77d5247](https://github.com/tomturing/hci-troubleshoot-platform/commit/77d5247d7028175aa4769b2a60bb731513ea4b7f))
* **kbd:** 增加 PostgreSQL 自动端口转发守护与连接前置检查 ([#1043](https://github.com/tomturing/hci-troubleshoot-platform/issues/1043)) ([e8dbe55](https://github.com/tomturing/hci-troubleshoot-platform/commit/e8dbe554d928fe3f9e064d82a231781b9726681e))
* **kbd:** 重新启用 qfk_var 通用变量采集原语（专家维护 free shell） ([#1067](https://github.com/tomturing/hci-troubleshoot-platform/issues/1067)) ([bb15921](https://github.com/tomturing/hci-troubleshoot-platform/commit/bb15921654cf09bee70a8cb4b79cefbfbf6e8026))
* **kb:** 增强 JSON 取值路径门禁拦截与验证 Agent 友好自愈闭环 ([#1007](https://github.com/tomturing/hci-troubleshoot-platform/issues/1007)) ([4d133b0](https://github.com/tomturing/hci-troubleshoot-platform/commit/4d133b0c5f81684cd6b7c31a13302693ac933196))
* reference_only KBD 推荐兜底与 Alpine 镜像源配置 ([#1078](https://github.com/tomturing/hci-troubleshoot-platform/issues/1078)) ([eb420ad](https://github.com/tomturing/hci-troubleshoot-platform/commit/eb420adafc7a3a5e4695a3aa33f71899f1f43794))
* **security:** admin 前端强制登录并清除共享内部令牌回退（阶段1.z） ([#1091](https://github.com/tomturing/hci-troubleshoot-platform/issues/1091)) ([88d2851](https://github.com/tomturing/hci-troubleshoot-platform/commit/88d285190072eadd46b4a6ab3809a3160da0ab67))
* **semantic:** 语义澄清支持中性选项 + 路由层回归 + 编辑器三选一 ([#1054](https://github.com/tomturing/hci-troubleshoot-platform/issues/1054)) ([f069385](https://github.com/tomturing/hci-troubleshoot-platform/commit/f069385d02d74e9d261688725d176fd5c4f86395))
* terminal_bridge 日志治理与本地日志上传补采（工单 Q2026092010235） ([#1060](https://github.com/tomturing/hci-troubleshoot-platform/issues/1060)) ([c6f1a8f](https://github.com/tomturing/hci-troubleshoot-platform/commit/c6f1a8ff6cb02ad3e271470dc7853ae04ed0fff8))
* 为无法发布状态添加审核备注提示（列表和详情页） ([#1095](https://github.com/tomturing/hci-troubleshoot-platform/issues/1095)) ([44b5f3f](https://github.com/tomturing/hci-troubleshoot-platform/commit/44b5f3f55e398a285f3e24610099901f59ab8c7f))
* 为语义兜底路径添加诊断日志 ([#1041](https://github.com/tomturing/hci-troubleshoot-platform/issues/1041)) ([cc26f4d](https://github.com/tomturing/hci-troubleshoot-platform/commit/cc26f4d2774360f094ab15bb14f7cceb3a871e3d))
* 完善语义信号诊断与仿真闭环 ([#1010](https://github.com/tomturing/hci-troubleshoot-platform/issues/1010)) ([54b8d4e](https://github.com/tomturing/hci-troubleshoot-platform/commit/54b8d4eeb39e6dd1b163933a635af948758d0e33))
* 实现 Bundle 工厂版本自动迁移机制 ([#1018](https://github.com/tomturing/hci-troubleshoot-platform/issues/1018)) ([dfdf184](https://github.com/tomturing/hci-troubleshoot-platform/commit/dfdf184819df289820df3bc460b907d41777d76c))
* 展示语义命中案例并完善证据推进 ([#1044](https://github.com/tomturing/hci-troubleshoot-platform/issues/1044)) ([07a236d](https://github.com/tomturing/hci-troubleshoot-platform/commit/07a236d21b615b43dd0f03a112bf07fd7a087f8f))
* 展示语义推荐结论与建议 ([#1050](https://github.com/tomturing/hci-troubleshoot-platform/issues/1050)) ([476ef83](https://github.com/tomturing/hci-troubleshoot-platform/commit/476ef8336cfc344256407ce287300e130c7ed1ef))
* 扩展模板实例库支持Signal资产阅览并对齐console审计菜单 ([#1001](https://github.com/tomturing/hci-troubleshoot-platform/issues/1001)) ([08e12ef](https://github.com/tomturing/hci-troubleshoot-platform/commit/08e12efc3d38d5ea20b112f40ef88d1e56108280))
* 支持 QKV 生产者信号断言判断中引用变量 ([#1029](https://github.com/tomturing/hci-troubleshoot-platform/issues/1029)) ([4cf4ad3](https://github.com/tomturing/hci-troubleshoot-platform/commit/4cf4ad3b712abaa3aff64cf24a25576ba43df4ed))
* 添加 Admin UI Bundle 批量迁移功能 ([#1019](https://github.com/tomturing/hci-troubleshoot-platform/issues/1019)) ([0e14a60](https://github.com/tomturing/hci-troubleshoot-platform/commit/0e14a60ec509e9ed333f9c110976e913137e6f23))
* 添加信号匹配器评估详细日志记录 ([#1022](https://github.com/tomturing/hci-troubleshoot-platform/issues/1022)) ([dc720ce](https://github.com/tomturing/hci-troubleshoot-platform/commit/dc720ceaa056e4e77e016ac1caa5adc05e05e164))
* 生产者信号qkv_alert与qkv_task自动派生DATE变量支持日志按天检索 ([#1002](https://github.com/tomturing/hci-troubleshoot-platform/issues/1002)) ([6954bae](https://github.com/tomturing/hci-troubleshoot-platform/commit/6954bae10ceb04bb86d908c0f82898ea5d059f9d))
* 画像驱动的高置信语义推荐与澄清 ([#1049](https://github.com/tomturing/hci-troubleshoot-platform/issues/1049)) ([c94b784](https://github.com/tomturing/hci-troubleshoot-platform/commit/c94b78407946e4bdcb5775573df59b0eb1b19269))
* 画像驱动结构化补证据 ([#1048](https://github.com/tomturing/hci-troubleshoot-platform/issues/1048)) ([cde463d](https://github.com/tomturing/hci-troubleshoot-platform/commit/cde463de9238bee07b7374aebdb81547acd8a6c4))
* 补齐语义入口画像详情只读预览并修复 KBD 列宽恢复 ([#1051](https://github.com/tomturing/hci-troubleshoot-platform/issues/1051)) ([f487ea9](https://github.com/tomturing/hci-troubleshoot-platform/commit/f487ea9ec322c4d71e5d0721a369dddc2a83b1c6))
* 语义入口画像级联删除与切换清理提示 ([#1027](https://github.com/tomturing/hci-troubleshoot-platform/issues/1027)) ([6e866d9](https://github.com/tomturing/hci-troubleshoot-platform/commit/6e866d95c5127380d3c46781af789b5d2b9f1019))


### 🐛 Bug 修复

* **admin-ui:** KBD 信号下拉补 qfk_var 并优化采集类型下拉与 Console 审计文案 ([#1072](https://github.com/tomturing/hci-troubleshoot-platform/issues/1072)) ([40ae4fd](https://github.com/tomturing/hci-troubleshoot-platform/commit/40ae4fdd6b98a43d8df7caf786769ac18ca0e1a5))
* **admin-ui:** 统一信号下拉文案——变量/日志补「检查」后缀 ([#1075](https://github.com/tomturing/hci-troubleshoot-platform/issues/1075)) ([6753ff9](https://github.com/tomturing/hci-troubleshoot-platform/commit/6753ff962a46d23c4ba497972078c5dd259f3576))
* **admin:** SemanticProfileEditor.spec.ts 移除不安全 vm 类型断言 ([#1055](https://github.com/tomturing/hci-troubleshoot-platform/issues/1055)) ([379bf89](https://github.com/tomturing/hci-troubleshoot-platform/commit/379bf894ffab2cbb3d69904f5f90966ae9d05eb7))
* **agent:** 增强 BridgeRelayExecutor 启动退避重试与运行时双检锁惰性自愈 ([#1009](https://github.com/tomturing/hci-troubleshoot-platform/issues/1009)) ([720af9a](https://github.com/tomturing/hci-troubleshoot-platform/commit/720af9a4397f0d446b8249b9a3e9954b3d5507c1))
* **auth:** 修复 auth-service 容器启动崩溃（依赖漂移 + 构建期闭包冒烟） ([#1081](https://github.com/tomturing/hci-troubleshoot-platform/issues/1081)) ([b5dc6fa](https://github.com/tomturing/hci-troubleshoot-platform/commit/b5dc6faffed4a8e239d40c84127a31c8601baa3a))
* **auth:** 修复登录 500（text() 的 :: 与绑定参数冲突） ([#1085](https://github.com/tomturing/hci-troubleshoot-platform/issues/1085)) ([94192cb](https://github.com/tomturing/hci-troubleshoot-platform/commit/94192cbaf44941b23803b6c8bbc1a19d7e3a366a))
* **auth:** 补齐 auth-service 的 opentelemetry instrumentation 依赖 ([#1083](https://github.com/tomturing/hci-troubleshoot-platform/issues/1083)) ([9347fa7](https://github.com/tomturing/hci-troubleshoot-platform/commit/9347fa78949ab36f12a81759a5670c8912cf1d36))
* **auth:** 认证路径改 /api/platform-auth/* 避开 Langfuse（修复登录 400） ([#1087](https://github.com/tomturing/hci-troubleshoot-platform/issues/1087)) ([7019700](https://github.com/tomturing/hci-troubleshoot-platform/commit/70197002eb24935da797cb086c4b0eb4f4434a49))
* Bundle 工厂编译日志选择器时保留变量占位符 ([#1017](https://github.com/tomturing/hci-troubleshoot-platform/issues/1017)) ([662187f](https://github.com/tomturing/hci-troubleshoot-platform/commit/662187f775de1b79cbfda9c80f1d350176bef807))
* **ci:** WS 集成测试适配服务端签名身份信任链，修复 main 持续 FAILURE ([#1068](https://github.com/tomturing/hci-troubleshoot-platform/issues/1068)) ([d64cf00](https://github.com/tomturing/hci-troubleshoot-platform/commit/d64cf000f4b718bb3886326159b30719cfe23af1))
* **ci:** 前端 vitest 超时阈值放宽至 20s 根治低配 runner 临界抖动（V-016） ([#1013](https://github.com/tomturing/hci-troubleshoot-platform/issues/1013)) ([6117d55](https://github.com/tomturing/hci-troubleshoot-platform/commit/6117d55cf271694565f7016d3075eeacc6caeb3c))
* **ci:** 晋级脚本登记 authService 并加服务 key 契约防复发 ([#1082](https://github.com/tomturing/hci-troubleshoot-platform/issues/1082)) ([efc944e](https://github.com/tomturing/hci-troubleshoot-platform/commit/efc944e1b7007a4b539f09c94927198b670f983d))
* **config:** 契约登记 TERMINAL_BRIDGE_UPSTREAM 修复 config-contract-check（D-027 后续） ([#1015](https://github.com/tomturing/hci-troubleshoot-platform/issues/1015)) ([b06649e](https://github.com/tomturing/hci-troubleshoot-platform/commit/b06649ecbe3d40d04cf0a70b55cbe7cd0275dc7c))
* **db:** 关键信号资产表 trace_id 加列补 DEFAULT 修复 staging 同步卡死 ([#1004](https://github.com/tomturing/hci-troubleshoot-platform/issues/1004)) ([8dc8eb5](https://github.com/tomturing/hci-troubleshoot-platform/commit/8dc8eb551efbb87662be1b877da91ae1ac4f7519))
* **deploy:** 根治 hci-sim 控制面令牌双 key 漂移（Runtime 与网关统一引用 INTERNAL_API_TOKEN） ([#1093](https://github.com/tomturing/hci-troubleshoot-platform/issues/1093)) ([ade0630](https://github.com/tomturing/hci-troubleshoot-platform/commit/ade0630b73f9a84a309ec24c0d401ad16910f8bb))
* **diagnosis:** 客户角色纳入客户侧权限集合，修复 B1 后离线诊断整体 403 ([#1073](https://github.com/tomturing/hci-troubleshoot-platform/issues/1073)) ([f4bf061](https://github.com/tomturing/hci-troubleshoot-platform/commit/f4bf061b3ac92cebd7c3a19fe65d1da5b58efe8d))
* **frontend:** 修正 QfkProcessingEditor 单测的类型错误导致 admin 构建失败 ([#1070](https://github.com/tomturing/hci-troubleshoot-platform/issues/1070)) ([a253a16](https://github.com/tomturing/hci-troubleshoot-platform/commit/a253a16163998a582987fc8f9c96ae7b3673ef81))
* **gateway:** admin JWT 身份补齐 client_id（下游必填身份路由不再 401） ([#1086](https://github.com/tomturing/hci-troubleshoot-platform/issues/1086)) ([884d5e6](https://github.com/tomturing/hci-troubleshoot-platform/commit/884d5e609fd3fcbc9ca5c8b1f4d351d7b1541529))
* **gateway:** 修复管理台 admin 接口 403（nginx 双 Bearer 回归 + 下游改用网关重签） ([#1088](https://github.com/tomturing/hci-troubleshoot-platform/issues/1088)) ([96cf9ed](https://github.com/tomturing/hci-troubleshoot-platform/commit/96cf9eda564bf122d213ddc0dc7a34731ad48c14))
* **helm:** admin-ui 注入 TERMINAL_BRIDGE_UPSTREAM 修复 K3s nginx 启动期 crashloop（D-027） ([#1014](https://github.com/tomturing/hci-troubleshoot-platform/issues/1014)) ([e2b9b63](https://github.com/tomturing/hci-troubleshoot-platform/commit/e2b9b63ac7823d81248d7286397f0958cdbf1a95))
* INCONCLUSIVE 回复死循环——过滤已满足的 evidence request 与循环中断 ([#1040](https://github.com/tomturing/hci-troubleshoot-platform/issues/1040)) ([e563978](https://github.com/tomturing/hci-troubleshoot-platform/commit/e56397820303ae50c3d6bb4fbcab211d40ca2cc4))
* **ingress:** admin-ui 独立 internalGuard sourceRange（B3 域名收敛，SRC-2026-5358） ([#1076](https://github.com/tomturing/hci-troubleshoot-platform/issues/1076)) ([f3f3dd4](https://github.com/tomturing/hci-troubleshoot-platform/commit/f3f3dd4329604502c426ccb073d562d541ebd4f1))
* **kbd:** 修复生产者信号END自动派生DATE变量依赖校验与持久化归一 ([#1006](https://github.com/tomturing/hci-troubleshoot-platform/issues/1006)) ([b16696a](https://github.com/tomturing/hci-troubleshoot-platform/commit/b16696a51e081497005da10b4a0d2f468e3880d4))
* Langfuse 子路径导航丢失——补齐 NEXT_PUBLIC_BASE_PATH 与探针路径对齐 ([#1035](https://github.com/tomturing/hci-troubleshoot-platform/issues/1035)) ([1f97c31](https://github.com/tomturing/hci-troubleshoot-platform/commit/1f97c3123c760545e4ec73a3ff64bfa1364d986a))
* QFK 日志时间窗口变量占位符被 T→空格替换破坏为 {{DA E}} ([#1025](https://github.com/tomturing/hci-troubleshoot-platform/issues/1025)) ([6e0b36d](https://github.com/tomturing/hci-troubleshoot-platform/commit/6e0b36dbba773eac0fc307ab7170c63535946613))
* **security:** internal 管理面公网封禁——独立 guard Ingress + ipAllowList（SRC-2026-5358） ([#1066](https://github.com/tomturing/hci-troubleshoot-platform/issues/1066)) ([d7bb3aa](https://github.com/tomturing/hci-troubleshoot-platform/commit/d7bb3aa19b5ca16244848c17ea3a05072fce60fd))
* **security:** P0 修复 IDOR 越权——网关签发服务端身份 Cookie 并强制鉴权 ([#1064](https://github.com/tomturing/hci-troubleshoot-platform/issues/1064)) ([b4d54e6](https://github.com/tomturing/hci-troubleshoot-platform/commit/b4d54e645e9eafdb9240db1b60b6268bab2d25ca))
* **security:** P1 扩面加固——全路由鉴权封堵与 WS 身份信任链对齐 ([#1065](https://github.com/tomturing/hci-troubleshoot-platform/issues/1065)) ([e1e5bb4](https://github.com/tomturing/hci-troubleshoot-platform/commit/e1e5bb4ce7b662d70183fa64fa2bb73ef73c3d2c))
* **security:** 网关身份重签——删除 Customer UI 身份注入并收回 /api 到网关（SRC-2026-5358 B1） ([#1071](https://github.com/tomturing/hci-troubleshoot-platform/issues/1071)) ([611374c](https://github.com/tomturing/hci-troubleshoot-platform/commit/611374cf27d49d5c95018669909779a2204f05e2))
* SSE 空闲保活治理，修复长耗时诊断被代理空闲掐断 ([#1062](https://github.com/tomturing/hci-troubleshoot-platform/issues/1062)) ([4464617](https://github.com/tomturing/hci-troubleshoot-platform/commit/4464617b920be874b03987238404a09f0ea170a3))
* 主干后端门禁按影响范围收敛并补齐语义推荐根因与解决方案展示 ([#1052](https://github.com/tomturing/hci-troubleshoot-platform/issues/1052)) ([17a1822](https://github.com/tomturing/hci-troubleshoot-platform/commit/17a1822d436277118245c8cf47fb1429d5459c80))
* 从 produces[].extract.rows.include 提取 qfk_log filter_keywords ([#1020](https://github.com/tomturing/hci-troubleshoot-platform/issues/1020)) ([cb1b46b](https://github.com/tomturing/hci-troubleshoot-platform/commit/cb1b46b6bf80aaf5d79487e681727bd252c86d2a))
* 保留强信号未决时的人工语义指引 ([#1032](https://github.com/tomturing/hci-troubleshoot-platform/issues/1032)) ([ec5f828](https://github.com/tomturing/hci-troubleshoot-platform/commit/ec5f828a321c205a8b3bc7a199465618d75780bd))
* 信号类型切换时初始化必填字段避免验证错误 ([#1031](https://github.com/tomturing/hci-troubleshoot-platform/issues/1031)) ([0bc1d2f](https://github.com/tomturing/hci-troubleshoot-platform/commit/0bc1d2fc89658ffc21522630c88ad56a36d159fa))
* 修复 KBD 信号编译验证时 DATE 和 ABSOLUTE_TIME 变量缺少示例值的问题 ([#1016](https://github.com/tomturing/hci-troubleshoot-platform/issues/1016)) ([35a1b5e](https://github.com/tomturing/hci-troubleshoot-platform/commit/35a1b5e479f4cd5c3eed86c2437002ae9f96bd8e))
* 修复信号抽取 LLM 超时链路倒置导致 KB Service unavailable 误报 ([#1034](https://github.com/tomturing/hci-troubleshoot-platform/issues/1034)) ([1bb6602](https://github.com/tomturing/hci-troubleshoot-platform/commit/1bb6602c1b3a817c5be02fc3d5584648f852e91a))
* 修复审核责任人创建时空邮箱唯一约束冲突 ([#1096](https://github.com/tomturing/hci-troubleshoot-platform/issues/1096)) ([2e86d2e](https://github.com/tomturing/hci-troubleshoot-platform/commit/2e86d2e896ea1f2f18429a05152342c0d2296d10))
* 修复工单Q2026092053425排障交互卡片无响应与容器/宿主机执行异常 ([#1056](https://github.com/tomturing/hci-troubleshoot-platform/issues/1056)) ([a5c6e4d](https://github.com/tomturing/hci-troubleshoot-platform/commit/a5c6e4dc84ffd75771019791f47d6f17f22f0675))
* 切换信号类型时保留切换后的新信号而非删除 ([#1028](https://github.com/tomturing/hci-troubleshoot-platform/issues/1028)) ([1748e87](https://github.com/tomturing/hci-troubleshoot-platform/commit/1748e8758488199faa4133f57d6afea222dfa659))
* 回退 Langfuse 探针路径——Next.js basePath 不影响 /api/ 路由 ([#1036](https://github.com/tomturing/hci-troubleshoot-platform/issues/1036)) ([3a004d0](https://github.com/tomturing/hci-troubleshoot-platform/commit/3a004d0adcba19b6a3d48fb0a358bc98ab4a703a))
* 忽略已剪枝强信号的完整性误判 ([#1038](https://github.com/tomturing/hci-troubleshoot-platform/issues/1038)) ([924718d](https://github.com/tomturing/hci-troubleshoot-platform/commit/924718d30a90a83c14213f1426560fe0ab4200a2))
* 排除过期 KBD 的强信号门禁 ([#1037](https://github.com/tomturing/hci-troubleshoot-platform/issues/1037)) ([ee31a41](https://github.com/tomturing/hci-troubleshoot-platform/commit/ee31a4184d483e810a02def9fdb41a10ce18fc52))
* 放宽 guidance_only 语义画像 KBD 的发布门禁 ([#1042](https://github.com/tomturing/hci-troubleshoot-platform/issues/1042)) ([05f2c9e](https://github.com/tomturing/hci-troubleshoot-platform/commit/05f2c9e50d900849875083791b446caa716067fc))
* 明确 Skill 执行异常的 agent/LLM 问题边界，消除误导文案 ([#1063](https://github.com/tomturing/hci-troubleshoot-platform/issues/1063)) ([021e556](https://github.com/tomturing/hci-troubleshoot-platform/commit/021e556f5de54e07856c29cb365987ae1d95eb6f))
* 注册 Bundle 迁移路由到 diagnosis-service main.py ([#1021](https://github.com/tomturing/hci-troubleshoot-platform/issues/1021)) ([8ba9218](https://github.com/tomturing/hci-troubleshoot-platform/commit/8ba921836f7a15ec7e6bad3d6ecece1cd7ee564a))
* 添加 bundle-migration 路由代理到 API Gateway ([#1024](https://github.com/tomturing/hci-troubleshoot-platform/issues/1024)) ([e5c7dad](https://github.com/tomturing/hci-troubleshoot-platform/commit/e5c7dad02efcf056f11a3903d2520b2b6e633815))
* 续接语义补证据并幂等记录诊断项 ([#1039](https://github.com/tomturing/hci-troubleshoot-platform/issues/1039)) ([fdf55cf](https://github.com/tomturing/hci-troubleshoot-platform/commit/fdf55cfb7f5804df715eb4360dfe5e2d3bbc300d))


### 📝 文档

* 稳定本地启动并补充语义入口说明 ([#1033](https://github.com/tomturing/hci-troubleshoot-platform/issues/1033)) ([0ed4b5f](https://github.com/tomturing/hci-troubleshoot-platform/commit/0ed4b5ffb145116067c90cbdc6fe224b97de95dd))

## [2.28.0](https://github.com/tomturing/hci-troubleshoot-platform/compare/v2.27.0...v2.28.0) (2026-09-04)


### ✨ 新功能

* **kbd:** 落地关键信号多Agent分层建模与最佳实践库架构 [env:staging:aihci][agent:gemini] ([#999](https://github.com/tomturing/hci-troubleshoot-platform/issues/999)) ([311e600](https://github.com/tomturing/hci-troubleshoot-platform/commit/311e6000b4f77f62111085d1941850b846b41442))
* qkv_dialog 试运行支持原始日志文本输入 ([#993](https://github.com/tomturing/hci-troubleshoot-platform/issues/993)) ([b41cd14](https://github.com/tomturing/hci-troubleshoot-platform/commit/b41cd142661c9c540cd5201534a9240c02baa75c))


### 🐛 Bug 修复

* 修复 output_processing 派生变量无法被下游消费者引用的问题 ([#991](https://github.com/tomturing/hci-troubleshoot-platform/issues/991)) ([0524a98](https://github.com/tomturing/hci-troubleshoot-platform/commit/0524a9863f6867aaa1e2cb8a782577bfe74c0fc2))
* 前端 qkv_dialog 试运行支持原始日志文本输入 ([#994](https://github.com/tomturing/hci-troubleshoot-platform/issues/994)) ([d0af08e](https://github.com/tomturing/hci-troubleshoot-platform/commit/d0af08eb8865c48cb4c601adb2fb62200a2a073b))
* 加固关键信号多Agent候选链路与证据绑定 ([#1000](https://github.com/tomturing/hci-troubleshoot-platform/issues/1000)) ([2d5e6a4](https://github.com/tomturing/hci-troubleshoot-platform/commit/2d5e6a40fcc674222937d1c897c0f4ecc192b768))


### ♻️ 代码重构

* 收敛 KBD 与 Bundle 极简二元版本治理并彻底清理前端快照胶水分叉 ([#988](https://github.com/tomturing/hci-troubleshoot-platform/issues/988)) ([d607f17](https://github.com/tomturing/hci-troubleshoot-platform/commit/d607f17cff2c6402efb7acdc21af8075e8f343a4))


### 📝 文档

* **kbd:** clarify lifecycle governance ([#998](https://github.com/tomturing/hci-troubleshoot-platform/issues/998)) ([9b195bd](https://github.com/tomturing/hci-troubleshoot-platform/commit/9b195bd589866c554966807df52cac58fc0e658d))
* **kbd:** 完善生产生命周期审核指南 ([#996](https://github.com/tomturing/hci-troubleshoot-platform/issues/996)) ([c452d74](https://github.com/tomturing/hci-troubleshoot-platform/commit/c452d742770be52d6f3d2df57118e102b2eada96))
* **kbd:** 对齐信号流水线与样例契约 ([#997](https://github.com/tomturing/hci-troubleshoot-platform/issues/997)) ([314b096](https://github.com/tomturing/hci-troubleshoot-platform/commit/314b096aea3564d9c8295981479529b165596b59))

## [2.27.0](https://github.com/tomturing/hci-troubleshoot-platform/compare/v2.26.0...v2.27.0) (2026-09-01)


### ✨ 新功能

* 升级 qkv_task 高保真模板并对齐 Tool 产出变量规范 ([#971](https://github.com/tomturing/hci-troubleshoot-platform/issues/971)) ([f60ccd2](https://github.com/tomturing/hci-troubleshoot-platform/commit/f60ccd2d4d89343c2bd4d7295f22abed9b1ad36f))
* 完成 KBD 与仿真资产统一版本治理 ([#981](https://github.com/tomturing/hci-troubleshoot-platform/issues/981)) ([79ccb27](https://github.com/tomturing/hci-troubleshoot-platform/commit/79ccb27085d3e245870e05ba2d08570890831fe2))


### 🐛 Bug 修复

* **matcher:** 优化 Signal 试运行非 AI 判定真实证据透传与前端文案自适应 ([#974](https://github.com/tomturing/hci-troubleshoot-platform/issues/974)) ([e6450a8](https://github.com/tomturing/hci-troubleshoot-platform/commit/e6450a80476d1bc58368f557b9cedbab03ee86dd))
* **qkv:** 修复 QKV 任务与 QFK 日志 REQUEST_ID 前导逗号清洗问题 ([#979](https://github.com/tomturing/hci-troubleshoot-platform/issues/979)) ([c5a7c99](https://github.com/tomturing/hci-troubleshoot-platform/commit/c5a7c999281687ddc770357a0239b0fefe8450e4))
* 修复 Signal 试运行保存到已发布 Bundle 时的状态死锁与自动派生 ([#975](https://github.com/tomturing/hci-troubleshoot-platform/issues/975)) ([e3e1157](https://github.com/tomturing/hci-troubleshoot-platform/commit/e3e11571a2f28f2af3c5c866c290df8ea3b6f4f7))
* 修复 Signal 试运行向已有草稿追加新信号边界漏洞并归档三级状态机设计 ([#987](https://github.com/tomturing/hci-troubleshoot-platform/issues/987)) ([3046eba](https://github.com/tomturing/hci-troubleshoot-platform/commit/3046eba1ddcbc569b9de26a16a65057d3041df7a))
* 修复 SOP 未解决后无法转入 KBD ([#972](https://github.com/tomturing/hci-troubleshoot-platform/issues/972)) ([38c2971](https://github.com/tomturing/hci-troubleshoot-platform/commit/38c29712bba1c40b8d6892ca420ce00d21cae908))
* 修复已发布条目试运行门禁阻断缺陷并对齐 Helm 单元测试 ([#986](https://github.com/tomturing/hci-troubleshoot-platform/issues/986)) ([05d1c10](https://github.com/tomturing/hci-troubleshoot-platform/commit/05d1c1027c25675fb2d1525c3559e74dbdc3c663))
* 修复纯数据库发布的业务标签跳过契约 ([#980](https://github.com/tomturing/hci-troubleshoot-platform/issues/980)) ([6190e63](https://github.com/tomturing/hci-troubleshoot-platform/commit/6190e63268552352c866b2e7449828687b5d2ad8))
* 修复统一版本治理前端断链与 KBD 裸版本混淆缺陷 ([#983](https://github.com/tomturing/hci-troubleshoot-platform/issues/983)) ([93dc0f5](https://github.com/tomturing/hci-troubleshoot-platform/commit/93dc0f58c1482d1b389faf6d17f49fc6d4dd77cb))
* 完成 SOP 未解决切换 KBD 的交互闭环 ([#977](https://github.com/tomturing/hci-troubleshoot-platform/issues/977)) ([8e765fd](https://github.com/tomturing/hci-troubleshoot-platform/commit/8e765fddb070c47a61b7e3339a90161954526f26))
* 对齐 hci-sim 第七个迁移的 Helm 门禁 ([#978](https://github.com/tomturing/hci-troubleshoot-platform/issues/978)) ([31a600c](https://github.com/tomturing/hci-troubleshoot-platform/commit/31a600c00ea32223b891795aa7109166b35e084a))
* 补齐验证资产路由一致性校验、修复草稿快照回退与异常可观测性 ([#984](https://github.com/tomturing/hci-troubleshoot-platform/issues/984)) ([46cab22](https://github.com/tomturing/hci-troubleshoot-platform/commit/46cab220bb9c6c544b4a4c390f055f10dda72a45))

## [2.26.0](https://github.com/tomturing/hci-troubleshoot-platform/compare/v2.25.0...v2.26.0) (2026-08-31)


### ✨ 新功能

* **ai-governance:** 实现全平台 AI 调用统一治理层与全抖动重试舱壁 ([#961](https://github.com/tomturing/hci-troubleshoot-platform/issues/961)) ([211e6ba](https://github.com/tomturing/hci-troubleshoot-platform/commit/211e6baf880dae8bb01e1a81a12521d4b3054509))
* **hci-sim:** 统一 Signal 试运行与 Bundle 草稿物化公共模块支持 QKV 与通用信号 ([#959](https://github.com/tomturing/hci-troubleshoot-platform/issues/959)) ([d5ddc07](https://github.com/tomturing/hci-troubleshoot-platform/commit/d5ddc07ad8d7700180ac54b28ead408004048142))
* **kb-service:** 支持基于维护工作稿编译 Bundle Draft 与验证资产闭环 ([#967](https://github.com/tomturing/hci-troubleshoot-platform/issues/967)) ([ef673d2](https://github.com/tomturing/hci-troubleshoot-platform/commit/ef673d26c79fc4f674190bc54395c716df7eeb38))
* **observability:** 优化 Signal 试运行中 AI 处理失败的可观测性与审计信息透传 ([#968](https://github.com/tomturing/hci-troubleshoot-platform/issues/968)) ([1e78c1b](https://github.com/tomturing/hci-troubleshoot-platform/commit/1e78c1b6dabf364a44316692b9031e42ee64837d))
* 实现 QKV 多记录队列流式过滤与原始输入高保真物化 ([#963](https://github.com/tomturing/hci-troubleshoot-platform/issues/963)) ([8593ee2](https://github.com/tomturing/hci-troubleshoot-platform/commit/8593ee2d5e42e70b1230346097d8a08cf7a7d694))


### 🐛 Bug 修复

* **agent-service:** 修复 QFK 产出变量模式下整个 Signal 试运行透传 AI 原始响应与证据行 ([#970](https://github.com/tomturing/hci-troubleshoot-platform/issues/970)) ([0cc5228](https://github.com/tomturing/hci-troubleshoot-platform/commit/0cc5228eef4b4522a5b08fe19b1bc3096a91c099))
* **api-gateway:** 放宽试运行数据集 signal_id 白名单兼容 expert_* 信号 ([#966](https://github.com/tomturing/hci-troubleshoot-platform/issues/966)) ([e9550c0](https://github.com/tomturing/hci-troubleshoot-platform/commit/e9550c05dc62034c3b9d8a1fcc6e16c98e790a42))
* **hci-sim:** 修复 Bundle 工厂生成 Draft 命中已退役记录无法恢复问题 ([#964](https://github.com/tomturing/hci-troubleshoot-platform/issues/964)) ([143909c](https://github.com/tomturing/hci-troubleshoot-platform/commit/143909ccd7d5dde4aec836ece7169ce9610d2ce9))
* **signals:** 修复 QFK 产出变量模式下 AI 试运行可用性判断与执行支持 ([#969](https://github.com/tomturing/hci-troubleshoot-platform/issues/969)) ([3822b75](https://github.com/tomturing/hci-troubleshoot-platform/commit/3822b75f4e7f563d7f01a339d5c1284a013b628b))

## [2.25.0](https://github.com/tomturing/hci-troubleshoot-platform/compare/v2.24.0...v2.25.0) (2026-08-28)


### ✨ 新功能

* **admin:** 优化 QKV 变量处理预览并修正文案 ([#901](https://github.com/tomturing/hci-troubleshoot-platform/issues/901)) ([3602f41](https://github.com/tomturing/hci-troubleshoot-platform/commit/3602f41d97dd9b91352e6d382e42b842d49785c6))
* **admin:** 统一派生变量输出类型与AI处理方式配置并优化表单排版 ([#931](https://github.com/tomturing/hci-troubleshoot-platform/issues/931)) ([0397cab](https://github.com/tomturing/hci-troubleshoot-platform/commit/0397cab3deda1af81b5d50ff7b789ca7e421ca41))
* **frontend:** 支持从已发布 Bundle 资产载入编辑与创建新 Draft 状态机 ([#955](https://github.com/tomturing/hci-troubleshoot-platform/issues/955)) ([8091112](https://github.com/tomturing/hci-troubleshoot-platform/commit/809111222daa4da6136771728b595edf712f6647))
* QKV 后处理复用 QFK 契约收敛 ([#890](https://github.com/tomturing/hci-troubleshoot-platform/issues/890)) ([a462920](https://github.com/tomturing/hci-troubleshoot-platform/commit/a462920bb20a5a85f94c9d3bbc56d94b4aa657ae))
* **signals:** 第二步判断新增布尔值判定(boolean matcher)支持 ([#936](https://github.com/tomturing/hci-troubleshoot-platform/issues/936)) ([27d4016](https://github.com/tomturing/hci-troubleshoot-platform/commit/27d4016c983599bf3aee5b4836f115b7b980db87))
* 优化 Signal 试运行弹窗文案与双列排版 ([#951](https://github.com/tomturing/hci-troubleshoot-platform/issues/951)) ([2a33122](https://github.com/tomturing/hci-troubleshoot-platform/commit/2a3312278e403a46da279601cd5461f9f2ee900a))
* 关键信号执行结果标题加入案例 ID 标识 ([#908](https://github.com/tomturing/hci-troubleshoot-platform/issues/908)) ([aead9af](https://github.com/tomturing/hci-troubleshoot-platform/commit/aead9afa91b021c0248e1f2c2bb73099e22a453a))
* 增加 AI 智能推导与确定性复算 ([#921](https://github.com/tomturing/hci-troubleshoot-platform/issues/921)) ([f55691c](https://github.com/tomturing/hci-troubleshoot-platform/commit/f55691c9139d425161ed561e7ff5d280cd4b4cd0))
* 增加 QKV 输出后处理能力 ([#886](https://github.com/tomturing/hci-troubleshoot-platform/issues/886)) ([9c986d6](https://github.com/tomturing/hci-troubleshoot-platform/commit/9c986d6a526c8c34eba04313b0fb6b13755b2c04))
* 增加 Signal 试运行入口与 Bundle 草稿设计 ([#916](https://github.com/tomturing/hci-troubleshoot-platform/issues/916)) ([47d5edc](https://github.com/tomturing/hci-troubleshoot-platform/commit/47d5edca517d5c7979045ee5cee65ea09db05024))
* 完善 Signal 试运行闭环 ([#927](https://github.com/tomturing/hci-troubleshoot-platform/issues/927)) ([2649cce](https://github.com/tomturing/hci-troubleshoot-platform/commit/2649cced1b0dd609d311ff5a6ab6903f1d2b04ad))
* 实现 qfk_var 四层变量处理器 ([#881](https://github.com/tomturing/hci-troubleshoot-platform/issues/881)) ([9f113be](https://github.com/tomturing/hci-troubleshoot-platform/commit/9f113be368b6e9fdf0195516e7ab60c7166e8351))
* 建立 Bundle 工厂 QKV 资产库与 Draft 绑定 ([#920](https://github.com/tomturing/hci-troubleshoot-platform/issues/920)) ([780b166](https://github.com/tomturing/hci-troubleshoot-platform/commit/780b16671e59403107cd066348eaf9747e95fffc))
* 收敛 hci-sim 最小化控制面 ([#912](https://github.com/tomturing/hci-troubleshoot-platform/issues/912)) ([db44dc4](https://github.com/tomturing/hci-troubleshoot-platform/commit/db44dc4791b647f13d542d480032be36e81d41df))
* 收敛 Signal 试运行结果展示 ([#944](https://github.com/tomturing/hci-troubleshoot-platform/issues/944)) ([5799b54](https://github.com/tomturing/hci-troubleshoot-platform/commit/5799b54bc7711282ce9337c0756e0f25f176705f))
* 补齐 QKV 输出后处理端到端闭环 ([#888](https://github.com/tomturing/hci-troubleshoot-platform/issues/888)) ([6556cfb](https://github.com/tomturing/hci-troubleshoot-platform/commit/6556cfbc5fc94e54d7c523628aa1864068d23e9e))


### 🐛 Bug 修复

* admin 工单详情页对话记录显示为空（严格签名模式 401） ([#895](https://github.com/tomturing/hci-troubleshoot-platform/issues/895)) ([ca7109a](https://github.com/tomturing/hci-troubleshoot-platform/commit/ca7109a6ffbd927d11e3d0f9fe0153139f221bd4))
* **admin:** 补充 SimulationConversation WebSocket ping/pong 心跳响应 ([#934](https://github.com/tomturing/hci-troubleshoot-platform/issues/934)) ([62c349a](https://github.com/tomturing/hci-troubleshoot-platform/commit/62c349a5f5c646732441cb9ea78a4b52fc819b04))
* **agent:** 修复仿真模式下只读工具误触发人工确认问题及五层防御加固 ([#894](https://github.com/tomturing/hci-troubleshoot-platform/issues/894)) ([2f0efb6](https://github.com/tomturing/hci-troubleshoot-platform/commit/2f0efb634778d9facf974405890663e2a489dbcd))
* AI 提取器兼容数组格式 value 并优化提示词 ([#905](https://github.com/tomturing/hci-troubleshoot-platform/issues/905)) ([55b8989](https://github.com/tomturing/hci-troubleshoot-platform/commit/55b89894089febe60628837f2d62915d5fd0a7e6))
* AI 提取器改进 Langfuse 记录，确保无论成功或失败都记录 LLM 实际响应 ([#904](https://github.com/tomturing/hci-troubleshoot-platform/issues/904)) ([de427a3](https://github.com/tomturing/hci-troubleshoot-platform/commit/de427a36a2132b95ebf70d1d3922ae26c56cd874))
* **ai-extract:** 增强 UNGROUNDED 错误可观测性，输出候选行摘要 ([#928](https://github.com/tomturing/hci-troubleshoot-platform/issues/928)) ([4722cff](https://github.com/tomturing/hci-troubleshoot-platform/commit/4722cffc0eb66df0375f58218ddf1421eb01c941))
* **db:** 回滚误提交的 000005_bundle_template 与种子迁移 ([#919](https://github.com/tomturing/hci-troubleshoot-platform/issues/919)) ([b636ebe](https://github.com/tomturing/hci-troubleshoot-platform/commit/b636ebefef69a181c403eec832162d0fddc5ce58))
* **deploy:** 修正 terminalBridge NetworkPolicy 默认 Ingress 命名空间为 kube-system ([#891](https://github.com/tomturing/hci-troubleshoot-platform/issues/891)) ([0301607](https://github.com/tomturing/hci-troubleshoot-platform/commit/0301607307448b419389daaed87bea1f1a0aef2b))
* **frontend:** bundle 工厂 draft 编辑放开 route argv 参数修正 ([#902](https://github.com/tomturing/hci-troubleshoot-platform/issues/902)) ([8c7b045](https://github.com/tomturing/hci-troubleshoot-platform/commit/8c7b045d4a4e408639b78713da06d81a2233efa6))
* **frontend:** 修复 Admin 工单详情页 AI 上下文及工具调用审计接口路径 ([#896](https://github.com/tomturing/hci-troubleshoot-platform/issues/896)) ([8cbdb8a](https://github.com/tomturing/hci-troubleshoot-platform/commit/8cbdb8a5e96880bf1c34537b8826cf77111f07ba))
* **frontend:** 修复二次编辑试运行422报错与放弃修改按钮文字重叠 ([#956](https://github.com/tomturing/hci-troubleshoot-platform/issues/956)) ([22fcdd5](https://github.com/tomturing/hci-troubleshoot-platform/commit/22fcdd5c95102eb11be441883f5a79a7938759e3))
* **langfuse:** 显式调用 update() 设置 input 和 metadata ([#899](https://github.com/tomturing/hci-troubleshoot-platform/issues/899)) ([9c4249d](https://github.com/tomturing/hci-troubleshoot-platform/commit/9c4249de449f080890eac068b64290b7f205b1fc))
* **observability:** 修复 Langfuse observation 父子关系断层 ([#924](https://github.com/tomturing/hci-troubleshoot-platform/issues/924)) ([98ccc30](https://github.com/tomturing/hci-troubleshoot-platform/commit/98ccc30c9b94c9a2d2bae386ff50e423e8695301))
* QFK AI 提取 array&lt;number&gt; 兼容逗号分隔字符串格式 ([#907](https://github.com/tomturing/hci-troubleshoot-platform/issues/907)) ([c354aca](https://github.com/tomturing/hci-troubleshoot-platform/commit/c354aca35b70c25d82ae7ce511361d946c7a8dd8))
* QFK AI 提取支持 threshold matcher 多值聚合 ([#906](https://github.com/tomturing/hci-troubleshoot-platform/issues/906)) ([b13effd](https://github.com/tomturing/hci-troubleshoot-platform/commit/b13effda454157a4e5ed86eff7ea386986564f3e))
* **qkv:** 试运行前置 produces 变量投影与生产环境 parser 完全对齐 ([#958](https://github.com/tomturing/hci-troubleshoot-platform/issues/958)) ([45fdae7](https://github.com/tomturing/hci-troubleshoot-platform/commit/45fdae72414ca9ef6e96bfa362acbdfc0a3c6a2a))
* **security:** 服务间身份签名 + 元数据白名单，修复 IDOR 等 5 项安全漏洞 ([#887](https://github.com/tomturing/hci-troubleshoot-platform/issues/887)) ([7962342](https://github.com/tomturing/hci-troubleshoot-platform/commit/7962342d324c2c6c51b80e612b07e27665e159e7))
* 优化 PARTIAL 诊断报告信息干扰 ([#911](https://github.com/tomturing/hci-troubleshoot-platform/issues/911)) ([ffb5ef5](https://github.com/tomturing/hci-troubleshoot-platform/commit/ffb5ef5f5972c7a07fee44218ae3a716db3d1a5f))
* 修复 AI 提取前置确定性选择阶段的类型转换错误 ([#903](https://github.com/tomturing/hci-troubleshoot-platform/issues/903)) ([29ce526](https://github.com/tomturing/hci-troubleshoot-platform/commit/29ce526c9f94825cb894350ca5d123a8d171817e))
* 修复 Bundle 工厂 {{VM}} 日志 selector 渲染并归档 KBD26980 ([#917](https://github.com/tomturing/hci-troubleshoot-platform/issues/917)) ([7aebb53](https://github.com/tomturing/hci-troubleshoot-platform/commit/7aebb53d71f8f8d925b887eea50f79daf8553057))
* 修复 Langfuse v3 SDK 集成数据缺失问题 ([#898](https://github.com/tomturing/hci-troubleshoot-platform/issues/898)) ([4d601e6](https://github.com/tomturing/hci-troubleshoot-platform/commit/4d601e6a380db766bfc440fdd15eade42785d950))
* 修复 QKV 信号试运行纯生产者适配与输入自适应解析 ([#957](https://github.com/tomturing/hci-troubleshoot-platform/issues/957)) ([65537ee](https://github.com/tomturing/hci-troubleshoot-platform/commit/65537ee328e7441d261b22a234895ff8f24e6b3b))
* 修复 Signal 试运行 raw_response 缺失、Signed Token 秒级保存与 digest 空指针 ([#954](https://github.com/tomturing/hci-troubleshoot-platform/issues/954)) ([918876f](https://github.com/tomturing/hci-troubleshoot-platform/commit/918876f4c30cb0a704219b02e5f941bf8a7eb838))
* 修复 Signal 试运行全链路 5 个 Bug（Draft stale 降级 / kbd_revision 类型 / published 取最新） ([#952](https://github.com/tomturing/hci-troubleshoot-platform/issues/952)) ([12fcf19](https://github.com/tomturing/hci-troubleshoot-platform/commit/12fcf19bf6f7c2a6216e49cebb7984d3772340a2))
* 修复 verification_asset 绑定 KBD 不可变版本及防注入 ([#947](https://github.com/tomturing/hci-troubleshoot-platform/issues/947)) ([6b2c78d](https://github.com/tomturing/hci-troubleshoot-platform/commit/6b2c78dae509bc11e56daab7ad08ea9c80c472b1))
* 修复试运行 AI Prompt 依赖与来源文案 ([#935](https://github.com/tomturing/hci-troubleshoot-platform/issues/935)) ([3395637](https://github.com/tomturing/hci-troubleshoot-platform/commit/339563773be72386221275846cb44a802251ccf8))
* 修复试运行 AI 结果证据字段适配 ([#938](https://github.com/tomturing/hci-troubleshoot-platform/issues/938)) ([4a8497d](https://github.com/tomturing/hci-troubleshoot-platform/commit/4a8497d546427758516763289c503fd6bddefe07))
* 修正白盒日志日目录回退规则 ([#910](https://github.com/tomturing/hci-troubleshoot-platform/issues/910)) ([f979d40](https://github.com/tomturing/hci-troubleshoot-platform/commit/f979d40ff55d6781504dab489886ffbb6aca7e64))
* 修正试运行结果面板状态展示 ([#943](https://github.com/tomturing/hci-troubleshoot-platform/issues/943)) ([aea4d55](https://github.com/tomturing/hci-troubleshoot-platform/commit/aea4d555798e30e81ae6f56fcfb3360da8f5d43c))
* 增强 Langfuse 和前端错误信息可见性 ([#941](https://github.com/tomturing/hci-troubleshoot-platform/issues/941)) ([6347029](https://github.com/tomturing/hci-troubleshoot-platform/commit/634702942211ec36a2afe4a2281740489024425d))
* 更新 Helm 单元测试以匹配新增的迁移文件 ([#909](https://github.com/tomturing/hci-troubleshoot-platform/issues/909)) ([884704d](https://github.com/tomturing/hci-troubleshoot-platform/commit/884704d21f9808307192a8e9ec5985e569f6f297))
* 添加 WebSocket 保活心跳机制防止空闲超时断开 ([#930](https://github.com/tomturing/hci-troubleshoot-platform/issues/930)) ([0730186](https://github.com/tomturing/hci-troubleshoot-platform/commit/0730186ccf46b32ea4883cb0fc52b74a894e8dc7))
* 试运行保存时自动创建 Bundle Draft ([#942](https://github.com/tomturing/hci-troubleshoot-platform/issues/942)) ([356305b](https://github.com/tomturing/hci-troubleshoot-platform/commit/356305b3fd1f048278dd209636657e0a736f39e1))


### ♻️ 代码重构

* 信号 AI 提取器公共层下沉与全链路优化 ([#948](https://github.com/tomturing/hci-troubleshoot-platform/issues/948)) ([5a13ed3](https://github.com/tomturing/hci-troubleshoot-platform/commit/5a13ed3ce19b83d08673a9fe8c28d8e4d8135fce))

## [2.24.0](https://github.com/tomturing/hci-troubleshoot-platform/compare/v2.23.0...v2.24.0) (2026-08-24)


### ✨ 新功能

* **admin-ui:** KBD生产者信号产出变量支持别名区分同名变量 ([#856](https://github.com/tomturing/hci-troubleshoot-platform/issues/856)) ([7537a11](https://github.com/tomturing/hci-troubleshoot-platform/commit/7537a1194081454b656adf1cdfca675f81827d03))
* **admin-ui:** 优化 KBD 关键信号阅览与预览模式呈现完整性 ([#855](https://github.com/tomturing/hci-troubleshoot-platform/issues/855)) ([d4485b9](https://github.com/tomturing/hci-troubleshoot-platform/commit/d4485b972ab5198b03ea71ce6b25e2225ead4cf9))
* **admin-ui:** 将KBD关键信号执行结果处理卡片移至来源证据下方 ([#866](https://github.com/tomturing/hci-troubleshoot-platform/issues/866)) ([0ab22e2](https://github.com/tomturing/hci-troubleshoot-platform/commit/0ab22e2ffbd15e948aeff94009fe6eee85a628b4))
* **agent:** add shared resolution runtime and qkv resolution ([#704](https://github.com/tomturing/hci-troubleshoot-platform/issues/704)) ([684449a](https://github.com/tomturing/hci-troubleshoot-platform/commit/684449ae2791e2f346aa0df7906fd98ee4fc92cd))
* **deploy:** 新增 staging 环境 hci-sim Application 与部署设计更新 ([#867](https://github.com/tomturing/hci-troubleshoot-platform/issues/867)) ([7d42b83](https://github.com/tomturing/hci-troubleshoot-platform/commit/7d42b830cd919b468d27fdb78b7288b0cb2e3cd4))
* **hci-sim:** add isolated database migration boundary ([#715](https://github.com/tomturing/hci-troubleshoot-platform/issues/715)) ([668ce59](https://github.com/tomturing/hci-troubleshoot-platform/commit/668ce59153b134e306f42a6cd3bd64c5a42ae7cd))
* **hci-sim:** close database isolation and runtime foundation ([#718](https://github.com/tomturing/hci-troubleshoot-platform/issues/718)) ([455fd9d](https://github.com/tomturing/hci-troubleshoot-platform/commit/455fd9db58d80793f6438c91ca9730fe9e32342f))
* **hci-sim:** T1 批量编译流水线 + T2 Controlplane 生产接线 ([#788](https://github.com/tomturing/hci-troubleshoot-platform/issues/788)) ([c4f7ab6](https://github.com/tomturing/hci-troubleshoot-platform/commit/c4f7ab6bff46c591bfdda32d258defd6a3b4c3d5))
* **hci-sim:** 增加 allowSyntheticPublish 开关并在 dev 启用 ([#834](https://github.com/tomturing/hci-troubleshoot-platform/issues/834)) ([8de6a62](https://github.com/tomturing/hci-troubleshoot-platform/commit/8de6a625adf4fadb6287c7b512d15a778bcb6a2a))
* **hci-sim:** 增加 Bundle 工厂并修复 PR788 控制面生命周期 ([#789](https://github.com/tomturing/hci-troubleshoot-platform/issues/789)) ([941e569](https://github.com/tomturing/hci-troubleshoot-platform/commit/941e5696b5cb6cf30bab66cd6006665f2cb874e7))
* **hci-sim:** 支持 Bundle 删除归档 ([#850](https://github.com/tomturing/hci-troubleshoot-platform/issues/850)) ([fc03b77](https://github.com/tomturing/hci-troubleshoot-platform/commit/fc03b770b5a27a54ad56fed8a6449cf86d319fc5))
* **kbd:** Admin UI支持只读否定容错开关并在AI提取Prompt中补充契约定义 ([#865](https://github.com/tomturing/hci-troubleshoot-platform/issues/865)) ([bf50d35](https://github.com/tomturing/hci-troubleshoot-platform/commit/bf50d3574f6a3d114597e6ef47885839418e068d))
* **kbd:** 关键信号编辑区支持 JSON 显式编辑与 nonzero_exit_as_negative 契约全链路闭环 ([bf50d35](https://github.com/tomturing/hci-troubleshoot-platform/commit/bf50d3574f6a3d114597e6ef47885839418e068d))
* KBD生产者信号使用产出变量目录 ([#790](https://github.com/tomturing/hci-troubleshoot-platform/issues/790)) ([92040c9](https://github.com/tomturing/hci-troubleshoot-platform/commit/92040c9e34bf4189259e08d7e70a6ebfbb3759e6))
* **qfk:** 只读命令(cat/grep/pgrep等)自动推导nonzero_exit_as_negative ([#864](https://github.com/tomturing/hci-troubleshoot-platform/issues/864)) ([9ff92d7](https://github.com/tomturing/hci-troubleshoot-platform/commit/9ff92d7555a50a8279eb997519634730a5df0d7b))
* **resolution-runtime:** 统一 Catalog 热加载机制与 Admin UI 管理页面开发 ([#737](https://github.com/tomturing/hci-troubleshoot-platform/issues/737)) ([e77c474](https://github.com/tomturing/hci-troubleshoot-platform/commit/e77c474065137741326655162142e7fd0f43a836))
* **shared:** 支持 QFK 日志关键字粗筛下推与 RouteKey 细粒度判重 ([#873](https://github.com/tomturing/hci-troubleshoot-platform/issues/873)) ([b91454a](https://github.com/tomturing/hci-troubleshoot-platform/commit/b91454a1b4f5b9a94e58b5c83f1cfe66ab6e5e7b))
* **terminal-bridge:** enable managed K3s cluster bridge ([#712](https://github.com/tomturing/hci-troubleshoot-platform/issues/712)) ([aea156c](https://github.com/tomturing/hci-troubleshoot-platform/commit/aea156cb215b0440135b3e3e71842d6d47da5544))
* 完善离线诊断与 KBD 生命周期闭环 ([#753](https://github.com/tomturing/hci-troubleshoot-platform/issues/753)) ([7384ff4](https://github.com/tomturing/hci-troubleshoot-platform/commit/7384ff462b8f07d7399f8d6a379188e8d986f55b))
* 完成 Bundle 热激活端到端闭环 ([#830](https://github.com/tomturing/hci-troubleshoot-platform/issues/830)) ([9dfa780](https://github.com/tomturing/hci-troubleshoot-platform/commit/9dfa780488a00c776011d8c1a2d715f020e0b2c1))
* 将KBD23821纳入hci-sim合约验收 [env:dev:sf][agent:codex] ([#706](https://github.com/tomturing/hci-troubleshoot-platform/issues/706)) ([667a20f](https://github.com/tomturing/hci-troubleshoot-platform/commit/667a20f6f2fa8a54572cd640e182f71b9efbe641))
* 扩展 QFK 输出格式选择 ([#793](https://github.com/tomturing/hci-troubleshoot-platform/issues/793)) ([31c1746](https://github.com/tomturing/hci-troubleshoot-platform/commit/31c1746b64848403dcb474120d5453cfedb4c536))
* 支持 QFK 数值阈值引用变量\n\n[env:staging:aihci][agent:codex] ([#791](https://github.com/tomturing/hci-troubleshoot-platform/issues/791)) ([b72f48d](https://github.com/tomturing/hci-troubleshoot-platform/commit/b72f48d309173a27f009662156dfafeed54da41b))
* 支持QFK取值统计行数 ([#795](https://github.com/tomturing/hci-troubleshoot-platform/issues/795)) ([83b59f1](https://github.com/tomturing/hci-troubleshoot-platform/commit/83b59f123bb3f765d97929b41221db7427300d43))
* 统一六类 QFK 安全管道转换 ([#798](https://github.com/tomturing/hci-troubleshoot-platform/issues/798)) ([e7f9159](https://github.com/tomturing/hci-troubleshoot-platform/commit/e7f91596159c739777e9543d0a3193087f79acaf))
* 自动回填生产者变量路径 ([#794](https://github.com/tomturing/hci-troubleshoot-platform/issues/794)) ([a653ea2](https://github.com/tomturing/hci-troubleshoot-platform/commit/a653ea2392b56f2b722ab452296a82bbd69ca35d))
* 落地 hci-sim 内部专家快速发布路径 ([#835](https://github.com/tomturing/hci-troubleshoot-platform/issues/835)) ([5b018cb](https://github.com/tomturing/hci-troubleshoot-platform/commit/5b018cbd44e8771d5f28ae4de79635d42bd370c0))
* 落地 qkv_vm_console/qkv_effect 条件型生产者与共享镜像源脚本 ([#875](https://github.com/tomturing/hci-troubleshoot-platform/issues/875)) ([36771de](https://github.com/tomturing/hci-troubleshoot-platform/commit/36771dec31a209dfc40bc95d68acebce79011e47))


### 🐛 Bug 修复

* **admin-ui:** 优化 Bundle 工厂编辑布局 ([#853](https://github.com/tomturing/hci-troubleshoot-platform/issues/853)) ([8f1767b](https://github.com/tomturing/hci-troubleshoot-platform/commit/8f1767b9ada78a6114820201e6d591b6528a2b43))
* **admin-ui:** 优化 Bundle 工厂页面布局与 Digest 卡片展示 ([#854](https://github.com/tomturing/hci-troubleshoot-platform/issues/854)) ([c3f95d4](https://github.com/tomturing/hci-troubleshoot-platform/commit/c3f95d480e8a5fea84c65259ff07e354f51d19b7))
* **admin-ui:** 优化KBD关键信号只读容错标签与表单行对齐 ([#868](https://github.com/tomturing/hci-troubleshoot-platform/issues/868)) ([7e7eefb](https://github.com/tomturing/hci-troubleshoot-platform/commit/7e7eefbc8fa3815644bc9ba161b60061c5fb2af3))
* **admin-ui:** 优化KBD关键信号表单行垂直居中与控件尺寸对齐 ([#871](https://github.com/tomturing/hci-troubleshoot-platform/issues/871)) ([b5f473a](https://github.com/tomturing/hci-troubleshoot-platform/commit/b5f473a35afdac2113777d6c40af71b7183e8712))
* **admin-ui:** 使用 markRaw 强化动态图标挂载与小写全局注册兜底 ([#742](https://github.com/tomturing/hci-troubleshoot-platform/issues/742)) ([443d38a](https://github.com/tomturing/hci-troubleshoot-platform/commit/443d38a0338c0244540e6f3862f8948e76f5d9cd))
* **admin-ui:** 修复侧边栏菜单图标动态渲染缺失缺陷 ([#741](https://github.com/tomturing/hci-troubleshoot-platform/issues/741)) ([dad0cee](https://github.com/tomturing/hci-troubleshoot-platform/commit/dad0ceec59c64b0b4160f6e13f85afa9c9592481))
* **admin-ui:** 修复采集类型布局并加固侧边栏菜单 ([#796](https://github.com/tomturing/hci-troubleshoot-platform/issues/796)) ([72c05f0](https://github.com/tomturing/hci-troubleshoot-platform/commit/72c05f044ff66b27c7e7fc3ecb2527991b027ec7))
* **admin-ui:** 移除只读容错Switch的inactive-text以恢复开关左对齐 ([#870](https://github.com/tomturing/hci-troubleshoot-platform/issues/870)) ([73dd054](https://github.com/tomturing/hci-troubleshoot-platform/commit/73dd05460c2cb0011abac8f6f9a7eee61cebd24a))
* **admin:** 优化 Bundle 工厂元数据表单布局并消除横向拉条 [skip docs] ([#833](https://github.com/tomturing/hci-troubleshoot-platform/issues/833)) ([6031e80](https://github.com/tomturing/hci-troubleshoot-platform/commit/6031e80e0022da7ccb883c88d74b2569aa0170c7))
* **admin:** 保留产出变量新增草稿 ([#821](https://github.com/tomturing/hci-troubleshoot-platform/issues/821)) ([a991dc1](https://github.com/tomturing/hci-troubleshoot-platform/commit/a991dc18962f0e10d73ee000462ec69b15f4bd38))
* **build:** 避免后端镜像依赖单一 PyPI 镜像源 ([#759](https://github.com/tomturing/hci-troubleshoot-platform/issues/759)) ([3f5882a](https://github.com/tomturing/hci-troubleshoot-platform/commit/3f5882a7b236e972db8036c01206d938f0f9d4ce))
* **catalog-manage:** 优化【保存并热生效】按钮显隐并增加删除防误触二次确认弹窗 ([#740](https://github.com/tomturing/hci-troubleshoot-platform/issues/740)) ([43d6dbf](https://github.com/tomturing/hci-troubleshoot-platform/commit/43d6dbfcc5654e9914a9363dbeb956db93941d1e))
* **catalog-manage:** 结构化操作即时 API 保存与容器写权限防护 ([#739](https://github.com/tomturing/hci-troubleshoot-platform/issues/739)) ([4bfc2c5](https://github.com/tomturing/hci-troubleshoot-platform/commit/4bfc2c5b1308ae357d09bb056c615525dc76b2ac))
* **cdd:** 对齐 [#755](https://github.com/tomturing/hci-troubleshoot-platform/issues/755) ADR 移除 plan_compiler 字节哈希门禁，完成 KBD 门禁职责分离 ([#765](https://github.com/tomturing/hci-troubleshoot-platform/issues/765)) ([966be9e](https://github.com/tomturing/hci-troubleshoot-platform/commit/966be9eb84110fb636796d76ca1c9282c0e827d4))
* **ci:** db-migrate 镜像构建补齐 buildx 驱动以支持 type=gha 缓存导出 ([#880](https://github.com/tomturing/hci-troubleshoot-platform/issues/880)) ([a2d2af6](https://github.com/tomturing/hci-troubleshoot-platform/commit/a2d2af6d78eb809199c47379de8ee450f2773293))
* **ci:** env-repo-sync 默认 fail-safe，禁止无差别推进业务 tag ([#748](https://github.com/tomturing/hci-troubleshoot-platform/issues/748)) ([f1de6b4](https://github.com/tomturing/hci-troubleshoot-platform/commit/f1de6b41e6aa28039389de47f1aa3d683af59386))
* **ci:** Trivy 扫描非阻断并解耦晋级，修复验证环境跑旧镜像 ([#800](https://github.com/tomturing/hci-troubleshoot-platform/issues/800)) ([bbce775](https://github.com/tomturing/hci-troubleshoot-platform/commit/bbce77501fa552294bb297df6b3429abd6d5f9ac))
* **ci:** verify_values_file awk 剥除 YAML 行内注释防止晋级 false negative ([#744](https://github.com/tomturing/hci-troubleshoot-platform/issues/744)) ([105ac47](https://github.com/tomturing/hci-troubleshoot-platform/commit/105ac476917b5282dfbc3d1ed617fe2e6313b0f8))
* **ci:** 修复 docs-governance 对自动钉 digest PR 的豁免失效正则 bug ([#811](https://github.com/tomturing/hci-troubleshoot-platform/issues/811)) ([635a2f3](https://github.com/tomturing/hci-troubleshoot-platform/commit/635a2f3af0bbf4f5e7fe87564a009492126a8a29))
* **ci:** 修复 hci-sim 制品晋级反馈回路 [env:dev:sf][agent:codex] ([998db8b](https://github.com/tomturing/hci-troubleshoot-platform/commit/998db8b0274acdaa3a7b32505f1ee1c33c7ae3d0))
* **ci:** 修复 Trivy action 不完整摘要 ([#827](https://github.com/tomturing/hci-troubleshoot-platform/issues/827)) ([b366bbf](https://github.com/tomturing/hci-troubleshoot-platform/commit/b366bbfc6d925be68688cc43559532767cdfbcb1))
* **ci:** 切断 promotion 触发 hci-sim 重建反馈回路 ([#826](https://github.com/tomturing/hci-troubleshoot-platform/issues/826)) ([0935958](https://github.com/tomturing/hci-troubleshoot-platform/commit/0935958ac935037a485bdf31f63bd8a05756da16))
* **ci:** 按服务补偿未完成的镜像发布 ([#797](https://github.com/tomturing/hci-troubleshoot-platform/issues/797)) ([f10abf8](https://github.com/tomturing/hci-troubleshoot-platform/commit/f10abf89e48340e22e625dd0dfea5b46d332b25b))
* **ci:** 补齐缺失的环境服务镜像配置 ([#760](https://github.com/tomturing/hci-troubleshoot-platform/issues/760)) ([726632d](https://github.com/tomturing/hci-troubleshoot-platform/commit/726632d2a74f17cd9ceefe37010df152606dfe33))
* **ci:** 防止主干发布竞态导致镜像晋级丢失 ([#792](https://github.com/tomturing/hci-troubleshoot-platform/issues/792)) ([776de17](https://github.com/tomturing/hci-troubleshoot-platform/commit/776de17b1f1a2992b9f34a61ed1030b7bd2a6b57))
* **ci:** 防止缺失服务基线扩散重建 [env:dev:sf][agent:codex] ([d42794a](https://github.com/tomturing/hci-troubleshoot-platform/commit/d42794a51b99ab614bf87cf28151fe3bdcad79a9))
* **customer-ui:** 修复命令确认执行后未向 terminal-bridge 下发指令的问题 ([#861](https://github.com/tomturing/hci-troubleshoot-platform/issues/861)) ([8ff28f4](https://github.com/tomturing/hci-troubleshoot-platform/commit/8ff28f4e095814d18af76a9aec7436a53276d543))
* **database:** 修复主库和 hci-sim 库 P0/P1 schema 设计缺陷 ([#783](https://github.com/tomturing/hci-troubleshoot-platform/issues/783)) ([a562d5f](https://github.com/tomturing/hci-troubleshoot-platform/commit/a562d5f41c88f9a8572aef02a9f7cea87521112f))
* **deploy:** 钉入 hci-sim 不可变 digest 消除 GitOps 漂移校验失败 ([#801](https://github.com/tomturing/hci-troubleshoot-platform/issues/801)) ([ec0b62e](https://github.com/tomturing/hci-troubleshoot-platform/commit/ec0b62e28b47c0969f2333660baf478c0edd8266))
* **frontend/admin:** 解除排障探测命令非0退出码对仿真测试会话结果的污染 ([#869](https://github.com/tomturing/hci-troubleshoot-platform/issues/869)) ([3a00acf](https://github.com/tomturing/hci-troubleshoot-platform/commit/3a00acf4ac59476ca743af247f19c6a8d02fcaa9))
* harden hci-sim two-step end-to-end acceptance ([#710](https://github.com/tomturing/hci-troubleshoot-platform/issues/710)) ([529bac6](https://github.com/tomturing/hci-troubleshoot-platform/commit/529bac6963dddc05c78f54ef0549b399043adea5))
* hci-sim 晋级同步 staging ([#876](https://github.com/tomturing/hci-troubleshoot-platform/issues/876)) ([bdee8cd](https://github.com/tomturing/hci-troubleshoot-platform/commit/bdee8cd584174208d2444fb6f552f7d0b7038dc7))
* **hci-sim:** inject bootstrap password through secret refs ([#716](https://github.com/tomturing/hci-troubleshoot-platform/issues/716)) ([f7758ae](https://github.com/tomturing/hci-troubleshoot-platform/commit/f7758aeea811e25960ee3fc566574c066623dd14))
* **hci-sim:** order database migration hook dependencies ([#717](https://github.com/tomturing/hci-troubleshoot-platform/issues/717)) ([b11b8ec](https://github.com/tomturing/hci-troubleshoot-platform/commit/b11b8ec9fd18c9de4d2069aaac2364f147e91f9c))
* **hci-sim:** 修复 Bundle 发布状态与 KBD 删除入口 ([#848](https://github.com/tomturing/hci-troubleshoot-platform/issues/848)) ([01b885c](https://github.com/tomturing/hci-troubleshoot-platform/commit/01b885cd93976c29ec6f3d4121121d068a1d70e5))
* **hci-sim:** 对齐 OTel resource schema 防止启动崩溃 ([#823](https://github.com/tomturing/hci-troubleshoot-platform/issues/823)) ([8223c72](https://github.com/tomturing/hci-troubleshoot-platform/commit/8223c72930b217817f29e682bcc0f9c706f227b3))
* **hci-sim:** 暴露 Bundle 热回滚网关接口 ([#846](https://github.com/tomturing/hci-troubleshoot-platform/issues/846)) ([74f35db](https://github.com/tomturing/hci-troubleshoot-platform/commit/74f35db14cc31bba0106902addbc7c3010328132))
* **helm:** 修复 staging 离线诊断 Bearer 身份注入 ([#762](https://github.com/tomturing/hci-troubleshoot-platform/issues/762)) ([5ff929d](https://github.com/tomturing/hci-troubleshoot-platform/commit/5ff929d55bcb86523b1ca945e35a3a3d4415ed8a))
* **helm:** 修正离线诊断 Ingress 身份链 ([#763](https://github.com/tomturing/hci-troubleshoot-platform/issues/763)) ([dcd2da8](https://github.com/tomturing/hci-troubleshoot-platform/commit/dcd2da8cabda413a962f1ddd97804830afa42118))
* **helm:** 加固 hci-sim PreSync hook 避免 ArgoCD 死锁 ([#768](https://github.com/tomturing/hci-troubleshoot-platform/issues/768)) ([d9f0bfa](https://github.com/tomturing/hci-troubleshoot-platform/commit/d9f0bfaba3535e5d7d664e2d87977da1596e9afb))
* **k3s:** 统一诊断服务镜像与凭据 Secret ([#761](https://github.com/tomturing/hci-troubleshoot-platform/issues/761)) ([6366707](https://github.com/tomturing/hci-troubleshoot-platform/commit/63667071db9258dbbc429643f0dbd217359771c8))
* kb-service Catalog 基线持久化并修复 shared 依赖版本漂移导致的 KBD 23821 stale ([#754](https://github.com/tomturing/hci-troubleshoot-platform/issues/754)) ([961e715](https://github.com/tomturing/hci-troubleshoot-platform/commit/961e7154b1790c1391b0b4138b5e56ee2d26451e))
* **kb-service:** 修正 Catalog 路由前缀以匹配 api-gateway 代理转发 ([#738](https://github.com/tomturing/hci-troubleshoot-platform/issues/738)) ([12bfd70](https://github.com/tomturing/hci-troubleshoot-platform/commit/12bfd700bfe92ec04dd5ae35e490cd98176323e5))
* **kbd:** distinguish skipped vision for image-less cases ([#709](https://github.com/tomturing/hci-troubleshoot-platform/issues/709)) ([ec5e271](https://github.com/tomturing/hci-troubleshoot-platform/commit/ec5e271ea15ae967fa62150ee2b101a203b69e37))
* **kbd:** make pipeline logs operator-friendly ([#721](https://github.com/tomturing/hci-troubleshoot-platform/issues/721)) ([2898b11](https://github.com/tomturing/hci-troubleshoot-platform/commit/2898b1186beafe63c0feb0a13ebb0bed10d0aba1))
* **kbd:** prevent misleading log colors and vision skip text ([#724](https://github.com/tomturing/hci-troubleshoot-platform/issues/724)) ([d80e268](https://github.com/tomturing/hci-troubleshoot-platform/commit/d80e268d44a1a53b3af75d174af7cab48c99080c))
* **kbd:** 优化重做阶段依赖计划 ([#719](https://github.com/tomturing/hci-troubleshoot-platform/issues/719)) ([e1af831](https://github.com/tomturing/hci-troubleshoot-platform/commit/e1af831cb20e9a7667030c51a6dc9deadda9cb5a))
* **kbd:** 修复信号抽取 Prompt 占位符 ([#771](https://github.com/tomturing/hci-troubleshoot-platform/issues/771)) ([d14e8f5](https://github.com/tomturing/hci-troubleshoot-platform/commit/d14e8f5c08885a29d4bca906d2c903769631400a))
* **kbd:** 固化 KBD 23821 scope/matcher 修复、增强诊断报告，并附带 CI Atlas 与 schema 对齐修复 ([#746](https://github.com/tomturing/hci-troubleshoot-platform/issues/746)) ([c66222d](https://github.com/tomturing/hci-troubleshoot-platform/commit/c66222d34ecf78b304b33fcb9636bea37ae68e3f))
* **kb:** 补充信号Schema中produces产出变量alias定义并修复保存校验 ([#862](https://github.com/tomturing/hci-troubleshoot-platform/issues/862)) ([365ff4f](https://github.com/tomturing/hci-troubleshoot-platform/commit/365ff4fb839b27fa14b5f9927b5e5e7e3e21bc91))
* make hci-sim bridge routing portable and explicit ([#711](https://github.com/tomturing/hci-troubleshoot-platform/issues/711)) ([dea4294](https://github.com/tomturing/hci-troubleshoot-platform/commit/dea42946744f5ed745fdcf0045eeec3efdbffd3a))
* **nginx:** 修复 staging API 上游 DNS 解析 ([#764](https://github.com/tomturing/hci-troubleshoot-platform/issues/764)) ([ea6bf09](https://github.com/tomturing/hci-troubleshoot-platform/commit/ea6bf092a36ea4fa4728c422581a87c53bb59e61))
* prod 环境纳入 db-migrate 镜像自动同步（受控发布路径） ([#752](https://github.com/tomturing/hci-troubleshoot-platform/issues/752)) ([7ad5644](https://github.com/tomturing/hci-troubleshoot-platform/commit/7ad564421c9694fe579f46dd114db6372e22337c))
* **qfk:** 支持只读探针非零退出作为否定证据(nonzero_exit_as_negative) ([#863](https://github.com/tomturing/hci-troubleshoot-platform/issues/863)) ([227c9ca](https://github.com/tomturing/hci-troubleshoot-platform/commit/227c9ca769e9ac863f17454e0f148d5aeeca7c8d))
* **schema:** 在 signal.v2 match 结构中补充 metric 属性定义 ([#745](https://github.com/tomturing/hci-troubleshoot-platform/issues/745)) ([0158043](https://github.com/tomturing/hci-troubleshoot-platform/commit/0158043113467aef5121417b8c37df83ed9e1d37))
* **shared:** 为 vtpdaemon 日志源补齐 delta/trend predicate 根治 KBD23821 第2步 BLOCKED ([#769](https://github.com/tomturing/hci-troubleshoot-platform/issues/769)) ([dcc0b24](https://github.com/tomturing/hci-troubleshoot-platform/commit/dcc0b24c0569f8cc0e6a57ac0f06388941876867))
* **sim:** 修复 KBD 23821 仿真路由配置与 S1 阶段上下文兜底 ([#743](https://github.com/tomturing/hci-troubleshoot-platform/issues/743)) ([c5dfca3](https://github.com/tomturing/hci-troubleshoot-platform/commit/c5dfca354e135f405dfa14522e0a86df398ad1f4))
* **terminal-bridge:** render tempo networkpolicy selector ([#714](https://github.com/tomturing/hci-troubleshoot-platform/issues/714)) ([4480ddb](https://github.com/tomturing/hci-troubleshoot-platform/commit/4480ddb788d639333bb44ff5ffc58194c7481e83))
* 优化 KBD 分类与识图 LLM 超时配置 ([#756](https://github.com/tomturing/hci-troubleshoot-platform/issues/756)) ([be409ff](https://github.com/tomturing/hci-troubleshoot-platform/commit/be409ffb27a2763306da9ed498a6b2bd36078655))
* 修复 Bundle 工厂 Synthetic 场景变量编译失败 ([#828](https://github.com/tomturing/hci-troubleshoot-platform/issues/828)) ([5b81053](https://github.com/tomturing/hci-troubleshoot-platform/commit/5b810538224412dbce79674dd12c6bf49c9c8981))
* 修复 dev 环境离线诊断缺失 Bearer Token 导致 401 ([#837](https://github.com/tomturing/hci-troubleshoot-platform/issues/837)) ([a4abada](https://github.com/tomturing/hci-troubleshoot-platform/commit/a4abadaa02df29eff3bd75fc5b3c8a1617633858))
* 修复 KBD 23821 仿真 delta matcher 阻塞并补齐 fixture 路由 ([#749](https://github.com/tomturing/hci-troubleshoot-platform/issues/749)) ([95ae093](https://github.com/tomturing/hci-troubleshoot-platform/commit/95ae0934976655f76de52590a4ac58f0d77a35e9))
* 修复 KBD 管理页关键字输入无法换行 ([#787](https://github.com/tomturing/hci-troubleshoot-platform/issues/787)) ([cc55ed2](https://github.com/tomturing/hci-troubleshoot-platform/commit/cc55ed2c9d4271394ab2288844e3192b3decc6ce))
* 修复 KBD 结构语义转换并完成历史数据受控回灌 ([#784](https://github.com/tomturing/hci-troubleshoot-platform/issues/784)) ([16d3276](https://github.com/tomturing/hci-troubleshoot-platform/commit/16d3276eced3a7861f5d26eee260951a120f5353))
* 修复 KBD23821 日志仿真路由 ([#776](https://github.com/tomturing/hci-troubleshoot-platform/issues/776)) ([485b25f](https://github.com/tomturing/hci-troubleshoot-platform/commit/485b25f8566084968a5395b8fafa0d6ff525611a))
* 修复产出变量名输入框失焦 ([#808](https://github.com/tomturing/hci-troubleshoot-platform/issues/808)) ([240772b](https://github.com/tomturing/hci-troubleshoot-platform/commit/240772b6ba8b9d1394b8bcfa67d812aaa90a1f07))
* 修复多KBD部分结论丢失命中案例 ([#859](https://github.com/tomturing/hci-troubleshoot-platform/issues/859)) ([fb4671c](https://github.com/tomturing/hci-troubleshoot-platform/commit/fb4671caf7870a35f13202b8c013633780fd4e09))
* 修复离线诊断在非安全上下文 crypto.randomUUID 不可用报错 ([#847](https://github.com/tomturing/hci-troubleshoot-platform/issues/847)) ([9ee525f](https://github.com/tomturing/hci-troubleshoot-platform/commit/9ee525f33bd43e7faadf2526c0030d976ed5e71e))
* 修正 Customer UI 和 Admin UI 的 terminal-bridge 架构设计 ([#860](https://github.com/tomturing/hci-troubleshoot-platform/issues/860)) ([e6d61e5](https://github.com/tomturing/hci-troubleshoot-platform/commit/e6d61e5946bef2c4db1172a2e5173483a0cbc4de))
* 修正 QFK delta matcher AI 通道豁免取错 filter 源字段 ([#750](https://github.com/tomturing/hci-troubleshoot-platform/issues/750)) ([802cfd3](https://github.com/tomturing/hci-troubleshoot-platform/commit/802cfd3da1f23768267cfe5a1e1432cf8aeaa844))
* 加固诊断链路可观测性与质量门禁 ([#782](https://github.com/tomturing/hci-troubleshoot-platform/issues/782)) ([8926ba9](https://github.com/tomturing/hci-troubleshoot-platform/commit/8926ba93659df6181fc5c2b7b20df54a52d411bc))
* 复用 Registry 返回的 Scenario 主键 ([#844](https://github.com/tomturing/hci-troubleshoot-platform/issues/844)) ([b883491](https://github.com/tomturing/hci-troubleshoot-platform/commit/b8834912c6eaec791636e5dcb4cd4ddf78c8878a))
* 对齐 [#755](https://github.com/tomturing/hci-troubleshoot-platform/issues/755) 校验器驱动门禁，修复 KBD 23821 仿真阻塞 ([#757](https://github.com/tomturing/hci-troubleshoot-platform/issues/757)) ([6fabb47](https://github.com/tomturing/hci-troubleshoot-platform/commit/6fabb477f8eb8557c5305ba937328831240b0b6d))
* 将 hci-sim 自动晋级 PR 纳入可信来源 ([#842](https://github.com/tomturing/hci-troubleshoot-platform/issues/842)) ([30d85d4](https://github.com/tomturing/hci-troubleshoot-platform/commit/30d85d48137f9b06c22dc5a23ee263725b854c25))
* 开放期望判断结果并修正KBD23821 ([#773](https://github.com/tomturing/hci-troubleshoot-platform/issues/773)) ([8e7f110](https://github.com/tomturing/hci-troubleshoot-platform/commit/8e7f110daba4cff94ad4359d283d457407031a10))
* 构建复用激活 Bundle 的冻结身份 ([#840](https://github.com/tomturing/hci-troubleshoot-platform/issues/840)) ([55cbbb0](https://github.com/tomturing/hci-troubleshoot-platform/commit/55cbbb06e4b469d8bbc447564e32ff32537d1192))
* 清除 KbdReviewView 中 crypto.randomUUID 残留，统一使用 generateUUID ([#852](https://github.com/tomturing/hci-troubleshoot-platform/issues/852)) ([5e01b49](https://github.com/tomturing/hci-troubleshoot-platform/commit/5e01b49ccdfa59e6efaf7e490741cdfcbe6701d0))
* 渲染 KBD 派生输出场景变量 ([#838](https://github.com/tomturing/hci-troubleshoot-platform/issues/838)) ([8f41098](https://github.com/tomturing/hci-troubleshoot-platform/commit/8f41098f492935555ecf1fe430dc04808f35c02d))
* 简化期望字段界面文案 ([#775](https://github.com/tomturing/hci-troubleshoot-platform/issues/775)) ([64645bf](https://github.com/tomturing/hci-troubleshoot-platform/commit/64645bff4f66c6b1d2764742daa5c72c1b25e439))
* 统一S0以上都不是的症状补充交互 ([#778](https://github.com/tomturing/hci-troubleshoot-platform/issues/778)) ([97577b2](https://github.com/tomturing/hci-troubleshoot-platform/commit/97577b280acd3467a1daebb0fa4620e04c497d14))
* 统一运行时 Catalog 热加载路径 ([#772](https://github.com/tomturing/hci-troubleshoot-platform/issues/772)) ([6398b88](https://github.com/tomturing/hci-troubleshoot-platform/commit/6398b88008927f9af151ce3547dd9478a3b17af4))
* 解耦 KBD 变量声明与 Synthetic 绑定 ([#872](https://github.com/tomturing/hci-troubleshoot-platform/issues/872)) ([d5c57a6](https://github.com/tomturing/hci-troubleshoot-platform/commit/d5c57a650dac6d6293c866b0100a0002a2e9c0a2))
* 让 hci-sim 迁移变更可靠触发同步 ([#832](https://github.com/tomturing/hci-troubleshoot-platform/issues/832)) ([50a0b53](https://github.com/tomturing/hci-troubleshoot-platform/commit/50a0b537592fff2c9a2e4a5fbbf8b266084cccbd))
* 迁移旧 bot 晋级候选到可信 PR ([#843](https://github.com/tomturing/hci-troubleshoot-platform/issues/843)) ([1315c60](https://github.com/tomturing/hci-troubleshoot-platform/commit/1315c60cc282569d98ca8a934764ff0823a12e24))


### ♻️ 代码重构

* **db:** 清理主库 agent_test_* 孤儿表（hci-sim 迁移遗留） ([#747](https://github.com/tomturing/hci-troubleshoot-platform/issues/747)) ([e444a40](https://github.com/tomturing/hci-troubleshoot-platform/commit/e444a401e0fde0f5632d3edba58365bd8f1f5c1c))
* KBD 契约门禁——校验器驱动最优解（消除双重校验 REDUNDANCY-1 和指标过计数 BUG-2） ([#755](https://github.com/tomturing/hci-troubleshoot-platform/issues/755)) ([28c8ffb](https://github.com/tomturing/hci-troubleshoot-platform/commit/28c8ffbefdea272011a185b46fd788ae81adb70d))


### 📝 文档

* 修订 hci_sim/README 只保留全量现行内容，修正事实错误 ([#767](https://github.com/tomturing/hci-troubleshoot-platform/issues/767)) ([8ceea33](https://github.com/tomturing/hci-troubleshoot-platform/commit/8ceea332805b62a67dd88981d57fea3eaa47d59a))
* 将 hci-sim 文档按规范归并至子模块目录 ([#766](https://github.com/tomturing/hci-troubleshoot-platform/issues/766)) ([9c61272](https://github.com/tomturing/hci-troubleshoot-platform/commit/9c6127240d747a560a1fd1a77f75ca0b8cf09799))
* 归档 hci-sim 能力缺口对抗性审查与仿真环境构造流程全景 ([#781](https://github.com/tomturing/hci-troubleshoot-platform/issues/781)) ([cd2c010](https://github.com/tomturing/hci-troubleshoot-platform/commit/cd2c010b7cca8147bd9908efaaf8b9e56f1a0365))
* 按文档管理规范执行目录结构归一与密钥脱敏 ([#777](https://github.com/tomturing/hci-troubleshoot-platform/issues/777)) ([41fae0c](https://github.com/tomturing/hci-troubleshoot-platform/commit/41fae0c85763c9037c1b8530de19b520c4effba1))
* 文档腐化治理 ([#770](https://github.com/tomturing/hci-troubleshoot-platform/issues/770)) ([67baf1f](https://github.com/tomturing/hci-troubleshoot-platform/commit/67baf1f518a7e08506b83b49fa24f1ce1eaf8915))
* 脱敏历史事件文档明文 token 并补部署管理规范变更历史节 ([#780](https://github.com/tomturing/hci-troubleshoot-platform/issues/780)) ([ee4016b](https://github.com/tomturing/hci-troubleshoot-platform/commit/ee4016beabb7b31f4fd37ba352154ee5d8da973d))
* 补充环节细化、规模化分析与Bundle工厂双模式文档 ([#786](https://github.com/tomturing/hci-troubleshoot-platform/issues/786)) ([180a920](https://github.com/tomturing/hci-troubleshoot-platform/commit/180a920de1834cf74ed6cbb9e288a9d9ac3e78b0))

## [2.23.0](https://github.com/tomturing/hci-troubleshoot-platform/compare/v2.22.0...v2.23.0) (2026-08-06)


### ✨ 新功能

* **hci-sim:** C3 两步人工验收闭环 ([#699](https://github.com/tomturing/hci-troubleshoot-platform/issues/699)) ([1954f0a](https://github.com/tomturing/hci-troubleshoot-platform/commit/1954f0a0f97c7f0be811f78b17b924a743c096f7))
* **kbd:** replace wizard with cli and overhaul docs ([#693](https://github.com/tomturing/hci-troubleshoot-platform/issues/693)) ([d52aaba](https://github.com/tomturing/hci-troubleshoot-platform/commit/d52aabaea328938cdc21cf3953405b18b06d2dd6))
* 完成 hci-sim C2 Artifact Registry 安全边界 ([#690](https://github.com/tomturing/hci-troubleshoot-platform/issues/690)) ([bc8fa20](https://github.com/tomturing/hci-troubleshoot-platform/commit/bc8fa2086855e1a9a764fe4f33a47a6f0947eabc))
* 完成 hci-sim 阶段A和B安全运行时 ([#682](https://github.com/tomturing/hci-troubleshoot-platform/issues/682)) ([721419f](https://github.com/tomturing/hci-troubleshoot-platform/commit/721419f39df848c5a1d41dc550c913d376424bf2))
* 完成 hci-sim 阶段C到E控制面基础 ([#687](https://github.com/tomturing/hci-troubleshoot-platform/issues/687)) ([bcc131f](https://github.com/tomturing/hci-troubleshoot-platform/commit/bcc131f273a986ba1fa42a4e63ac228f7825a0bd))
* 接入 hci-sim 权威KBD解析与全量验证 ([#688](https://github.com/tomturing/hci-troubleshoot-platform/issues/688)) ([22b6943](https://github.com/tomturing/hci-troubleshoot-platform/commit/22b69436a6f23fcc7a1c6f113c0ca3a974320108))
* 统一 KBD 分类识图与专家审核版本入库 ([#691](https://github.com/tomturing/hci-troubleshoot-platform/issues/691)) ([c29b4cb](https://github.com/tomturing/hci-troubleshoot-platform/commit/c29b4cb9fff9b9a345d88f2b8d123f2bc63a03cc))


### 🐛 Bug 修复

* **kbd:** 修复未识别图片占位符从正文及章节字段中擦除的问题 ([#683](https://github.com/tomturing/hci-troubleshoot-platform/issues/683)) ([a551d45](https://github.com/tomturing/hci-troubleshoot-platform/commit/a551d455ad390befb8e352878038ff02d3e7953b))
* **kbd:** 收敛管道连接、DNS 与健康探针契约 ([#689](https://github.com/tomturing/hci-troubleshoot-platform/issues/689)) ([c509ebc](https://github.com/tomturing/hci-troubleshoot-platform/commit/c509ebc4905c4a9ac46e3014ddd3da54826782c6))
* 统一 KBD LLM 操作结果提示为手动关闭 ([#696](https://github.com/tomturing/hci-troubleshoot-platform/issues/696)) ([7726261](https://github.com/tomturing/hci-troubleshoot-platform/commit/772626182416712bb83b1652fc15fc82637b5e9b))
* 统一关键信号校验错误为可定位提示 ([#698](https://github.com/tomturing/hci-troubleshoot-platform/issues/698)) ([6addcf3](https://github.com/tomturing/hci-troubleshoot-platform/commit/6addcf341b9f31e2ffe2048b507cb2a38911e82e))

## [2.22.0](https://github.com/tomturing/hci-troubleshoot-platform/compare/v2.21.0...v2.22.0) (2026-08-05)


### ✨ 新功能

* **kbd:** 精准定位专家待办并预览 HCI 执行命令 ([#663](https://github.com/tomturing/hci-troubleshoot-platform/issues/663)) ([e063ac7](https://github.com/tomturing/hci-troubleshoot-platform/commit/e063ac7797c544590e1c697fce41f9376dc54ad3))
* **kbd:** 统一关键信号两步处理交互 ([#679](https://github.com/tomturing/hci-troubleshoot-platform/issues/679)) ([35d4545](https://github.com/tomturing/hci-troubleshoot-platform/commit/35d45454c50409e18b8d86a71ce1ac4401b52fb7))
* **kbd:** 统一关键信号过滤取值与输出契约 ([#677](https://github.com/tomturing/hci-troubleshoot-platform/issues/677)) ([38f48a8](https://github.com/tomturing/hci-troubleshoot-platform/commit/38f48a864efb94f6a0403aeb6317e94a49f3b7ec))


### 🐛 Bug 修复

* **admin:** 修正 KBD 操作列按钮裁切 ([#681](https://github.com/tomturing/hci-troubleshoot-platform/issues/681)) ([fba478a](https://github.com/tomturing/hci-troubleshoot-platform/commit/fba478aee4a5450b4d3d926f5af931e32c7e1b54))
* **admin:** 统一关键信号入口文案 ([#667](https://github.com/tomturing/hci-troubleshoot-platform/issues/667)) ([525659d](https://github.com/tomturing/hci-troubleshoot-platform/commit/525659d218bc25e5931974c673c64ccf65390687))
* **admin:** 调整 QFK 信号字段顺序 ([#680](https://github.com/tomturing/hci-troubleshoot-platform/issues/680)) ([3a713a6](https://github.com/tomturing/hci-troubleshoot-platform/commit/3a713a671083301a258f3fc70ae16824a96aff0a))
* **conversation:** 补齐 CDD Scope 环境上下文 ([#660](https://github.com/tomturing/hci-troubleshoot-platform/issues/660)) ([ff4beee](https://github.com/tomturing/hci-troubleshoot-platform/commit/ff4beeed19c0c958dca95fc6e4d17d9dd4a48cbe))
* **kbd:** Candidate 三态门禁与批量自查闭环 ([#669](https://github.com/tomturing/hci-troubleshoot-platform/issues/669)) ([a6d1456](https://github.com/tomturing/hci-troubleshoot-platform/commit/a6d1456d437fdce9b4bc4d9f479e66638425e695))
* **kbd:** 修复专家恢复信号保存阻断 ([#671](https://github.com/tomturing/hci-troubleshoot-platform/issues/671)) ([a461475](https://github.com/tomturing/hci-troubleshoot-platform/commit/a461475b95abfe6224c7bd65e9dbec33af31b74d))
* **kbd:** 修复抽取反馈统计与版本配对 ([#666](https://github.com/tomturing/hci-troubleshoot-platform/issues/666)) ([4f5ed84](https://github.com/tomturing/hci-troubleshoot-platform/commit/4f5ed843c26b182570673a927c210721dd15f77a))
* **kbd:** 修复文本取值与超时默认值 ([#664](https://github.com/tomturing/hci-troubleshoot-platform/issues/664)) ([715882f](https://github.com/tomturing/hci-troubleshoot-platform/commit/715882f2a1a33dfa8cec15b0a60f037124b00f76))
* **kbd:** 同步 qfk_system 抽取提示词 ([#665](https://github.com/tomturing/hci-troubleshoot-platform/issues/665)) ([ba737a0](https://github.com/tomturing/hci-troubleshoot-platform/commit/ba737a03a279b7ffc10fe48f8796d544d1ec730e))
* **kbd:** 对齐人工复核标签与发布状态 ([#672](https://github.com/tomturing/hci-troubleshoot-platform/issues/672)) ([cbd8710](https://github.com/tomturing/hci-troubleshoot-platform/commit/cbd871059c3fd6c1e514790a3c757655de59cd30))
* **kbd:** 拒绝处置动作关键信号 [env:dev:sf][agent:codex] ([#668](https://github.com/tomturing/hci-troubleshoot-platform/issues/668)) ([ec231f1](https://github.com/tomturing/hci-troubleshoot-platform/commit/ec231f1bc43544005db7fc48aa7b1760a7036e52))
* **kbd:** 收敛 QFK 取值并支持完整输出 AI 提取 ([#676](https://github.com/tomturing/hci-troubleshoot-platform/issues/676)) ([055b32a](https://github.com/tomturing/hci-troubleshoot-platform/commit/055b32a01e1364c761e104295429611afbd79e50))
* **kbd:** 收敛人工复核标签三态事实 ([#675](https://github.com/tomturing/hci-troubleshoot-platform/issues/675)) ([73e3f99](https://github.com/tomturing/hci-troubleshoot-platform/commit/73e3f998e6666a7a44e177b5c4232182cf7af5d1))
* **kbd:** 收敛图片来源门禁 ([#674](https://github.com/tomturing/hci-troubleshoot-platform/issues/674)) ([b0301e5](https://github.com/tomturing/hci-troubleshoot-platform/commit/b0301e5bc97a20d05741c2e6fa52e29960e24745))
* **kbd:** 隔离关键信号截图输入边界 ([#673](https://github.com/tomturing/hci-troubleshoot-platform/issues/673)) ([a53ccbd](https://github.com/tomturing/hci-troubleshoot-platform/commit/a53ccbd947b9f87dd5be887042d1cea585b1eb83))
* 收口KBD截图Evidence展示与单图确认 ([#659](https://github.com/tomturing/hci-troubleshoot-platform/issues/659)) ([4541525](https://github.com/tomturing/hci-troubleshoot-platform/commit/4541525566c86f04d41a9202a0243945be864121))

## [2.21.0](https://github.com/tomturing/hci-troubleshoot-platform/compare/v2.20.0...v2.21.0) (2026-07-31)


### ✨ 新功能

* **qfk:** 统一声明式取值与匹配模式 ([#654](https://github.com/tomturing/hci-troubleshoot-platform/issues/654)) ([1110ba6](https://github.com/tomturing/hci-troubleshoot-platform/commit/1110ba6fc4fa45e70806fbda3e335cadc38d9c4d))
* unify KBD pipeline signal production and audit ([#644](https://github.com/tomturing/hci-troubleshoot-platform/issues/644)) ([d5d7887](https://github.com/tomturing/hci-troubleshoot-platform/commit/d5d78874648e264e29253ed49c17b5def2af322c))
* 完善KBD截图证据与可执行诊断契约 ([#641](https://github.com/tomturing/hci-troubleshoot-platform/issues/641)) ([5076c65](https://github.com/tomturing/hci-troubleshoot-platform/commit/5076c65aff2cb9d5840f6424a9bd1031632d153b))
* 实现 hci-sim 并跑通 KBD 27123 端到端 ([#645](https://github.com/tomturing/hci-troubleshoot-platform/issues/645)) ([f281778](https://github.com/tomturing/hci-troubleshoot-platform/commit/f2817781d8575aab00f364d32d7ea945b732c95c))
* 落地 hci-sim P0 Spike 模拟运行时与 terminal_bridge sim-ssh 接入点 ([#652](https://github.com/tomturing/hci-troubleshoot-platform/issues/652)) ([10f6ff9](https://github.com/tomturing/hci-troubleshoot-platform/commit/10f6ff93a371b2e88ef78b82f5b1174f5c6d1ed1))


### 🐛 Bug 修复

* **kbd:** 转义信号 Prompt JSON 示例 ([#657](https://github.com/tomturing/hci-troubleshoot-platform/issues/657)) ([9beb96e](https://github.com/tomturing/hci-troubleshoot-platform/commit/9beb96e3a235909d66c67803f6e99c0868c49472))
* 对齐 KBD Matcher 与 Extract 抽取契约 ([#658](https://github.com/tomturing/hci-troubleshoot-platform/issues/658)) ([7f636f1](https://github.com/tomturing/hci-troubleshoot-platform/commit/7f636f1062d6735a074ba3887ca55e6c9ea5f373))
* 收口 KBD 重抽取与任务截图语义 ([#656](https://github.com/tomturing/hci-troubleshoot-platform/issues/656)) ([233648e](https://github.com/tomturing/hci-troubleshoot-platform/commit/233648e603dc5156b976df179090ff8fc1a334b4))


### 📝 文档

* 归档HCI双轨与hci-sim运行时设计 ([#643](https://github.com/tomturing/hci-troubleshoot-platform/issues/643)) ([633b539](https://github.com/tomturing/hci-troubleshoot-platform/commit/633b53918952670279cd9f1371dbc07e27310e0b))

## [2.20.0](https://github.com/tomturing/hci-troubleshoot-platform/compare/v2.19.0...v2.20.0) (2026-07-29)


### ✨ 新功能

* **admin:** QKV 关键字×分类基线软校验与决策文档归档 ([#606](https://github.com/tomturing/hci-troubleshoot-platform/issues/606)) ([aa77293](https://github.com/tomturing/hci-troubleshoot-platform/commit/aa7729366485f21e6beec6c84c8ac56267d65879))
* **docker:** docker-compose 新增 db-migrate 服务实现声明式数据库迁移自动化 ([#569](https://github.com/tomturing/hci-troubleshoot-platform/issues/569)) ([dcc997d](https://github.com/tomturing/hci-troubleshoot-platform/commit/dcc997df1338db2e630c8ce59c117c968b28c28d))
* **kbd:** Tab 分类展示、置信度筛选、排查步骤解析修复、Vision 超时重试 ([#596](https://github.com/tomturing/hci-troubleshoot-platform/issues/596)) ([db12c91](https://github.com/tomturing/hci-troubleshoot-platform/commit/db12c918ccfb82f1f9a0d91d4db7d6c3f48001d5))
* **kbd:** 关键信号抽取链路升级 v2 并彻底下线 v1 [skip docs] ([#603](https://github.com/tomturing/hci-troubleshoot-platform/issues/603)) ([2136b1b](https://github.com/tomturing/hci-troubleshoot-platform/commit/2136b1b6ddaf01dc08143087cd1025d1a5b4cf30))
* **kbd:** 表格排序、状态筛选、分类显示、退回草稿功能 ([#600](https://github.com/tomturing/hci-troubleshoot-platform/issues/600)) ([76b6460](https://github.com/tomturing/hci-troubleshoot-platform/commit/76b646065aac520a545ae89d58fcfc0b1a3e15b9))
* **qfk:** 重构后端信号字段规范，统一共有字段和特有字段 ([#598](https://github.com/tomturing/hci-troubleshoot-platform/issues/598)) ([35d17ad](https://github.com/tomturing/hci-troubleshoot-platform/commit/35d17ad87a3714bd85578d0cbf9a811ac53b9e02))
* **signal:** 关键信号数据模型 v2 契约完善 + 前端原生对象化 ([#601](https://github.com/tomturing/hci-troubleshoot-platform/issues/601)) ([1bc77f2](https://github.com/tomturing/hci-troubleshoot-platform/commit/1bc77f24aa857725e96bb240a1bf9096bd5bd162))
* **ssh:** optimize ssh login username default and append password suffix ([#560](https://github.com/tomturing/hci-troubleshoot-platform/issues/560)) ([b05924f](https://github.com/tomturing/hci-troubleshoot-platform/commit/b05924f13795b72c91ca0e2357856d3434c51198))
* **terminal_bridge:** 完整实现 exec 命令日志回采能力 ([#589](https://github.com/tomturing/hci-troubleshoot-platform/issues/589)) ([9dfd669](https://github.com/tomturing/hci-troubleshoot-platform/commit/9dfd6690de4c790bc66b3e3faaabeb67eea60f2a))
* **terminal_bridge:** 完整实现可观测性与日志回采增强 ([#577](https://github.com/tomturing/hci-troubleshoot-platform/issues/577)) ([37ce561](https://github.com/tomturing/hci-troubleshoot-platform/commit/37ce5619e5fe1c59565abc29d2395475d31840b7))
* **terminal_bridge:** 结构化日志回采 + 端到端 trace_id + QFK 终端失败哨兵 ([#576](https://github.com/tomturing/hci-troubleshoot-platform/issues/576)) ([1bad2b1](https://github.com/tomturing/hci-troubleshoot-platform/commit/1bad2b106d78a790cc94bde8ad6d54c85fd9ba0a))
* **tools:** QKV/QFK 工具注册与可视化编辑器 ([#563](https://github.com/tomturing/hci-troubleshoot-platform/issues/563)) ([e3b2dd5](https://github.com/tomturing/hci-troubleshoot-platform/commit/e3b2dd545c71e2c23ebd5ca5690ced68dbb84160))
* **tools:** 统一工具命名为 snake_case 并精简低频工具集 ([#566](https://github.com/tomturing/hci-troubleshoot-platform/issues/566)) ([b3da3e4](https://github.com/tomturing/hci-troubleshoot-platform/commit/b3da3e47c2441810d99cbfd5aa41cd436dd328db))
* 完成 Terminal Bridge P0 端到端可观测性改造 ([#632](https://github.com/tomturing/hci-troubleshoot-platform/issues/632)) ([818959d](https://github.com/tomturing/hci-troubleshoot-platform/commit/818959d04f38ea45f5322de733ad5b433c52328b))


### 🐛 Bug 修复

* **admin-ui:** 修复 QFK 产出变量切换灰屏并优化字段布局 ([#625](https://github.com/tomturing/hci-troubleshoot-platform/issues/625)) ([f9d96ee](https://github.com/tomturing/hci-troubleshoot-platform/commit/f9d96eeace2652c7f11c1f04e010ccec5b3b0615))
* **admin-ui:** 支持多信号历史管道分步修复 [env:dev:sf][agent:codex] ([#627](https://github.com/tomturing/hci-troubleshoot-platform/issues/627)) ([4c10946](https://github.com/tomturing/hci-troubleshoot-platform/commit/4c10946e6d090ddb7ec8e0db39dbbdd346c681f6))
* **agent:** KBD 诊断引擎安全与顺序修复（写操作门禁 + 确认分支遍历全部信号） ([#574](https://github.com/tomturing/hci-troubleshoot-platform/issues/574)) ([aae9a6e](https://github.com/tomturing/hci-troubleshoot-platform/commit/aae9a6ea1e7f2e6161ecd1ddf13f34c700379c22))
* **agent:** KBD 诊断引擎透传 case_id 到 QFK 执行链路（补齐 PR [#583](https://github.com/tomturing/hci-troubleshoot-platform/issues/583) 遗漏） ([#585](https://github.com/tomturing/hci-troubleshoot-platform/issues/585)) ([40fa3b6](https://github.com/tomturing/hci-troubleshoot-platform/commit/40fa3b634f75710ff9464a1034f239fefa34159c))
* **agent:** S0 分类驱动 KBD 证据诊断闭环 ([#621](https://github.com/tomturing/hci-troubleshoot-platform/issues/621)) ([4e1d247](https://github.com/tomturing/hci-troubleshoot-platform/commit/4e1d24746112f8ec82c5f3cb7e285f043cfbff98))
* **agent:** 将 htp 诊断路径 5 处硬编码 Prompt 统一数据库化接入 prompt 管理 ([#571](https://github.com/tomturing/hci-troubleshoot-platform/issues/571)) ([8450f23](https://github.com/tomturing/hci-troubleshoot-platform/commit/8450f2381a105b79ef7bc08014eb23f618d3dd49))
* **agent:** 注册全局 BridgeRelayExecutor 修复 QFK 诊断误报 ([#572](https://github.com/tomturing/hci-troubleshoot-platform/issues/572)) ([5d7acaa](https://github.com/tomturing/hci-troubleshoot-platform/commit/5d7acaaa22279bd09e4d8214ef54b26c30bee174))
* **agent:** 诊断报告强制使用关键信号确认，杜绝直接下结论 ([#570](https://github.com/tomturing/hci-troubleshoot-platform/issues/570)) ([e1fb01e](https://github.com/tomturing/hci-troubleshoot-platform/commit/e1fb01ed8ebabcc2e90fa4caaecee98063ff119e))
* **argocd:** remove redundant directory.recurse=false from argocd-rbac app ([#565](https://github.com/tomturing/hci-troubleshoot-platform/issues/565)) ([8d5c4e0](https://github.com/tomturing/hci-troubleshoot-platform/commit/8d5c4e082bf88a9c843165db4713d66c7e7d14bc))
* **ci:** gh pr create 兼容旧版 gh，去掉不支持的 --json 参数 ([#580](https://github.com/tomturing/hci-troubleshoot-platform/issues/580)) ([ace1cae](https://github.com/tomturing/hci-troubleshoot-platform/commit/ace1cae1a029f99f710627ba662ec27d825aa980))
* **ci:** 改用 PR 方式回写 terminal_bridge.exe（遵守 main 分支保护） ([#579](https://github.com/tomturing/hci-troubleshoot-platform/issues/579)) ([94ec3f3](https://github.com/tomturing/hci-troubleshoot-platform/commit/94ec3f3a6d678a3c5ae552c7773b32946cc0281c))
* **custom-ui:** 修复诊断「先报告后诊断」渲染顺序（工单 Q2026071923606） ([#575](https://github.com/tomturing/hci-troubleshoot-platform/issues/575)) ([7ccb941](https://github.com/tomturing/hci-troubleshoot-platform/commit/7ccb9419de985fb42aa477bf30e1dad3ef5b8bb9))
* **db:** 修复 db-seed 种子 SQL dollar-quote 闭定界符漏逗号导致 ArgoCD Hook 失败 ([#614](https://github.com/tomturing/hci-troubleshoot-platform/issues/614)) ([44c41fa](https://github.com/tomturing/hci-troubleshoot-platform/commit/44c41faade3c60a9f18201b1f8cc5e501dcb8bab))
* **db:** 修复 kbd_extract_signals_v1 Prompt 模板花括号转义错误 ([#558](https://github.com/tomturing/hci-troubleshoot-platform/issues/558)) ([eecab48](https://github.com/tomturing/hci-troubleshoot-platform/commit/eecab487da2dfa04bda37577723cf3cd804867e6))
* **docs:** 扩展知识库目录命名白名单并移动设计文档 ([#624](https://github.com/tomturing/hci-troubleshoot-platform/issues/624)) ([f9dd2a6](https://github.com/tomturing/hci-troubleshoot-platform/commit/f9dd2a643a032a213fb95e3e00cab4a7b9ad1096))
* **kb-service:** 修复 KBD 关键信号保存 signals_json 落库 SQL CAST 语法错误导致 500 ([#610](https://github.com/tomturing/hci-troubleshoot-platform/issues/610)) ([fe4b743](https://github.com/tomturing/hci-troubleshoot-platform/commit/fe4b743b56872aa2e9e62a7f8199780ea3c7132b))
* **kb-service:** 修复 KBD 向量搜索配置缺失与查询提炼缺陷 (工单 Q2026072402782) ([#616](https://github.com/tomturing/hci-troubleshoot-platform/issues/616)) ([fa937c4](https://github.com/tomturing/hci-troubleshoot-platform/commit/fa937c4025252867f770f321cf3c2253a8359960))
* **kb-service:** 修复 KBD 条目详情更新 signals_json 时的 SQL CAST 语法错误 ([#599](https://github.com/tomturing/hci-troubleshoot-platform/issues/599)) ([15be1c3](https://github.com/tomturing/hci-troubleshoot-platform/commit/15be1c3072254c5a3ffa01691b90fe0ae848c24b))
* **kb-service:** 修复 KBD 重新分类因思维链耗尽 token 预算导致 HTTP 500 ([#612](https://github.com/tomturing/hci-troubleshoot-platform/issues/612)) ([32ccf00](https://github.com/tomturing/hci-troubleshoot-platform/commit/32ccf00d0e3e87a4365aa157452e49bbf4afb676))
* **kb-service:** 修复关键信号抽取 LLM 响应格式错误（思维链耗尽 token 预算） ([#608](https://github.com/tomturing/hci-troubleshoot-platform/issues/608)) ([bc6fc67](https://github.com/tomturing/hci-troubleshoot-platform/commit/bc6fc67d18c01cae53d37857c9249c70e952bdd7))
* **kb-service:** 回滚 PR [#595](https://github.com/tomturing/hci-troubleshoot-platform/issues/595) 错误的参数校验代码 ([#597](https://github.com/tomturing/hci-troubleshoot-platform/issues/597)) ([01f71af](https://github.com/tomturing/hci-troubleshoot-platform/commit/01f71afadc7de72ad3ea4178572616963393ad91))
* **kb-service:** 增强关键信号抽取参数校验与日志完整性 ([#595](https://github.com/tomturing/hci-troubleshoot-platform/issues/595)) ([5282592](https://github.com/tomturing/hci-troubleshoot-platform/commit/528259217e03dbb8b837ada3731b715938f53201))
* **kb-service:** 补充缺失的 jsonschema 依赖以修复 Pod 启动崩溃 [skip docs] ([#602](https://github.com/tomturing/hci-troubleshoot-platform/issues/602)) ([ca45590](https://github.com/tomturing/hci-troubleshoot-platform/commit/ca4559079e599253b802b8f2d9525d3353f5b3ad))
* **kbd:** v2 信号模型契约拍平与 Schema 落库修复（字段对齐采集器） ([#611](https://github.com/tomturing/hci-troubleshoot-platform/issues/611)) ([cc7fc1a](https://github.com/tomturing/hci-troubleshoot-platform/commit/cc7fc1a10782c61ede56186e24c2c018c73f73c2))
* **kbd:** 修复 PR[#611](https://github.com/tomturing/hci-troubleshoot-platform/issues/611) v2 信号拍平重构遗留问题 ([#613](https://github.com/tomturing/hci-troubleshoot-platform/issues/613)) ([db87533](https://github.com/tomturing/hci-troubleshoot-platform/commit/db87533f2afa99350070f8f104b974610c6ef3d9))
* **kbd:** 修复 v2 信号契约分层解包与容错解析 (工单 Q2026072576263) ([#620](https://github.com/tomturing/hci-troubleshoot-platform/issues/620)) ([81acec5](https://github.com/tomturing/hci-troubleshoot-platform/commit/81acec59ad81d0a29cacaba31c5b5e36945ae015))
* **kbd:** 修复检索正确性残留风险 ([#617](https://github.com/tomturing/hci-troubleshoot-platform/issues/617)) ([b7b4885](https://github.com/tomturing/hci-troubleshoot-platform/commit/b7b488597dd50a60f9a8af4b69d616344ebb40f6))
* **KBD:** 修正进程镜像关联筛选并优化信号结果展示 ([#635](https://github.com/tomturing/hci-troubleshoot-platform/issues/635)) ([53778ea](https://github.com/tomturing/hci-troubleshoot-platform/commit/53778eaf0e895d14d11af296dbbe4f0e3693f765))
* **kbd:** 清理 v1 抽取 prompt 残留并修复前端互斥开关锁死 ([#615](https://github.com/tomturing/hci-troubleshoot-platform/issues/615)) ([96baf97](https://github.com/tomturing/hci-troubleshoot-platform/commit/96baf97e7eb7ad8f424ad8ea003ecf7b02c0de89))
* **kbd:** 统一关键信号说明到 v2 并彻底移除 v1 残留 ([#609](https://github.com/tomturing/hci-troubleshoot-platform/issues/609)) ([f155266](https://github.com/tomturing/hci-troubleshoot-platform/commit/f1552668f3c5e826a07ad994b53b97485c687907))
* **KBD:** 防止聚合输出回传导致网关OOM ([#633](https://github.com/tomturing/hci-troubleshoot-platform/issues/633)) ([81f0508](https://github.com/tomturing/hci-troubleshoot-platform/commit/81f050803c0cd74becb9b2e584bb2ea279edcf20))
* **kb:** 修复 KBD 详情页保存关键信号 422（QFK keyword 别名归一） ([#607](https://github.com/tomturing/hci-troubleshoot-platform/issues/607)) ([9d63be4](https://github.com/tomturing/hci-troubleshoot-platform/commit/9d63be41182a820c7b73271052a671e5e0e67b54))
* **kb:** 修复 V2 信号抽取丢失 qfk_system 及说明错填关键字 ([#605](https://github.com/tomturing/hci-troubleshoot-platform/issues/605)) ([c250ba0](https://github.com/tomturing/hci-troubleshoot-platform/commit/c250ba0d9a80447bff337b02596c7950dc2362a3))
* **kb:** 让审核/重发布的确认分类生效并根治孤儿 KBD ([#568](https://github.com/tomturing/hci-troubleshoot-platform/issues/568)) ([60f86f6](https://github.com/tomturing/hci-troubleshoot-platform/commit/60f86f6ac41c4bc23bfe8d44dffea55974991636))
* **obs:** 单副本+RWO PVC 的 Deployment 统一使用 Recreate 更新策略 ([#567](https://github.com/tomturing/hci-troubleshoot-platform/issues/567)) ([ac8c5cc](https://github.com/tomturing/hci-troubleshoot-platform/commit/ac8c5cca92d561b943bd9c978a7d7e2c3c03af22))
* **obs:** 提升 ClickHouse memory limit 2Gi -&gt; 4Gi，修复 Langfuse WebUI 无法查询新 trace ([#564](https://github.com/tomturing/hci-troubleshoot-platform/issues/564)) ([fe35b46](https://github.com/tomturing/hci-troubleshoot-platform/commit/fe35b465e3d08bbdc03c2bc1d90b30a78b97b41e))
* **S0:** 使用稳定分类身份修复候选错位 ([#634](https://github.com/tomturing/hci-troubleshoot-platform/issues/634)) ([607022e](https://github.com/tomturing/hci-troubleshoot-platform/commit/607022e175e01bfea6219983e5e6670eac78528a))
* **seed:** 修复 02_system_prompts.sql 多余逗号导致 db-seed 失败 ([#604](https://github.com/tomturing/hci-troubleshoot-platform/issues/604)) ([5b72623](https://github.com/tomturing/hci-troubleshoot-platform/commit/5b72623f2f520eaf5e0bc9475895e5722ff40783))
* **ssh:** change default username root to admin and map legacy saved username ([#561](https://github.com/tomturing/hci-troubleshoot-platform/issues/561)) ([73fc452](https://github.com/tomturing/hci-troubleshoot-platform/commit/73fc452274b972d97f932c987de3bcafebc51443))
* **terminal_bridge:** logEntry 添加 type 字段以匹配前端期望的消息格式 ([#587](https://github.com/tomturing/hci-troubleshoot-platform/issues/587)) ([ca284fa](https://github.com/tomturing/hci-troubleshoot-platform/commit/ca284fae731c6c4a728f2c28e8b645d1aaa82f57))
* **terminal-bridge:** 修复回采链路断裂（404+401双关卡）并消除静默失败 ([#586](https://github.com/tomturing/hci-troubleshoot-platform/issues/586)) ([f29ab40](https://github.com/tomturing/hci-troubleshoot-platform/commit/f29ab40230a070cac68a46e2e85b0b086ebbef60))
* **terminal-bridge:** 统一修复空 case_id 透传导致的回采/exec 失败并增强诊断日志 ([#583](https://github.com/tomturing/hci-troubleshoot-platform/issues/583)) ([9e0c806](https://github.com/tomturing/hci-troubleshoot-platform/commit/9e0c806975adba8e933d3eee38e715fe5b0de1ff))
* **tools:** 工具管理页 qkv/qfk 按指定顺序展示 ([#573](https://github.com/tomturing/hci-troubleshoot-platform/issues/573)) ([2b36a14](https://github.com/tomturing/hci-troubleshoot-platform/commit/2b36a14bde2eb17023e7eac2dbec43de1c281068))
* 收敛 Terminal Bridge 真实入口与 Alloy 健康门禁 ([#638](https://github.com/tomturing/hci-troubleshoot-platform/issues/638)) ([cb34b16](https://github.com/tomturing/hci-troubleshoot-platform/commit/cb34b16a6e2eb9bdc4c2c881993a09180fcb1c7d))
* **诊断:** 对齐KBD执行门禁并修复人工升级确认 [env:dev:sf][agent:codex] ([#628](https://github.com/tomturing/hci-troubleshoot-platform/issues/628)) ([8f7a79a](https://github.com/tomturing/hci-troubleshoot-platform/commit/8f7a79af44d7dd576b6a436ab889d77ee352c2bf))
* **部署:** 防止运行时代码被热补丁覆盖 [env:dev:sf][agent:codex] ([#629](https://github.com/tomturing/hci-troubleshoot-platform/issues/629)) ([7015092](https://github.com/tomturing/hci-troubleshoot-platform/commit/701509298eb2b424b4bb65018cff42e134d4a5da))


### 📝 文档

* 归档 Agent 并发测试与 KBD 仿真环境方案 ([#637](https://github.com/tomturing/hci-troubleshoot-platform/issues/637)) ([39c6944](https://github.com/tomturing/hci-troubleshoot-platform/commit/39c694486c94dc69268bc43b24532724e581e6ba))

## [2.19.0](https://github.com/tomturing/hci-troubleshoot-platform/compare/v2.18.0...v2.19.0) (2026-07-15)


### ✨ 新功能

* **db:** 新增版本化数据迁移框架 ([#557](https://github.com/tomturing/hci-troubleshoot-platform/issues/557)) ([5cda030](https://github.com/tomturing/hci-troubleshoot-platform/commit/5cda030b119c58310b34d887ea109cda00516682))
* **deploy:** implement kbd data-pipeline Job template and fix env path ([#513](https://github.com/tomturing/hci-troubleshoot-platform/issues/513)) ([328c8b9](https://github.com/tomturing/hci-troubleshoot-platform/commit/328c8b9f5f89481fd06d0fe890244384aec5c39d))
* **helm:** 为 kb-service 增加 externalDns 配置支持 ([#525](https://github.com/tomturing/hci-troubleshoot-platform/issues/525)) ([ec8b506](https://github.com/tomturing/hci-troubleshoot-platform/commit/ec8b506d6928386eb01cfe963e15b023601401ae))
* **helm:** 在 dev 环境启用 admin-ui /admin 路径路由 ([#496](https://github.com/tomturing/hci-troubleshoot-platform/issues/496)) ([21bc6e3](https://github.com/tomturing/hci-troubleshoot-platform/commit/21bc6e3012dcab580877bce12e6c6217424f593d))
* **kb-service:** 引入多模态专属 Vision 独立端点分流支持 ([#526](https://github.com/tomturing/hci-troubleshoot-platform/issues/526)) ([0d2c77c](https://github.com/tomturing/hci-troubleshoot-platform/commit/0d2c77cc5a23211526e02a5f401125b172498cd7))
* KBD 分类与识图 Prompt 统一管理 + 在线重算功能 ([#504](https://github.com/tomturing/hci-troubleshoot-platform/issues/504)) ([243e9e2](https://github.com/tomturing/hci-troubleshoot-platform/commit/243e9e280cbe68c163bafcbb90484903b49f1f84))
* KBD 单张图片重新识图与 LLM 错误详细打印 ([#517](https://github.com/tomturing/hci-troubleshoot-platform/issues/517)) ([6c607dd](https://github.com/tomturing/hci-troubleshoot-platform/commit/6c607ddb7a27864e01031d8f4a76a5f4fb84adbc))
* **kbd:** Pipeline Stage 修复 + 信号抽取/分类/识图 三端对齐 ([#549](https://github.com/tomturing/hci-troubleshoot-platform/issues/549)) ([476da35](https://github.com/tomturing/hci-troubleshoot-platform/commit/476da35d0475b69176cd6e5d970e46abb9144524))
* KBD分类与识图Prompt管理页面查看与编辑功能修复 ([#514](https://github.com/tomturing/hci-troubleshoot-platform/issues/514)) ([6c1f0a1](https://github.com/tomturing/hci-troubleshoot-platform/commit/6c1f0a15b606564982cc4a60a001008aa5713243))
* KBD分类与识图功能及UI布局修复 [2026-07-09] ([#509](https://github.com/tomturing/hci-troubleshoot-platform/issues/509)) ([bf808c0](https://github.com/tomturing/hci-troubleshoot-platform/commit/bf808c070b4eae99977ecafae65353d530504013))
* **langfuse:** 升级 langfuse 镜像到 v3.202.1 OSS ([#503](https://github.com/tomturing/hci-troubleshoot-platform/issues/503)) ([02b5884](https://github.com/tomturing/hci-troubleshoot-platform/commit/02b58847b66073e9f4857c29892d34befca2f39c))
* **obs:** Langfuse 无头初始化自动创建 org/project/API Key ([#548](https://github.com/tomturing/hci-troubleshoot-platform/issues/548)) ([a000558](https://github.com/tomturing/hci-troubleshoot-platform/commit/a000558e9e7bad72f813950bf4a21120cd85ad65))
* 关键信号字段级分别抽取（Key-Signal Field-level Extraction） ([#545](https://github.com/tomturing/hci-troubleshoot-platform/issues/545)) ([6e86e6e](https://github.com/tomturing/hci-troubleshoot-platform/commit/6e86e6e76f655f7de050db2ba5a58888775a4013))
* 新增 KEY 关键信号分级抽取阶段并修复关键信号重新抽取 404 ([#551](https://github.com/tomturing/hci-troubleshoot-platform/issues/551)) ([328f375](https://github.com/tomturing/hci-troubleshoot-platform/commit/328f3756a0ff9001dfa86f5881d8b5de45d49bf4))


### 🐛 Bug 修复

* **api-gateway:** 补充单张图片重新识图 API 端点代理路由 ([#518](https://github.com/tomturing/hci-troubleshoot-platform/issues/518)) ([5b5e842](https://github.com/tomturing/hci-troubleshoot-platform/commit/5b5e842c09b5352877059c8be2d4cd1ef19acf82))
* **api-gateway:** 透传 reanalyze 请求的 query 参数以修复 sync=true 失效 ([#546](https://github.com/tomturing/hci-troubleshoot-platform/issues/546)) ([acf8b4d](https://github.com/tomturing/hci-troubleshoot-platform/commit/acf8b4d489592e3f34bd5b27a2b222171027df91))
* **ci:** fix changes and agent reliability jobs failing on push event ([#510](https://github.com/tomturing/hci-troubleshoot-platform/issues/510)) ([0040cfa](https://github.com/tomturing/hci-troubleshoot-platform/commit/0040cfa27011d584691ca8985eedecc0cba81889))
* **ci:** 模块文档同步 workflow 使用 API 动态获取 labels ([#515](https://github.com/tomturing/hci-troubleshoot-platform/issues/515)) ([f716845](https://github.com/tomturing/hci-troubleshoot-platform/commit/f71684512458adaa2dedd5fd9c4ff5284cfa64c9))
* **db:** 补齐 sop_document.signals_json 声明式 schema，修复 SOP 保存 500 ([#556](https://github.com/tomturing/hci-troubleshoot-platform/issues/556)) ([815b0f9](https://github.com/tomturing/hci-troubleshoot-platform/commit/815b0f9521a499ee0093e25cb316ab491bf7466c))
* **deploy:** ArgoCD Hook 失败清理 + DB 密码校验修复 + GitOps 目录重组 ([#543](https://github.com/tomturing/hci-troubleshoot-platform/issues/543)) ([2c9d409](https://github.com/tomturing/hci-troubleshoot-platform/commit/2c9d409d521a7eb158e73ff3c8cd2297fecc8849))
* **deploy:** force GitOps deployment sync to override manual API key overrides ([#511](https://github.com/tomturing/hci-troubleshoot-platform/issues/511)) ([0f680f2](https://github.com/tomturing/hci-troubleshoot-platform/commit/0f680f22fa11c5b69fbf80dbacdca5c5b2ba5692))
* **helm:** revert invalid cross-namespace proxy services and route via multi-entrypoint Ingress ([#502](https://github.com/tomturing/hci-troubleshoot-platform/issues/502)) ([080422d](https://github.com/tomturing/hci-troubleshoot-platform/commit/080422ddce7bc6e6cad75d1557b3883c6e008d06))
* **helm:** 使用 ExternalName Service 代理跨命名空间可观测性服务 ([#500](https://github.com/tomturing/hci-troubleshoot-platform/issues/500)) ([52f1b39](https://github.com/tomturing/hci-troubleshoot-platform/commit/52f1b39c2ff0b2fc6c2ea3983c2f03a0fbd44158))
* **helm:** 使用无 selector Service + Endpoints 替代 ExternalName ([#501](https://github.com/tomturing/hci-troubleshoot-platform/issues/501)) ([769e627](https://github.com/tomturing/hci-troubleshoot-platform/commit/769e627c294231d1f4fcd1dbfbdfec1589b135ab))
* **helm:** 补齐 admin-ui-ingress Grafana 和 Langfuse 可观测性路径转发 ([#499](https://github.com/tomturing/hci-troubleshoot-platform/issues/499)) ([9091c53](https://github.com/tomturing/hci-troubleshoot-platform/commit/9091c533a136de8223a217ce5483ed854e7ec6d4))
* **kb-service:** use LLM_DEFAULT_MODEL instead of uninjected CLASSIFY_MODEL/VISION_MODEL ([#512](https://github.com/tomturing/hci-troubleshoot-platform/issues/512)) ([6d98614](https://github.com/tomturing/hci-troubleshoot-platform/commit/6d98614aa38b526d2e1e5876d72577d25fdabd45))
* **kb-service:** 修复关键信号重新抽取 HTTP 500（Prompt 占位符转义 + signals_json 写回） [skip docs] [skip doc-sync] ([#553](https://github.com/tomturing/hci-troubleshoot-platform/issues/553)) ([f8f47f5](https://github.com/tomturing/hci-troubleshoot-platform/commit/f8f47f580d579a2ab1cc6ee7bed0e95762737c07))
* **kb-service:** 降低 Vision LLM 并发数并处理数据库连接超时 ([#520](https://github.com/tomturing/hci-troubleshoot-platform/issues/520)) ([8e8d833](https://github.com/tomturing/hci-troubleshoot-platform/commit/8e8d833a1a9ac7eb29ac4aa5093ebd85729bd389))
* KBD 识图注入 LLM_VISION 独立端点，调大超时时间并回滚 dnsConfig ([#529](https://github.com/tomturing/hci-troubleshoot-platform/issues/529)) ([962b38d](https://github.com/tomturing/hci-troubleshoot-platform/commit/962b38df1a306cf56a1071bf746f9275ecf2b4a8))
* **kbd:** lower LLM_TIMEOUT and raise exceptions to fail fast on API errors ([#523](https://github.com/tomturing/hci-troubleshoot-platform/issues/523)) ([1451f38](https://github.com/tomturing/hci-troubleshoot-platform/commit/1451f38699539c42075cec291be1237bfb57b1fe))
* **kbd:** steps_json 清理 + {{VAR}} 强制校验 + 前端关键信号面板 ([#547](https://github.com/tomturing/hci-troubleshoot-platform/issues/547)) ([edc6962](https://github.com/tomturing/hci-troubleshoot-platform/commit/edc6962a94b389421b655e2119004db6b606985e))
* **kbd:** 修复 Vision 错误/进度黑盒 + 接入 trace_id 可观测性 ([#541](https://github.com/tomturing/hci-troubleshoot-platform/issues/541)) ([b004986](https://github.com/tomturing/hci-troubleshoot-platform/commit/b00498604f8ae0db394b047891056490030b5912))
* **kbd:** 修复嵌套列表内截图块缩进导致无法折叠和闭合的问题 ([#537](https://github.com/tomturing/hci-troubleshoot-platform/issues/537)) ([9113f8d](https://github.com/tomturing/hci-troubleshoot-platform/commit/9113f8d54f77fc4c5e56d5482d279bb796a53194))
* **kbd:** 修复重新识图功能undefined问题并改进UI ([#544](https://github.com/tomturing/hci-troubleshoot-platform/issues/544)) ([de52e71](https://github.com/tomturing/hci-troubleshoot-platform/commit/de52e71f5152e18e7f35b03c488fa305eeb43167))
* **kbd:** 将 KBD 默认 LLM 模型切换为 kimi-k2.5 并统一思维链开关 ([#542](https://github.com/tomturing/hci-troubleshoot-platform/issues/542)) ([4478550](https://github.com/tomturing/hci-troubleshoot-platform/commit/447855048a443cfffe9c22fb11415779c0d25bba))
* **kbd:** 根治 images_json 不完整导致前端 seq 映射错误 ([#536](https://github.com/tomturing/hci-troubleshoot-platform/issues/536)) ([519ad40](https://github.com/tomturing/hci-troubleshoot-platform/commit/519ad40536605c1171d5949ef86208b6a43b9cb8))
* **kbd:** 重构 _parse_sections 实现五字段规整模板 ([#535](https://github.com/tomturing/hci-troubleshoot-platform/issues/535)) ([8ef6693](https://github.com/tomturing/hci-troubleshoot-platform/commit/8ef669313fb5ddfa8b2a02d4eb859ab1d3a63c3e))
* **langfuse:** 修复 worker 镜像 tag 格式错误 ([#506](https://github.com/tomturing/hci-troubleshoot-platform/issues/506)) ([2772cd7](https://github.com/tomturing/hci-troubleshoot-platform/commit/2772cd78ecf305e3ae43bb9a909790c1b27c364c))
* **langfuse:** 修复镜像 tag 格式错误 ([#505](https://github.com/tomturing/hci-troubleshoot-platform/issues/505)) ([cd29a8c](https://github.com/tomturing/hci-troubleshoot-platform/commit/cd29a8c93e598877c1041d6fcf7602d6b6ca964c))
* **obs:** 修正 Langfuse v3 无头初始化变量名 ([#550](https://github.com/tomturing/hci-troubleshoot-platform/issues/550)) ([992bec7](https://github.com/tomturing/hci-troubleshoot-platform/commit/992bec7687bb407492bd4604ead8d5e21e37b407))
* 信号写回 CAST 可移植性 + 提示词模板花括号转义修正 [skip docs] [skip doc-sync] ([#554](https://github.com/tomturing/hci-troubleshoot-platform/issues/554)) ([426dd80](https://github.com/tomturing/hci-troubleshoot-platform/commit/426dd80717b35283b434b722c69dc561f5a728a8))
* 修复 terminal_bridge.exe 下载失败（.gitignore 白名单失效 + 二进制缺失） ([#534](https://github.com/tomturing/hci-troubleshoot-platform/issues/534)) ([339e09f](https://github.com/tomturing/hci-troubleshoot-platform/commit/339e09f229340d2c29de15c5a7e33fda50079473))
* 修复无结构化章节的 KBD 案例在重新识图时整篇内容被覆盖丢失的严重 Bug ([#531](https://github.com/tomturing/hci-troubleshoot-platform/issues/531)) ([4c2d507](https://github.com/tomturing/hci-troubleshoot-platform/commit/4c2d50797055e8cc27c60b549f3445f99ea0855c))
* 将关键信号抽取 Prompt 归属从 KBD 阶段迁移到独立的 KEY 阶段 [skip docs] [skip doc-sync] ([#555](https://github.com/tomturing/hci-troubleshoot-platform/issues/555)) ([bce2830](https://github.com/tomturing/hci-troubleshoot-platform/commit/bce2830b7d5835b734527944b9287b387f8386d0))


### ⚡ 性能优化

* **kbd:** optimize vision image sizing, tokens and prompt reasoning [skip docs] [skip doc-sync] ([#530](https://github.com/tomturing/hci-troubleshoot-platform/issues/530)) ([536184f](https://github.com/tomturing/hci-troubleshoot-platform/commit/536184f970d4b5b810df8c937f2a9093af33f357))


### ♻️ 代码重构

* **kb-service:** 彻底清理废弃代码与字段 ([#528](https://github.com/tomturing/hci-troubleshoot-platform/issues/528)) ([acfb166](https://github.com/tomturing/hci-troubleshoot-platform/commit/acfb16679854d222eadf83e534e8f8eec33d590d))
* **kbd:** 完成 P0-P2 重构 — 彻底移除 .desc.txt 机制 + 27123 集成测试 ([#539](https://github.com/tomturing/hci-troubleshoot-platform/issues/539)) ([63d6e27](https://github.com/tomturing/hci-troubleshoot-platform/commit/63d6e2755c68df97ed1ad6178468e41c8760f7a3))
* **kbd:** 解决 P0-P2 死锁+异步化+语义统一 ([#538](https://github.com/tomturing/hci-troubleshoot-platform/issues/538)) ([9a451ae](https://github.com/tomturing/hci-troubleshoot-platform/commit/9a451ae4c6c96740f07aadc892202b897fc7f6d8))


### 📝 文档

* **kbd:** 新增 KBD 数据生产完整使用手册 ([#516](https://github.com/tomturing/hci-troubleshoot-platform/issues/516)) ([f5a3790](https://github.com/tomturing/hci-troubleshoot-platform/commit/f5a3790711daed498ceded1ff711bfd46ca9ef41))

## [2.18.0](https://github.com/tomturing/hci-troubleshoot-platform/compare/v2.17.0...v2.18.0) (2026-07-03)


### ✨ 新功能

* implement Raw Graph JSON to SOPNode Tree conversion ETL pipeline and archiving documents ([#494](https://github.com/tomturing/hci-troubleshoot-platform/issues/494)) ([1c699f9](https://github.com/tomturing/hci-troubleshoot-platform/commit/1c699f9e3d0c79d6ed27e2d67ae38e855cebc533))


### 🐛 Bug 修复

* AI error 日志补充请求 URL + SOP 模板修正 ([#489](https://github.com/tomturing/hci-troubleshoot-platform/issues/489)) ([adde375](https://github.com/tomturing/hci-troubleshoot-platform/commit/adde375887cbb39fc9a3faff89d2dfac9f54e677))
* **argocd:** PreSync Hook Job 失败后 hook-delete-policy 增加 HookFailed，避免 Failed 资源长期残留污染 Application Health ([#495](https://github.com/tomturing/hci-troubleshoot-platform/issues/495)) ([03808b8](https://github.com/tomturing/hci-troubleshoot-platform/commit/03808b8919d9289887d513bea0f30cf4940b9334))
* **helm:** 修复 agent-service Langfuse 条件判断导致 dev 环境 Pod 创建失败 ([#491](https://github.com/tomturing/hci-troubleshoot-platform/issues/491)) ([3750faf](https://github.com/tomturing/hci-troubleshoot-platform/commit/3750faf97d4db52f7d3478ea50c11ccd53fffed6))
* **helm:** 移除 admin-ui/customer-ui 中覆盖 /etc/nginx/conf.d 的空 emptyDir 挂载 ([#490](https://github.com/tomturing/hci-troubleshoot-platform/issues/490)) ([ba5fb56](https://github.com/tomturing/hci-troubleshoot-platform/commit/ba5fb5687ccbde4d27b0cdd553dfc2ba27552c29))
* 修复 admin-ui-ingress 缺失 /api 和 /ws 路由导致页面加载 502 问题 ([#487](https://github.com/tomturing/hci-troubleshoot-platform/issues/487)) ([0091485](https://github.com/tomturing/hci-troubleshoot-platform/commit/0091485820dc1a33ab7221b4114509ac87d7d204))


### 📝 文档

* **deploy:** 补充 Nginx 双轨配置机制说明并更新避坑指南 [env:staging:aihci][agent:gemini] ([#493](https://github.com/tomturing/hci-troubleshoot-platform/issues/493)) ([3408c4f](https://github.com/tomturing/hci-troubleshoot-platform/commit/3408c4f241d9ead57a5d5aef311a29fb20c9b01d))

## [2.17.0](https://github.com/tomturing/hci-troubleshoot-platform/compare/v2.16.0...v2.17.0) (2026-07-01)


### ✨ 新功能

* Admin UI 内网隔离方案 - 端口分离 + IP 白名单 ([#485](https://github.com/tomturing/hci-troubleshoot-platform/issues/485)) ([9050736](https://github.com/tomturing/hci-troubleshoot-platform/commit/9050736b16f40ab8c40a7679c63a7ecd127d035c))
* ReAct 工具调用历史跨轮次持久化 ([#472](https://github.com/tomturing/hci-troubleshoot-platform/issues/472)) ([125651f](https://github.com/tomturing/hci-troubleshoot-platform/commit/125651f3a7cf19857ebf00a304f340f4840d15eb))
* SOP Agent 优化 — 推理参数配置、诊断报告模板、修复方案禁令、聊天界面去工具卡片 ([#474](https://github.com/tomturing/hci-troubleshoot-platform/issues/474)) ([d8d356f](https://github.com/tomturing/hci-troubleshoot-platform/commit/d8d356f67dd0aee19f09fda467fc83dc33e0819d))
* SOP长命令截断治理与LLM纠错架构设计实现 ([#466](https://github.com/tomturing/hci-troubleshoot-platform/issues/466)) ([8123b2a](https://github.com/tomturing/hci-troubleshoot-platform/commit/8123b2ad04f8f25d33f8f52d6a236c36d957816a))
* 优化 SOP 变量运行时契约 ([#465](https://github.com/tomturing/hci-troubleshoot-platform/issues/465)) ([460aed1](https://github.com/tomturing/hci-troubleshoot-platform/commit/460aed1c1e0428dd0ce4cb4568361ac98ca13b1d))
* 修复 SOP Skill 调用失效问题 ([#475](https://github.com/tomturing/hci-troubleshoot-platform/issues/475)) ([52ac3c9](https://github.com/tomturing/hci-troubleshoot-platform/commit/52ac3c92e7c16a926efbf504b3240c582d718aef))
* 完成平台内置硬编码治理 ([#462](https://github.com/tomturing/hci-troubleshoot-platform/issues/462)) ([5a1e09b](https://github.com/tomturing/hci-troubleshoot-platform/commit/5a1e09b3c6e569d92f8b951bf92cf0bf19c99e05))
* 实现五大动态资源统一运行时 ([#464](https://github.com/tomturing/hci-troubleshoot-platform/issues/464)) ([1751a8b](https://github.com/tomturing/hci-troubleshoot-platform/commit/1751a8bfddaecf339134c56abf462006f4344adb))
* 添加 Langfuse 环境变量配置到 .env.example ([#473](https://github.com/tomturing/hci-troubleshoot-platform/issues/473)) ([7776c63](https://github.com/tomturing/hci-troubleshoot-platform/commit/7776c6376bda4faacbd14dfe493e3ad36cbc14f2))


### 🐛 Bug 修复

* CI frontend 构建 context + docker-compose + Helm 部署优化 ([#481](https://github.com/tomturing/hci-troubleshoot-platform/issues/481)) ([aecce55](https://github.com/tomturing/hci-troubleshoot-platform/commit/aecce55078cb02bfb7d3ba755816d290cd0a361f))
* docker-compose volume mount 上下文 + 网络配置 ([#477](https://github.com/tomturing/hci-troubleshoot-platform/issues/477)) ([1275ead](https://github.com/tomturing/hci-troubleshoot-platform/commit/1275ead2d111a574983dbfee5e036b67e057162a))
* Langfuse ingress 非 subdomain 模式下统一 /langfuse 前缀 ([#479](https://github.com/tomturing/hci-troubleshoot-platform/issues/479)) ([b336330](https://github.com/tomturing/hci-troubleshoot-platform/commit/b3363304fe3bfc1505e2b55527ec0cc6f900e3e1))
* nginx conf.d emptyDir 挂载解决 K3s 下 read-only 报错 ([#483](https://github.com/tomturing/hci-troubleshoot-platform/issues/483)) ([dc8322f](https://github.com/tomturing/hci-troubleshoot-platform/commit/dc8322f9a8908f2b70cb9d1ef9713e84af4c6d70))
* 优化SOP变量门禁范围、修正Skill工具绑定并新增发布时工具/技能可用性校验 ([#470](https://github.com/tomturing/hci-troubleshoot-platform/issues/470)) ([b8cdce7](https://github.com/tomturing/hci-troubleshoot-platform/commit/b8cdce7796c8888d4fcc11a8664d57228aa30ad5))
* 优化工单Q2026061511158的诊断自动流转与推理步数限制 ([#471](https://github.com/tomturing/hci-troubleshoot-platform/issues/471)) ([89af04c](https://github.com/tomturing/hci-troubleshoot-platform/commit/89af04ce1ccc6d037c31ff35c492bec550884500))
* 修复 clickhouse 容器无效的 healthcheck 导致 ArgoCD OutOfSync 的漂移问题 ([#469](https://github.com/tomturing/hci-troubleshoot-platform/issues/469)) ([d9f65ad](https://github.com/tomturing/hci-troubleshoot-platform/commit/d9f65ad5224059be9700dc251a121e13a12b8558))
* 修复 readiness 探针中外部 AI API 检查超时导致的服务不可用 (503) ([#468](https://github.com/tomturing/hci-troubleshoot-platform/issues/468)) ([2a88ec8](https://github.com/tomturing/hci-troubleshoot-platform/commit/2a88ec8173ceb5bac39b352f2e8320b8125d7351))
* 消除 shared/models/__init__.py ORM 注册副作用 ([#467](https://github.com/tomturing/hci-troubleshoot-platform/issues/467)) ([501edb9](https://github.com/tomturing/hci-troubleshoot-platform/commit/501edb9f542c7328fab6d49284b7bc7bae463c34))
* 补齐 Ingress 中的 /icon.svg 静态路由规则解决 Langfuse Logo 破图显示问题 [env:staging:aihci][agent:gemini] ([#460](https://github.com/tomturing/hci-troubleshoot-platform/issues/460)) ([a914283](https://github.com/tomturing/hci-troubleshoot-platform/commit/a91428359f3285306f9b09d304bd5f3efba0bf8f))
* 补齐 Ingress 中的 /wordart-black.svg, /wordart-white.svg 和 /favicon.ico 静态路由规则解决主界面 Logo 与标签页图标破图问题 [env:staging:aihci][agent:gemini] ([#463](https://github.com/tomturing/hci-troubleshoot-platform/issues/463)) ([b9d28ed](https://github.com/tomturing/hci-troubleshoot-platform/commit/b9d28ed741d181bbeb9736cee90dce87e0676214))
* 解决内嵌 Langfuse iframe 拒绝连接、tRPC 路由劫持及相关文档记录 [env:staging:aihci][agent:gemini] ([#458](https://github.com/tomturing/hci-troubleshoot-platform/issues/458)) ([e6e7967](https://github.com/tomturing/hci-troubleshoot-platform/commit/e6e7967c213e6512a160a159cbb8700cd9ebc52d))


### ♻️ 代码重构

* 移除 skill_definition 表的冗余 trace_id 字段 ([#486](https://github.com/tomturing/hci-troubleshoot-platform/issues/486)) ([e23f4a8](https://github.com/tomturing/hci-troubleshoot-platform/commit/e23f4a81a63cd750fc7f68b0e4d1bb7a4fc2fd7b))


### 📝 文档

* Agent 方案文档重构——模版、能力边界、测评与 GitOps 独立成文 ([#484](https://github.com/tomturing/hci-troubleshoot-platform/issues/484)) ([4f3d765](https://github.com/tomturing/hci-troubleshoot-platform/commit/4f3d76596ac74a3309e3879d40920ff68e0344df))
* Skill 调用失效改进后恶化分析与闭环方案 ([#476](https://github.com/tomturing/hci-troubleshoot-platform/issues/476)) ([7d29c09](https://github.com/tomturing/hci-troubleshoot-platform/commit/7d29c091b4d39c1fbbbaecc0026cc38cf152a446))
* 同步 ingress-langfuse 路径修改 ([#478](https://github.com/tomturing/hci-troubleshoot-platform/issues/478)) ([819be69](https://github.com/tomturing/hci-troubleshoot-platform/commit/819be698b7097cfe8d1d51c74d3b3132ecc60930))

## [2.16.0](https://github.com/tomturing/hci-troubleshoot-platform/compare/v2.15.0...v2.16.0) (2026-06-12)


### ✨ 新功能

* 优化 4 个查询工具定义为 acli 类别并实现动态参数构建 ([#441](https://github.com/tomturing/hci-troubleshoot-platform/issues/441)) ([1dfb22d](https://github.com/tomturing/hci-troubleshoot-platform/commit/1dfb22db6571aff1febaf1d4dc68003a938615b4))
* 增强 bash_exec 容器运行时适配 ([#448](https://github.com/tomturing/hci-troubleshoot-platform/issues/448)) ([bd04dbb](https://github.com/tomturing/hci-troubleshoot-platform/commit/bd04dbb3920cc2606708bb27cd21a97acd8a3eaa))
* 增强 SOP 发布工具契约校验 ([#447](https://github.com/tomturing/hci-troubleshoot-platform/issues/447)) ([f236a20](https://github.com/tomturing/hci-troubleshoot-platform/commit/f236a2036251cffff6e976ce1c03bdd6cb6c1a23))
* 增强工具执行契约前置校验 ([#445](https://github.com/tomturing/hci-troubleshoot-platform/issues/445)) ([a1e517c](https://github.com/tomturing/hci-troubleshoot-platform/commit/a1e517c43d0a32645185df34a9bab47de8c3d994))
* 增强工具管理契约校验展示 ([#446](https://github.com/tomturing/hci-troubleshoot-platform/issues/446)) ([d6e61c7](https://github.com/tomturing/hci-troubleshoot-platform/commit/d6e61c72d991528118c487e6a5b5a5155c764b84))
* 实现 SSH终端代理(terminal_bridge) 方案 B 双通道隔离执行与渲染优化 ([#443](https://github.com/tomturing/hci-troubleshoot-platform/issues/443)) ([ecf04bb](https://github.com/tomturing/hci-troubleshoot-platform/commit/ecf04bb1b4c749a049c2e867484460b59af16b2a))
* 技能优化与管理台对话框一致性优化 ([#453](https://github.com/tomturing/hci-troubleshoot-platform/issues/453)) ([efc7c1d](https://github.com/tomturing/hci-troubleshoot-platform/commit/efc7c1dc4caee1988d29af1a7bc262ed6b5faa81))
* 支持 SOP Markdown 命令归一化与变量来源门禁 ([#450](https://github.com/tomturing/hci-troubleshoot-platform/issues/450)) ([2a51d62](https://github.com/tomturing/hci-troubleshoot-platform/commit/2a51d6220ee6a83bb25a6f3852362ef35df9a693))
* 添加 Helm Hook Job 自动加载数据库种子数据 ([#427](https://github.com/tomturing/hci-troubleshoot-platform/issues/427)) ([16b7b2e](https://github.com/tomturing/hci-troubleshoot-platform/commit/16b7b2e85a814bf6377232bc0acb5794d4fd91b9))
* 集成 Langfuse 可观测性追踪到 AI 客户端与 ReAct 引擎 ([#449](https://github.com/tomturing/hci-troubleshoot-platform/issues/449)) ([9e57244](https://github.com/tomturing/hci-troubleshoot-platform/commit/9e57244d95d7fb92e69ed0cdd8d4b303cf4676b9))


### 🐛 Bug 修复

* 优化 terminal_bridge 版本机制为动态获取与构建注入 ([#444](https://github.com/tomturing/hci-troubleshoot-platform/issues/444)) ([a451b16](https://github.com/tomturing/hci-troubleshoot-platform/commit/a451b1609df9a8d3da1b04347b2dc697a231349f))
* 优化S0意图识别解析逻辑以支持自定义Prompt ([#431](https://github.com/tomturing/hci-troubleshoot-platform/issues/431)) ([12ea729](https://github.com/tomturing/hci-troubleshoot-platform/commit/12ea729121f147475f16e11c47f362eb210e0356))
* 修复 API 网关缺失 exec-result 路由及鉴权问题 ([#439](https://github.com/tomturing/hci-troubleshoot-platform/issues/439)) ([c576085](https://github.com/tomturing/hci-troubleshoot-platform/commit/c57608582bfe91ec43e874a36cff793cbd1ee6da))
* 修复 db-seed PostSync Hook 因 system_prompt.name 缺少 UNIQUE 约束导致持续失败 ([#435](https://github.com/tomturing/hci-troubleshoot-platform/issues/435)) ([3403f1b](https://github.com/tomturing/hci-troubleshoot-platform/commit/3403f1b6f710ba5cba5aad98ae3b8c2ea75d1d45))
* 修复 Helm 模板中 MinIO entrypoint 与 ClickHouse environment 字段错误 ([#455](https://github.com/tomturing/hci-troubleshoot-platform/issues/455)) ([9c658c2](https://github.com/tomturing/hci-troubleshoot-platform/commit/9c658c2cb5439987c52b312fef648c19c9f22723))
* 修复 IP 参数校验放宽与工具执行结果截断问题（含 Bridge 日志增强） ([#442](https://github.com/tomturing/hci-troubleshoot-platform/issues/442)) ([a4f23a4](https://github.com/tomturing/hci-troubleshoot-platform/commit/a4f23a4c44c01653cbb1993f9a680376702d3fdc))
* 修复API网关会话执行和评估接口404与终端面板布局间隙 ([#438](https://github.com/tomturing/hci-troubleshoot-platform/issues/438)) ([25d0242](https://github.com/tomturing/hci-troubleshoot-platform/commit/25d0242a1e569057eab79415c37c350f38220f13))
* 修复命令行工具执行缺少 case_id 导致连接失败与超时时间过长问题 ([#436](https://github.com/tomturing/hci-troubleshoot-platform/issues/436)) ([20eaade](https://github.com/tomturing/hci-troubleshoot-platform/commit/20eaade3080921788c2fad6655dbc6c4c5e82452))
* 修复工单Q2026061002370诊断执行故障，补齐数据库字段并注入SCP环境变量 ([#440](https://github.com/tomturing/hci-troubleshoot-platform/issues/440)) ([09bdbe1](https://github.com/tomturing/hci-troubleshoot-platform/commit/09bdbe1308b1a14af207a152f9de44975fd47b01))
* 修复澄清请求交互事件导致空流检测误判为推理错误的Bug ([#434](https://github.com/tomturing/hci-troubleshoot-platform/issues/434)) ([cafac76](https://github.com/tomturing/hci-troubleshoot-platform/commit/cafac7648efd8eac0078cf8e82ece20f65ab9c90))
* 修复终端bridge命令执行超时与前端工单诊断阶段显示还原问题 ([#433](https://github.com/tomturing/hci-troubleshoot-platform/issues/433)) ([4b3de38](https://github.com/tomturing/hci-troubleshoot-platform/commit/4b3de38260fa002c9975c5d75dbb0cc5d5366a13))
* 修复诊断分析阶段环境数据丢失与FactStore缺陷 [env:dev:sz][agent:gemini] ([#430](https://github.com/tomturing/hci-troubleshoot-platform/issues/430)) ([5620de9](https://github.com/tomturing/hci-troubleshoot-platform/commit/5620de924c325c55251c28e7e0bf65b4859c47aa))
* 补强 SOP 变量来源运行时门禁 ([#451](https://github.com/tomturing/hci-troubleshoot-platform/issues/451)) ([5e397f7](https://github.com/tomturing/hci-troubleshoot-platform/commit/5e397f7a7d45edcce9de796b7e7c55ea34b9adf6))
* 解决内嵌 Langfuse iframe 拒绝连接及相关文档记录 [env:staging:aihci][agent:gemini] ([#457](https://github.com/tomturing/hci-troubleshoot-platform/issues/457)) ([246ea1d](https://github.com/tomturing/hci-troubleshoot-platform/commit/246ea1d4e408d1a82d59f9b37be5a4af83c308bd))


### 📝 文档

* 补充 db-seed Hook 文档 + 修复 docker-compose 路径 ([#429](https://github.com/tomturing/hci-troubleshoot-platform/issues/429)) ([234befb](https://github.com/tomturing/hci-troubleshoot-platform/commit/234befb61fab2deb891dc06fb732e939b6d11c38))
* 补充 PR [#430](https://github.com/tomturing/hci-troubleshoot-platform/issues/430) 文档以满足模块文档同步检查 ([#432](https://github.com/tomturing/hci-troubleshoot-platform/issues/432)) ([0d4e2f7](https://github.com/tomturing/hci-troubleshoot-platform/commit/0d4e2f7328c91bdc242c374e567f716bf8e558c3))

## [2.15.0](https://github.com/tomturing/hci-troubleshoot-platform/compare/v2.14.0...v2.15.0) (2026-06-09)


### ✨ 新功能

* Agent 可靠性 Prometheus 指标完善与 Grafana Dashboard (T4-2) ([#421](https://github.com/tomturing/hci-troubleshoot-platform/issues/421)) ([58f82c3](https://github.com/tomturing/hci-troubleshoot-platform/commit/58f82c398c95975b5cdafdb736e2d85a265deaa4))
* P2 可靠性闭环补充改造（T3-1 Composite executor / T2-2 FactStore / T4-1 FaithfulFakeLLM） ([#423](https://github.com/tomturing/hci-troubleshoot-platform/issues/423)) ([501be9e](https://github.com/tomturing/hci-troubleshoot-platform/commit/501be9e8a3b52a16096a21e722adb8a2b8dd9a21))
* 排障Agent可靠性改造阶段零（止血）与阶段一（工具事务化地基） ([#416](https://github.com/tomturing/hci-troubleshoot-platform/issues/416)) ([b52ac28](https://github.com/tomturing/hci-troubleshoot-platform/commit/b52ac2898101428012aaf776896c120be3f74f2f))


### 🐛 Bug 修复

* P1 可靠性闭环关键缺口修复（T0-1 动态 block envelope / T1-1 授权去重 / T4-2 指标写入点） ([#422](https://github.com/tomturing/hci-troubleshoot-platform/issues/422)) ([f007274](https://github.com/tomturing/hci-troubleshoot-platform/commit/f00727468798b373269b77f812c4a25b3b16d783))
* PR-2 工具反馈完整性修复（T0-1/T0-2/T0-5/T2-1/T3-1） ([#420](https://github.com/tomturing/hci-troubleshoot-platform/issues/420)) ([10ec334](https://github.com/tomturing/hci-troubleshoot-platform/commit/10ec334d19314a5fd41f92073e75e68417c768d7))
* 修复 acli --formatter json 参数格式和 LLM 引导提示词 ([#415](https://github.com/tomturing/hci-troubleshoot-platform/issues/415)) ([3c35c85](https://github.com/tomturing/hci-troubleshoot-platform/commit/3c35c8541cb42fae92ee642814f3e8c4bf6f7c61))
* 修复 pgvector 依赖缺失导致的镜像启动失败 ([#425](https://github.com/tomturing/hci-troubleshoot-platform/issues/425)) ([3e67c36](https://github.com/tomturing/hci-troubleshoot-platform/commit/3e67c36827334dd2701cc22ab93e65d5bc3ab076))
* 修复 SSH 连接成功态误判 ([#409](https://github.com/tomturing/hci-troubleshoot-platform/issues/409)) ([c3ade3f](https://github.com/tomturing/hci-troubleshoot-platform/commit/c3ade3f37ff8bcda1441636c9363881fb4ec8112))
* 加固 Agent 可靠性闭环 ([#426](https://github.com/tomturing/hci-troubleshoot-platform/issues/426)) ([b195ef2](https://github.com/tomturing/hci-troubleshoot-platform/commit/b195ef278704499fac988cc96841223027408dec))
* 排障Agent可靠性改造 PR-1 工具事务执行链修复（T0-3/T1-1~T1-4） ([#417](https://github.com/tomturing/hci-troubleshoot-platform/issues/417)) ([7a7ef43](https://github.com/tomturing/hci-troubleshoot-platform/commit/7a7ef4349bc6e2f6af60ee34e89384249f4f1541))


### ♻️ 代码重构

* 新增顶级 llm 配置节，Helm 模板自动生成 assistantRegistryJson ([#419](https://github.com/tomturing/hci-troubleshoot-platform/issues/419)) ([f84c213](https://github.com/tomturing/hci-troubleshoot-platform/commit/f84c213811a787a7390703e3923c1e6156157479))
* 清理已废弃的 kb-service 技能数据与临时 PID 文件 ([#411](https://github.com/tomturing/hci-troubleshoot-platform/issues/411)) ([50efe4f](https://github.com/tomturing/hci-troubleshoot-platform/commit/50efe4f07a6a023bff4c91808520c1db1bc636f8))

## [2.14.0](https://github.com/tomturing/hci-troubleshoot-platform/compare/v2.13.0...v2.14.0) (2026-06-06)


### ✨ 新功能

* 实现Prompt数据库化收敛与热生效及ACLI插件工具安全插值 ([#398](https://github.com/tomturing/hci-troubleshoot-platform/issues/398)) ([5fd3c6f](https://github.com/tomturing/hci-troubleshoot-platform/commit/5fd3c6fcab9012a47267da6d9a122a8fa1af1a29))
* 按照 Agent Skills 开放标准重新设计 Skill 及相关模型 ([#390](https://github.com/tomturing/hci-troubleshoot-platform/issues/390)) ([dba4049](https://github.com/tomturing/hci-troubleshoot-platform/commit/dba404972a49284128e48e480805e3b82d31da96))
* 环境注入变量的精准语义过滤路由与日志锚定 ([#386](https://github.com/tomturing/hci-troubleshoot-platform/issues/386)) ([d892f7f](https://github.com/tomturing/hci-troubleshoot-platform/commit/d892f7fa41113bb82154fa5a313856b94adbcf37))


### 🐛 Bug 修复

* **agent-service:** 修复 ReactEngine 工具参数 JSON 序列化缺陷（DC-02） ([#397](https://github.com/tomturing/hci-troubleshoot-platform/issues/397)) ([eec756a](https://github.com/tomturing/hci-troubleshoot-platform/commit/eec756a0ca51f0f496a36af776c30b2bc57d14f9))
* 修复 Grafana iframe 免登录嵌入权限报错及技能管理副标题字体不一致问题 ([#404](https://github.com/tomturing/hci-troubleshoot-platform/issues/404)) ([223c2cb](https://github.com/tomturing/hci-troubleshoot-platform/commit/223c2cb19da5e123f4d1ef19f554f6fc53cf8794))
* 修复 MessageModel.metadata 保留字冲突导致的 S0 确认分类死循环 ([#382](https://github.com/tomturing/hci-troubleshoot-platform/issues/382)) ([4e279cf](https://github.com/tomturing/hci-troubleshoot-platform/commit/4e279cf566a25b0d331aff1b877fb0889cc4ba4b))
* 修复 SopToolExecutor.execute 签名参数不匹配导致的 TypeError 异常 ([#403](https://github.com/tomturing/hci-troubleshoot-platform/issues/403)) ([d99f2a9](https://github.com/tomturing/hci-troubleshoot-platform/commit/d99f2a9b498cc68b7b2ebeb85e9157b43dfcd0a1))
* 修复SOP决策树字段兼容性、Trace ID链路分叉、工具参数缺失及has_sop审计问题 ([#400](https://github.com/tomturing/hci-troubleshoot-platform/issues/400)) ([734f31f](https://github.com/tomturing/hci-troubleshoot-platform/commit/734f31f025eac251049a417ad5db7e70a7102873))
* 修复SOP执行过程中调用工具的参数冲突以及布尔变量提报归一化逻辑 ([#406](https://github.com/tomturing/hci-troubleshoot-platform/issues/406)) ([40fce83](https://github.com/tomturing/hci-troubleshoot-platform/commit/40fce837e6d77a9b5bfd2421af4d65fcb6ca83d0))
* 修复可观测性布局与SSH自动关闭断开连接及密码保存失效等UI问题 [env:dev:sz][agent:gemini] ([#402](https://github.com/tomturing/hci-troubleshoot-platform/issues/402)) ([26c5b79](https://github.com/tomturing/hci-troubleshoot-platform/commit/26c5b79ac8cda617b1ff1d7f2c8c4afeecc6549a))
* 修复大模型审计日志与SOP模式下工具审计日志丢失问题 ([#395](https://github.com/tomturing/hci-troubleshoot-platform/issues/395)) ([c4a6f3f](https://github.com/tomturing/hci-troubleshoot-platform/commit/c4a6f3f046041749655c6d6def5526e94883ee5a))
* 修复工单Q2026060669426排障系列四个典型缺陷 ([#408](https://github.com/tomturing/hci-troubleshoot-platform/issues/408)) ([645842f](https://github.com/tomturing/hci-troubleshoot-platform/commit/645842fdbf1d1f2ad72fa69a3b841c3273107edb))
* 修复技能编辑弹框中右侧 Markdown 预览未解析的问题 ([#393](https://github.com/tomturing/hci-troubleshoot-platform/issues/393)) ([789961a](https://github.com/tomturing/hci-troubleshoot-platform/commit/789961ad5c831257cd2cc7b6e4da1bd7fc4230f2))
* 技能注册表页头标题与描述对齐样式修正 ([#407](https://github.com/tomturing/hci-troubleshoot-platform/issues/407)) ([9b2b571](https://github.com/tomturing/hci-troubleshoot-platform/commit/9b2b57100cf5a8612e2987712e9be7cec3ec9795))
* 支持从落库的 options 属性提取 S0 候选以修复单/多候选确认死循环 ([#384](https://github.com/tomturing/hci-troubleshoot-platform/issues/384)) ([68c57fd](https://github.com/tomturing/hci-troubleshoot-platform/commit/68c57fd41d86a3ce294577f1874341934112f0dc))
* 整合能力管理页加载修复与布局统一 ([#389](https://github.com/tomturing/hci-troubleshoot-platform/issues/389)) ([b150315](https://github.com/tomturing/hci-troubleshoot-platform/commit/b150315fb60b13090aa84844809543ea92160e13))
* 解决 ReactEngine.execute() 缺失 sop_mode 参数导致的运行时异常 ([#396](https://github.com/tomturing/hci-troubleshoot-platform/issues/396)) ([63f45cc](https://github.com/tomturing/hci-troubleshoot-platform/commit/63f45ccdb9a86a0203bbb4d69c051f6afeb83479))


### ♻️ 代码重构

* 下沉 SystemPrompt 至 shared 并引入依赖以解决 SQLAlchemy 外键编译冲突 ([#385](https://github.com/tomturing/hci-troubleshoot-platform/issues/385)) ([a06f6ba](https://github.com/tomturing/hci-troubleshoot-platform/commit/a06f6ba53489c4fd3d08988a8142577566244f94))


### 📝 文档

* 将 2026-06-03 大模型审计日志不落库的 ImplementationPlan 规划文档重命名为纯中文并正确归档 ([#405](https://github.com/tomturing/hci-troubleshoot-platform/issues/405)) ([bd7973c](https://github.com/tomturing/hci-troubleshoot-platform/commit/bd7973c20e05e01e534b5239964b78fb12e73402))
* 新增智能体单步交互与单步命令执行控制方案 ([#399](https://github.com/tomturing/hci-troubleshoot-platform/issues/399)) ([8f3194d](https://github.com/tomturing/hci-troubleshoot-platform/commit/8f3194d9457cc2bd663da3ac9c01270128e384d9))

## [2.13.0](https://github.com/tomturing/hci-troubleshoot-platform/compare/v2.12.0...v2.13.0) (2026-06-02)


### ✨ 新功能

* 重构并解决意图分类免截断、下沉全量原始审计与状态流转SOP加载故障 ([#379](https://github.com/tomturing/hci-troubleshoot-platform/issues/379)) ([ae64fa1](https://github.com/tomturing/hci-troubleshoot-platform/commit/ae64fa1d66a87b7d8e00e3ae49bbd662f05f164a))


### 🐛 Bug 修复

* 修复 KBD 审核 reviewer_id 类型不匹配导致操作失败 ([#380](https://github.com/tomturing/hci-troubleshoot-platform/issues/380)) ([9b92012](https://github.com/tomturing/hci-troubleshoot-platform/commit/9b9201217035da414132220f68c50e5cc707058b))
* 修复 S0 意图识别三大缺陷与审计日志失效问题 ([#377](https://github.com/tomturing/hci-troubleshoot-platform/issues/377)) ([9467e1a](https://github.com/tomturing/hci-troubleshoot-platform/commit/9467e1ae93bcef7f0795d909625574216cb3132e))
* 彻底根治 S0/S1 大模型调用 UUID 审计丢失与 UUID 强壮性兜底 ([#381](https://github.com/tomturing/hci-troubleshoot-platform/issues/381)) ([4a3e5a3](https://github.com/tomturing/hci-troubleshoot-platform/commit/4a3e5a3a934c29e4bf3ee73e7fe5bbb33464da12))
* 移除 ORM 模型中已废弃的 tool_type 列，同步数据库迁移 ([#378](https://github.com/tomturing/hci-troubleshoot-platform/issues/378)) ([2762291](https://github.com/tomturing/hci-troubleshoot-platform/commit/2762291d4d36baf253c53ad04ee6b43bb510e181))


### ♻️ 代码重构

* 智能体变量池微内核重构与KBD分析截断修复联合提交 ([#375](https://github.com/tomturing/hci-troubleshoot-platform/issues/375)) ([e8bb411](https://github.com/tomturing/hci-troubleshoot-platform/commit/e8bb41135416317b04727306377ea839fb05fef0))

## [2.12.0](https://github.com/tomturing/hci-troubleshoot-platform/compare/v2.11.0...v2.12.0) (2026-05-31)


### ✨ 新功能

* **admin-ui:** SOP 决策树可视化渲染 ([#350](https://github.com/tomturing/hci-troubleshoot-platform/issues/350)) ([24f09f3](https://github.com/tomturing/hci-troubleshoot-platform/commit/24f09f3a139226a6a45934d48fc646fb629e2e59))
* admin工单分类选择器改造与S0 triage 4+1交互深度优化 ([#370](https://github.com/tomturing/hci-troubleshoot-platform/issues/370)) ([26cd564](https://github.com/tomturing/hci-troubleshoot-platform/commit/26cd564e00588d3b55b23989c6dd1b44ed13f918))
* Agent Service SOP 执行引擎全链路实现（28 项任务） ([#333](https://github.com/tomturing/hci-troubleshoot-platform/issues/333)) ([041dff5](https://github.com/tomturing/hci-troubleshoot-platform/commit/041dff5413d98a650ad7bcc23d014a82f03eec5b))
* Agent 工具体系 v2.0 完整实现（20 个任务） ([#341](https://github.com/tomturing/hci-troubleshoot-platform/issues/341)) ([6ec2940](https://github.com/tomturing/hci-troubleshoot-platform/commit/6ec2940f56d746d5cd69f5d4843000cc04f5a9f2))
* agent-service + eval-service 服务拆分（AI 推理引擎独立微服务） ([#309](https://github.com/tomturing/hci-troubleshoot-platform/issues/309)) ([80fa9ae](https://github.com/tomturing/hci-troubleshoot-platform/commit/80fa9ae33b602e110a4bf4ef9e29ab83ad6b6b77))
* **case:** 支持工单多维度模糊检索与工单编辑功能 ([#368](https://github.com/tomturing/hci-troubleshoot-platform/issues/368)) ([176d822](https://github.com/tomturing/hci-troubleshoot-platform/commit/176d822ddbc35abfe43de8f7ddb2829022c1e3ed))
* **frontend:** 新增 SOP 决策树高保真渲染与自适应大尺寸详情弹窗 ([#353](https://github.com/tomturing/hci-troubleshoot-platform/issues/353)) ([52cf308](https://github.com/tomturing/hci-troubleshoot-platform/commit/52cf308b6b5ee208e3065c01bcb6c9d7c6cf3e83))
* **kb-service:** 实现 SOP 决策树自动生成功能 ([#323](https://github.com/tomturing/hci-troubleshoot-platform/issues/323)) ([54251ce](https://github.com/tomturing/hci-troubleshoot-platform/commit/54251ce73f8ec4bc7b264d21cf607757b35d8287))
* **kbd:** 分类基线树状可视化管理与树形编辑器支持 ([#365](https://github.com/tomturing/hci-troubleshoot-platform/issues/365)) ([65c8602](https://github.com/tomturing/hci-troubleshoot-platform/commit/65c860234b8df9bc9c35be7a255e43b0340ebfab))
* **kbd:** 增强管理页面搜索功能 + 删除冗余字段 ([#328](https://github.com/tomturing/hci-troubleshoot-platform/issues/328)) ([af15bca](https://github.com/tomturing/hci-troubleshoot-platform/commit/af15bca8954995a43a578790f2faeecd85abb0c9))
* pydantic-ai C 大脑适配器（A/B/C 三向测试） ([#298](https://github.com/tomturing/hci-troubleshoot-platform/issues/298)) ([71ed58e](https://github.com/tomturing/hci-troubleshoot-platform/commit/71ed58e4b91f61ff5948670326e8fa26a56b9d4e))
* SOP表整合 - 删除sop_chunk(死代码)，sop_tree合并入sop_document ([#326](https://github.com/tomturing/hci-troubleshoot-platform/issues/326)) ([bdff8e8](https://github.com/tomturing/hci-troubleshoot-platform/commit/bdff8e85524cc788b046005c3edfe9507fc45b8c))
* **tests:** 新增agent-service and eval-service模块单元测试和集成测试 ([#310](https://github.com/tomturing/hci-troubleshoot-platform/issues/310)) ([bef8558](https://github.com/tomturing/hci-troubleshoot-platform/commit/bef8558092df47207cfbcc636e7e085316cdc8bb))
* 优化告警截图和任务截图分类规则，增加时间判断条件 ([#362](https://github.com/tomturing/hci-troubleshoot-platform/issues/362)) ([ec4ee5e](https://github.com/tomturing/hci-troubleshoot-platform/commit/ec4ee5ed36a5e5a651a04be88d9ef4c515fa8b9e))
* 实现 SOP 多叉决策树 Markdown 解析器与数据模型 ([#297](https://github.com/tomturing/hci-troubleshoot-platform/issues/297)) ([579432c](https://github.com/tomturing/hci-troubleshoot-platform/commit/579432cef06469b689776cb50a1e72a5b3d294db))
* 添加 PYDANTIC_AI_ENABLED 环境变量注入 ([#305](https://github.com/tomturing/hci-troubleshoot-platform/issues/305)) ([7c16061](https://github.com/tomturing/hci-troubleshoot-platform/commit/7c16061e9b4931fb75fe4d9cd447a4036518916c))
* 添加 pydantic-ai 助手配置并支持 Markdown SOP 导入 ([#301](https://github.com/tomturing/hci-troubleshoot-platform/issues/301)) ([5a20800](https://github.com/tomturing/hci-troubleshoot-platform/commit/5a2080002a14bcf9f2b716a293b754036bc8017b))
* 落地方案B结构化元数据渲染引擎，实现 HTP S0 4+1 稳定交互与完美刷新持久化 ([#372](https://github.com/tomturing/hci-troubleshoot-platform/issues/372)) ([194caa3](https://github.com/tomturing/hci-troubleshoot-platform/commit/194caa32aaccf1c99c429f534217765b7e4b1ecb))


### 🐛 Bug 修复

* **admin-ui:** SOP 决策树前置条件显示优化 ([#352](https://github.com/tomturing/hci-troubleshoot-platform/issues/352)) ([578ae56](https://github.com/tomturing/hci-troubleshoot-platform/commit/578ae56f84d08f36bff2d0420bb7515a1869ff86))
* **admin-ui:** SOP 查看弹窗优化 - 节点数替代决策树状态 + 告警详情可查看 ([#351](https://github.com/tomturing/hci-troubleshoot-platform/issues/351)) ([3621b77](https://github.com/tomturing/hci-troubleshoot-platform/commit/3621b779f0ed88377bb37bb65358f9d821b455c8))
* agent-service/eval-service 缺少 opentelemetry-exporter-otlp 依赖 ([#311](https://github.com/tomturing/hci-troubleshoot-platform/issues/311)) ([cf42413](https://github.com/tomturing/hci-troubleshoot-platform/commit/cf42413640f82b6958596d5fdf4f1dfc8feec2d1))
* **agent-service:** 修复 db_manager.get_session() 使用方式 ([#348](https://github.com/tomturing/hci-troubleshoot-platform/issues/348)) ([cc26c90](https://github.com/tomturing/hci-troubleshoot-platform/commit/cc26c90d86019d78bb02cd76fbe7cbad2344ac07))
* **agent-service:** 修复 react_engine VariableRequestResult 导入路径 ([#344](https://github.com/tomturing/hci-troubleshoot-platform/issues/344)) ([5cdaa1c](https://github.com/tomturing/hci-troubleshoot-platform/commit/5cdaa1c507e0b1b505936b2d292ee58368c18584))
* **agent-service:** 补齐 Helm deployment.yaml 中 DATABASE_URL 配置 ([#349](https://github.com/tomturing/hci-troubleshoot-platform/issues/349)) ([ab9b863](https://github.com/tomturing/hci-troubleshoot-platform/commit/ab9b863cc6ba68a26ff9f3fe28c5736b662d820c))
* AI空响应时前端显示空白气泡，增加三层兜底检测 ([#355](https://github.com/tomturing/hci-troubleshoot-platform/issues/355)) ([1c63ec2](https://github.com/tomturing/hci-troubleshoot-platform/commit/1c63ec25077200ca08c44151f6cde07c4f67dc2e))
* Docker CACHEBUST 修复补强 - 使用 RUN echo 命令真正破坏缓存 ([#308](https://github.com/tomturing/hci-troubleshoot-platform/issues/308)) ([28b8d2c](https://github.com/tomturing/hci-troubleshoot-platform/commit/28b8d2c30be3cb2e36c676d989cba4b3b656f3b8))
* **gateway:** 恢复 api-gateway 中被误删的 sop_tree_proxy 路由 ([#355](https://github.com/tomturing/hci-troubleshoot-platform/issues/355)) ([#356](https://github.com/tomturing/hci-troubleshoot-platform/issues/356)) ([6f106c7](https://github.com/tomturing/hci-troubleshoot-platform/commit/6f106c76d53fddddb25a3f50bdba5a24c99f16f7))
* **gateway:** 移除 api-gateway 中重复的 sop_tree_proxy 路由 ([#354](https://github.com/tomturing/hci-troubleshoot-platform/issues/354)) ([051c3ae](https://github.com/tomturing/hci-troubleshoot-platform/commit/051c3ae93e6a0ddb120975143efaf7e6eb829565))
* Helm ConfigMap 模板可选字段条件渲染 ([#315](https://github.com/tomturing/hci-troubleshoot-platform/issues/315)) ([9385766](https://github.com/tomturing/hci-troubleshoot-platform/commit/9385766d76714465f15801a828517ad2811a256f))
* **kb-service+data-pipeline:** KBD 排序优化 + Vision 表格截图修复 ([#331](https://github.com/tomturing/hci-troubleshoot-platform/issues/331)) ([7d13770](https://github.com/tomturing/hci-troubleshoot-platform/commit/7d13770ffb29e3f75a178e2a50d9b365e23f1221))
* **kb-service:** 修复 SOP 发布的两个关键 bug ([#343](https://github.com/tomturing/hci-troubleshoot-platform/issues/343)) ([e84a6a3](https://github.com/tomturing/hci-troubleshoot-platform/commit/e84a6a385b447db0a4b47cf2662154ee5adee387))
* KBD API 返回 images_json 字段 + 图片分类规则优化 ([#364](https://github.com/tomturing/hci-troubleshoot-platform/issues/364)) ([1abcb5b](https://github.com/tomturing/hci-troubleshoot-platform/commit/1abcb5bfedae7d7c442c40d60afa7f54546be962))
* KBD 管理页面优化 — 导入时间改用 updated_at + 分类筛选下拉框 ([#330](https://github.com/tomturing/hci-troubleshoot-platform/issues/330)) ([ee78f2a](https://github.com/tomturing/hci-troubleshoot-platform/commit/ee78f2abf36141c1659c2554c32f9ebf216ab7fb))
* S0 4+1故障分类选择按钮正则扩容与匹配优化 ([#371](https://github.com/tomturing/hci-troubleshoot-platform/issues/371)) ([342bcc2](https://github.com/tomturing/hci-troubleshoot-platform/commit/342bcc201a1073c40365f286e71c747165631a30))
* **sop-parser:** 修复 PrerequisiteItem 字段重构遗留 bug ([#338](https://github.com/tomturing/hci-troubleshoot-platform/issues/338)) ([2871301](https://github.com/tomturing/hci-troubleshoot-platform/commit/28713014722ce0478ee46c497ab61a127519f4de))
* **sop-parser:** 修复 SOPNode 字段重构遗留 bug 导致发布 HTTP 500 ([#337](https://github.com/tomturing/hci-troubleshoot-platform/issues/337)) ([8f57bf0](https://github.com/tomturing/hci-troubleshoot-platform/commit/8f57bf0bde5f4acd94dee792f67b6f27ebc94a68))
* **sop-parser:** 修复 SOPValidationResult 字段引用 + 添加 _collect_leaves 辅助函数 ([#339](https://github.com/tomturing/hci-troubleshoot-platform/issues/339)) ([1fe9612](https://github.com/tomturing/hci-troubleshoot-platform/commit/1fe961211ce4be197cf5a4489d6a787666c91e77))
* **sop-parser:** 补齐 ValidationIssue code 字段（[#340](https://github.com/tomturing/hci-troubleshoot-platform/issues/340)） ([#340](https://github.com/tomturing/hci-troubleshoot-platform/issues/340)) ([7d63c78](https://github.com/tomturing/hci-troubleshoot-platform/commit/7d63c789297b2a8fa89e16e26cd1268b6514464c))
* **sop:** 修复发布 HTTP 500 + 编辑框行号 + 分类下拉框 ([#336](https://github.com/tomturing/hci-troubleshoot-platform/issues/336)) ([3d46f69](https://github.com/tomturing/hci-troubleshoot-platform/commit/3d46f691a98b7d323fd015ec284228533e8661c3))
* 修复 AgentRouter 参数名不匹配导致启动失败 ([#327](https://github.com/tomturing/hci-troubleshoot-platform/issues/327)) ([531a977](https://github.com/tomturing/hci-troubleshoot-platform/commit/531a977dd124e63e93a5ae927057d225e426578e))
* 修复 conversation-service Docker 构建失败（pydantic 依赖版本冲突） ([#299](https://github.com/tomturing/hci-troubleshoot-platform/issues/299)) ([139ee63](https://github.com/tomturing/hci-troubleshoot-platform/commit/139ee63a0fddfacab746729f5d75d88cd179dbf5))
* 修复 Docker 构建缓存导致 shared 目录未更新 ([#306](https://github.com/tomturing/hci-troubleshoot-platform/issues/306)) ([bfc1031](https://github.com/tomturing/hci-troubleshoot-platform/commit/bfc103123f15fa9edd87ebccaa4eda57ccbdadf6))
* 修复 fallback assistant_type 使用模型名 glm-5 导致大脑不可达 ([#320](https://github.com/tomturing/hci-troubleshoot-platform/issues/320)) ([f0e91f3](https://github.com/tomturing/hci-troubleshoot-platform/commit/f0e91f3ec033316c3d9a9d3de7002e8851d22ae7))
* 修复 Helm ConfigMap 中 llmApiKey 模板变量未渲染导致的 AI 空回复问题 ([#357](https://github.com/tomturing/hci-troubleshoot-platform/issues/357)) ([fea2e90](https://github.com/tomturing/hci-troubleshoot-platform/commit/fea2e90378187b4dcc98c30eed670dd25e5e2bf0))
* 修复 InteractiveResponseRequest.outcome 类型错误导致交互选项 503 ([#322](https://github.com/tomturing/hci-troubleshoot-platform/issues/322)) ([40da351](https://github.com/tomturing/hci-troubleshoot-platform/commit/40da351171ad3e87f2b6ee3370a5c53de71f6ace))
* 修复 kb-service 镜像启动失败——合并 config.py 到 config/__init__.py ([#335](https://github.com/tomturing/hci-troubleshoot-platform/issues/335)) ([25378a5](https://github.com/tomturing/hci-troubleshoot-platform/commit/25378a5faeb5077d078f4a6883c27b55333a7d35))
* 修复 SOP 代码块解析与命令展示 ([#359](https://github.com/tomturing/hci-troubleshoot-platform/issues/359)) ([f5d3d06](https://github.com/tomturing/hci-troubleshoot-platform/commit/f5d3d06fbfd1eb2dd13177adfefb0b4370693823))
* 修复 Vision LLM 截图 prompt + KBD 分类下拉框 No data ([#329](https://github.com/tomturing/hci-troubleshoot-platform/issues/329)) ([d019773](https://github.com/tomturing/hci-troubleshoot-platform/commit/d0197732677bdc6a18ef4e852ff9f36c8d1c004e))
* 修复分类基线导出 YAML 功能 ([#366](https://github.com/tomturing/hci-troubleshoot-platform/issues/366)) ([0cab6d1](https://github.com/tomturing/hci-troubleshoot-platform/commit/0cab6d1d0faafd9904ccea7eeb3224ea96092145))
* 修复助手路由三项运行时错误 ([#321](https://github.com/tomturing/hci-troubleshoot-platform/issues/321)) ([af7a335](https://github.com/tomturing/hci-troubleshoot-platform/commit/af7a33532e49c11a06fb14e6fcbc2e2f08c57464))
* 修复虚拟机开机失败排查 SOP 路由禁用、KB上下文截断及状态机转换缺陷 ([#296](https://github.com/tomturing/hci-troubleshoot-platform/issues/296)) ([6aff2a6](https://github.com/tomturing/hci-troubleshoot-platform/commit/6aff2a69890964096fde463faa1df2c37eee2ad4))
* 修正 SOP 判断方法展示 ([#363](https://github.com/tomturing/hci-troubleshoot-platform/issues/363)) ([e1e3eb2](https://github.com/tomturing/hci-troubleshoot-platform/commit/e1e3eb2381ada3ad5c73388ca1510cef70bf5e38))
* 兼容旧 SOP 代码块展示 ([#361](https://github.com/tomturing/hci-troubleshoot-platform/issues/361)) ([cbb9a0d](https://github.com/tomturing/hci-troubleshoot-platform/commit/cbb9a0d6c77dfc3c2c55691688222d2cbae61ef8))
* 刷新按钮去 SSH 守卫 + 任务状态改用 process 字段展示 ([#294](https://github.com/tomturing/hci-troubleshoot-platform/issues/294)) ([c428965](https://github.com/tomturing/hci-troubleshoot-platform/commit/c428965e44da510b05b71967d364a85e67180a0c))
* 升级 fastapi 版本以兼容 pydantic-ai 依赖 ([#303](https://github.com/tomturing/hci-troubleshoot-platform/issues/303)) ([bbe59a3](https://github.com/tomturing/hci-troubleshoot-platform/commit/bbe59a3d2c46f62cb31b75425add381c3e2b7282))
* 升级 httpx 版本以兼容 pydantic-ai 依赖 ([#302](https://github.com/tomturing/hci-troubleshoot-platform/issues/302)) ([64afda0](https://github.com/tomturing/hci-troubleshoot-platform/commit/64afda07882b12d992300bbc14bac6b1531919cc))
* 完全禁用 Docker BuildKit 缓存（no-cache: true） ([#317](https://github.com/tomturing/hci-troubleshoot-platform/issues/317)) ([8418682](https://github.com/tomturing/hci-troubleshoot-platform/commit/84186823b62d8f391fb553e8dd1b8248a2eda5b2))
* 彻底修复AI空白聊天气泡问题，重构conversations路由流式接收为并发合并队列模型 ([#358](https://github.com/tomturing/hci-troubleshoot-platform/issues/358)) ([7c53c0c](https://github.com/tomturing/hci-troubleshoot-platform/commit/7c53c0c99049d0c4e31403d562776b79423f1516))
* 彻底解决 HTP S0 意图卡片确认无响应与已选高亮刷新持久化问题 ([#360](https://github.com/tomturing/hci-troubleshoot-platform/issues/360)) ([aa49fad](https://github.com/tomturing/hci-troubleshoot-platform/commit/aa49fad4b9820be37cab70a07674141c9f6b16b5))
* 禁用 Docker provenance 和 sbom 避免 BuildKit 远程缓存 ([#316](https://github.com/tomturing/hci-troubleshoot-platform/issues/316)) ([70b6e48](https://github.com/tomturing/hci-troubleshoot-platform/commit/70b6e48055727c14f4352a36d7c1044701882091))
* 补充 api-gateway 分类导出代理路由 ([#367](https://github.com/tomturing/hci-troubleshoot-platform/issues/367)) ([4f537ab](https://github.com/tomturing/hci-troubleshoot-platform/commit/4f537ab74ce906d651ffa03afb498c76cb0076d2))


### ♻️ 代码重构

* agent-service 方案B重构 + KBD 统一命名 ([#325](https://github.com/tomturing/hci-troubleshoot-platform/issues/325)) ([9642e48](https://github.com/tomturing/hci-troubleshoot-platform/commit/9642e486b912173c5db0114da13ab9ddb261a510))
* brain→agent 概念全量对齐 + PaiAgentAdapter + requirements→pyproject ([#307](https://github.com/tomturing/hci-troubleshoot-platform/issues/307)) ([35ad8ac](https://github.com/tomturing/hci-troubleshoot-platform/commit/35ad8ac24445709390338e54a2e076f351ee937a))
* **kb-service:** 简化 SOP 决策树 API 响应格式 ([#324](https://github.com/tomturing/hci-troubleshoot-platform/issues/324)) ([4333fb9](https://github.com/tomturing/hci-troubleshoot-platform/commit/4333fb9c262da3ac5219f56170486ff8396caaa6))
* KBD 图片分类由 Vision LLM 直接输出 TYPE+BACKGROUND ([#374](https://github.com/tomturing/hci-troubleshoot-platform/issues/374)) ([e6875e3](https://github.com/tomturing/hci-troubleshoot-platform/commit/e6875e33328b0590691c6e36e7317f6afaaea01a))
* ShellResult → ExecResult，修正架构命名一致性 ([#345](https://github.com/tomturing/hci-troubleshoot-platform/issues/345)) ([74dc8e5](https://github.com/tomturing/hci-troubleshoot-platform/commit/74dc8e5390f08fb49f8fc33663890d33dca05917))
* **sop:** 新增 SOP 模板校验体系——行号追踪、配置驱动验证规则、前端校验问题弹窗 ([#334](https://github.com/tomturing/hci-troubleshoot-platform/issues/334)) ([d07f7a1](https://github.com/tomturing/hci-troubleshoot-platform/commit/d07f7a10118486ba39cbdd81309adf3be85196f3))
* 后端代码整合与残留清理 ([#312](https://github.com/tomturing/hci-troubleshoot-platform/issues/312)) ([f889fd4](https://github.com/tomturing/hci-troubleshoot-platform/commit/f889fd4e9af20371a8b4fa8f0aa4c343ce022719))
* 架构重构 — 残留代码清理、可观测性模块重组、docs/agent 目录对齐 ([#304](https://github.com/tomturing/hci-troubleshoot-platform/issues/304)) ([2e0372a](https://github.com/tomturing/hci-troubleshoot-platform/commit/2e0372a44e9b25461e3b16270fc1a6809509590c))
* 移除 OpenClaw/ProductionClaw/LearningClaw 配置 ([#314](https://github.com/tomturing/hci-troubleshoot-platform/issues/314)) ([666fc0b](https://github.com/tomturing/hci-troubleshoot-platform/commit/666fc0b7b77affec6bb8cc322071ff8fa1c88ee8))
* 重构目录结构，迁移 evaluation 和 kbd 模块 ([#300](https://github.com/tomturing/hci-troubleshoot-platform/issues/300)) ([2e03ebd](https://github.com/tomturing/hci-troubleshoot-platform/commit/2e03ebd1c348fc1226069d88a055675160e348e8))


### 📝 文档

* 恢复被误删的设计文档 ([#342](https://github.com/tomturing/hci-troubleshoot-platform/issues/342)) ([3d54432](https://github.com/tomturing/hci-troubleshoot-platform/commit/3d54432e60c0296ca78eb7b2768751ea26fd281b))
* 统一 SOP Agent 阶段文档格式规范 ([#292](https://github.com/tomturing/hci-troubleshoot-platform/issues/292)) ([a6d0ef1](https://github.com/tomturing/hci-troubleshoot-platform/commit/a6d0ef193aadc147a3927da3bf8cbf17270411e4))

## [Unreleased]

### 🐛 Bug 修复

* **fallback-assistant-type:** 修复 `OPS_AGENT_FALLBACK_ASSISTANT_TYPE` 默认值使用模型名 `"glm-5"` 而非注册表 key，导致 ops-agent/pydantic-ai 降级时抛出 `AgentUnavailableError`；同步修复 `agent_router.py` 硬编码降级类型及 `conversation_service.py` 兜底返回未注册类型 `openclaw`，统一改为 `"htp-agent"`

### ♻️ 重构

* **[PR-B] agent-service + eval-service 服务拆分**：将 conversation-service 中的 AI 推理引擎提取为独立 `agent-service`（端口 8005），将评分/统计逻辑提取为独立 `eval-service`（端口 8007）。conversation-service 通过 `AgentClient` HTTP/SSE 委托推理任务，不再直接依赖 AgentRouter/GLMClient/ReactExecutor 等组件。新增 Helm 模板（agent-service、eval-service）和 CI 构建矩阵。

## [2.11.0](https://github.com/tomturing/hci-troubleshoot-platform/compare/v2.10.0...v2.11.0) (2026-05-16)


### ✨ 新功能

* **custom-ui:** 命令自动执行功能 v0.23 ([#276](https://github.com/tomturing/hci-troubleshoot-platform/issues/276)) ([acd1d16](https://github.com/tomturing/hci-troubleshoot-platform/commit/acd1d16673d78896ae8ef74035d6dadef71911af))
* **frontend:** 工具栏重排、终端历史按钮移入 TerminalPanel、采集命令更新 ([#286](https://github.com/tomturing/hci-troubleshoot-platform/issues/286)) ([87cc85f](https://github.com/tomturing/hci-troubleshoot-platform/commit/87cc85fd2ce8fde500dd165464d47b8c03a9fd1a))
* **ops-agent:** 新增 ops-web NodePort Service ([#271](https://github.com/tomturing/hci-troubleshoot-platform/issues/271)) ([5a1e580](https://github.com/tomturing/hci-troubleshoot-platform/commit/5a1e580a45f9aa52f2acdaca6f2b7d33f2fd238e))
* **ops-agent:** 新增 ops-web sidecar 容器自动启动 Streamlit ([#272](https://github.com/tomturing/hci-troubleshoot-platform/issues/272)) ([fcd3edf](https://github.com/tomturing/hci-troubleshoot-platform/commit/fcd3edfa9ffd5691e63513a00014b76b1e5e7d6a))
* 添加意图识别评估脚本 ([#289](https://github.com/tomturing/hci-troubleshoot-platform/issues/289)) ([b8ab91c](https://github.com/tomturing/hci-troubleshoot-platform/commit/b8ab91ca746315a1e91f147c921feac0e1b2eb52))


### 🐛 Bug 修复

* **api-gateway:** 新增 GET resume-stream 代理路由，修复交互选项点击后无续写（404） ([#280](https://github.com/tomturing/hci-troubleshoot-platform/issues/280)) ([3a3bd06](https://github.com/tomturing/hci-troubleshoot-platform/commit/3a3bd069b9acd8f41fe6cc1923afac8cc74f4725))
* **conversation:** ops-agent 会话刷新后 409 自动终止旧 prompt 并重试，防止降级到备用助手 ([#278](https://github.com/tomturing/hci-troubleshoot-platform/issues/278)) ([359e2e3](https://github.com/tomturing/hci-troubleshoot-platform/commit/359e2e3c15eb012efc46d86122d9c1c4f821e9ca))
* **environment:** 修正 acli 环境采集字段映射与前端展示 ([#285](https://github.com/tomturing/hci-troubleshoot-platform/issues/285)) ([1862c28](https://github.com/tomturing/hci-troubleshoot-platform/commit/1862c2845b1a2938096846f3841c7126905a8e68))
* **frontend:** loadConversationHistory 补充场景A——ops-agent 生成中途刷新自动 resume ([#283](https://github.com/tomturing/hci-troubleshoot-platform/issues/283)) ([be5674e](https://github.com/tomturing/hci-troubleshoot-platform/commit/be5674e3088af05b25002bc7a4175c6cde9ccefc))
* **frontend:** 自由文本提交后同步禁用选项按钮（4+1模式） ([#268](https://github.com/tomturing/hci-troubleshoot-platform/issues/268)) ([e5ffa1c](https://github.com/tomturing/hci-troubleshoot-platform/commit/e5ffa1ce7743da2a2af85096693b349781cf438e))
* ops-agent 刷新后上下文丢失完整修复（前端+后端+部署） ([#284](https://github.com/tomturing/hci-troubleshoot-platform/issues/284)) ([fb66c8b](https://github.com/tomturing/hci-troubleshoot-platform/commit/fb66c8bad9e52128a39c205e230ef86b62237d7b))
* **ops-agent:** 启动脚本用 Python 代替 curl 检查健康 ([#275](https://github.com/tomturing/hci-troubleshoot-platform/issues/275)) ([6ec6d97](https://github.com/tomturing/hci-troubleshoot-platform/commit/6ec6d974e11dbb2d1f0d6c16787ab99baca161f1))
* **ops-agent:** 设置 HOME=/app 解决 Streamlit 权限问题 ([#270](https://github.com/tomturing/hci-troubleshoot-platform/issues/270)) ([0a02497](https://github.com/tomturing/hci-troubleshoot-platform/commit/0a02497066c987f7cd1e5fbf17dd35aa55129b7b))
* **resume-stream:** 修复 Copilot 审查发现的5个代码质量问题 ([#281](https://github.com/tomturing/hci-troubleshoot-platform/issues/281)) ([7789a5f](https://github.com/tomturing/hci-troubleshoot-platform/commit/7789a5fe686be245a47acb8c983f5ea6c5ffd664))
* 修复 interactive_request 历史记录刷新后气泡内容为空的问题 ([#277](https://github.com/tomturing/hci-troubleshoot-platform/issues/277)) ([71181df](https://github.com/tomturing/hci-troubleshoot-platform/commit/71181df0afad1c2e521edf069a179cc16d2a0f93))
* 修复4个独立Bug：resume竞态/interactive落库竞态/delete-json参数/glm-5降级 ([#282](https://github.com/tomturing/hci-troubleshoot-platform/issues/282)) ([897ce8b](https://github.com/tomturing/hci-troubleshoot-platform/commit/897ce8b8ad10bb024f25ccc45e4ed34e358b0550))
* 修复交互卡片响应后无续写内容及发消息降级备用助手的双 Bug ([#279](https://github.com/tomturing/hci-troubleshoot-platform/issues/279)) ([090d48d](https://github.com/tomturing/hci-troubleshoot-platform/commit/090d48d571c07bcfc93f22138b91e3956c4f42f8))


### ♻️ 代码重构

* **ops-agent:** 回滚 sidecar 方案，改用单容器方案 ([#274](https://github.com/tomturing/hci-troubleshoot-platform/issues/274)) ([ee3fa99](https://github.com/tomturing/hci-troubleshoot-platform/commit/ee3fa99ca9928bb11d80ae304eafa6548ff3e53e))


### 📝 文档

* 添加 sop-agent 完整阶段分析文档 ([#290](https://github.com/tomturing/hci-troubleshoot-platform/issues/290)) ([f8ddb17](https://github.com/tomturing/hci-troubleshoot-platform/commit/f8ddb1710d924128baaa3f0f41482413f29d6b6b))
* 补充部署事件、知识库与任务文档 ([#288](https://github.com/tomturing/hci-troubleshoot-platform/issues/288)) ([e362c51](https://github.com/tomturing/hci-troubleshoot-platform/commit/e362c515ea09de31cf2aa7f56b408ddad60f9e04))
* 重命名 ops-agent-internals 目录为 ops-agent，文件名中文规范化 ([#291](https://github.com/tomturing/hci-troubleshoot-platform/issues/291)) ([744698b](https://github.com/tomturing/hci-troubleshoot-platform/commit/744698bffde06487de78d774265e079a44c5ed04))

## [2.10.0](https://github.com/tomturing/hci-troubleshoot-platform/compare/v2.9.0...v2.10.0) (2026-05-10)


### ✨ 新功能

* **custom-ui:** interactive_request 弹框改为对话气泡，命令块正常渲染 ([#264](https://github.com/tomturing/hci-troubleshoot-platform/issues/264)) ([25d0fb0](https://github.com/tomturing/hci-troubleshoot-platform/commit/25d0fb0e0f231fc9ece8559bd521f93081658dea))
* **frontend:** 交互选项提交后保持显示，提取 InteractiveOptions 共用组件 ([#267](https://github.com/tomturing/hci-troubleshoot-platform/issues/267)) ([f8ef9f6](https://github.com/tomturing/hci-troubleshoot-platform/commit/f8ef9f65278767e18e7add34ca6d92584281dc6b))
* **helm:** ops-agent Deployment 支持自定义滚动更新策略 ([#265](https://github.com/tomturing/hci-troubleshoot-platform/issues/265)) ([db99f72](https://github.com/tomturing/hci-troubleshoot-platform/commit/db99f7247f6a4f0bedcbcc34648b20fb7c356491))
* **ops-agent:** interactive_request/response 全链路落库到 message 表 ([#262](https://github.com/tomturing/hci-troubleshoot-platform/issues/262)) ([515c05b](https://github.com/tomturing/hci-troubleshoot-platform/commit/515c05b1701889d00b40c1b606c529d989d013da))


### 🐛 Bug 修复

* 修复 OTLP gRPC 端点 scheme 处理问题 ([#266](https://github.com/tomturing/hci-troubleshoot-platform/issues/266)) ([f70dde0](https://github.com/tomturing/hci-troubleshoot-platform/commit/f70dde0e0337137315709fea701040f92855b73e))

## [2.9.0](https://github.com/tomturing/hci-troubleshoot-platform/compare/v2.8.0...v2.9.0) (2026-05-09)


### ✨ 新功能

* **brain:** ops-agent ACP REST 全链路交互集成（T-E1～T-E7 + BUG-1 修复） ([#254](https://github.com/tomturing/hci-troubleshoot-platform/issues/254)) ([ec654c8](https://github.com/tomturing/hci-troubleshoot-platform/commit/ec654c86f383279db91daa2041043b149cba804d))


### 🐛 Bug 修复

* **api-gateway:** 新增 interactive-response 路由代理（RC-5） ([#259](https://github.com/tomturing/hci-troubleshoot-platform/issues/259)) ([fc592b5](https://github.com/tomturing/hci-troubleshoot-platform/commit/fc592b57bcd017a10cf447a1d07b57f201880122))
* **brain:** ops-agent 未启用时返回友好提示而非报错 ([#253](https://github.com/tomturing/hci-troubleshoot-platform/issues/253)) ([fcb83e7](https://github.com/tomturing/hci-troubleshoot-platform/commit/fcb83e73b03a3fbcde37880a9406f168d6e51f5f))
* **ci:** 用 sync-env-repo-tags.sh 统一同步逻辑，修复 opsAgent tag 被覆盖问题 ([#260](https://github.com/tomturing/hci-troubleshoot-platform/issues/260)) ([f876372](https://github.com/tomturing/hci-troubleshoot-platform/commit/f876372678632625c810c16d8a0fa010d8d339c1))
* **conversation-service:** ops-agent 超时/fallback/glm-5 三项修复 ([#257](https://github.com/tomturing/hci-troubleshoot-platform/issues/257)) ([5013956](https://github.com/tomturing/hci-troubleshoot-platform/commit/50139563b2b476dabfbc93b4add6dda9955a7489))
* **frontend:** pnpm install 添加 --ignore-scripts=false 解决构建失败 ([#258](https://github.com/tomturing/hci-troubleshoot-platform/issues/258)) ([744e743](https://github.com/tomturing/hci-troubleshoot-platform/commit/744e74350f6b8a0f13a6baa52fb016a8c58c5739))
* **ops-agent:** 修复空响应根因 + 前端单元测试 CI ([#251](https://github.com/tomturing/hci-troubleshoot-platform/issues/251)) ([a7116df](https://github.com/tomturing/hci-troubleshoot-platform/commit/a7116dfee7363eaed7262f305a1185352d87d57a))


### 📝 文档

* **ops-agent:** 新增模块设计文档，基于源码深度分析 ([#255](https://github.com/tomturing/hci-troubleshoot-platform/issues/255)) ([56d661f](https://github.com/tomturing/hci-troubleshoot-platform/commit/56d661ff58cc99f265f13fd7b07f20d70f9ccbf7))
* **ops-agent:** 添加手动测试方案文档 ([#256](https://github.com/tomturing/hci-troubleshoot-platform/issues/256)) ([26d6388](https://github.com/tomturing/hci-troubleshoot-platform/commit/26d63880041a22b331bad64b462eafd829ec68bd))

## [Unreleased]

### ✨ 新功能

* **conversation-service/frontend:** ops-agent 弹框交互内容（interactive_request/interactive_response）落库到 message 表，支持对话历史查看；前端 `ChatMessage` 新增 `metadata` 字段映射，`InteractiveRequestCard` 提交选项时携带 `optionLabel` 便于可读落库

### 🧪 测试

* **conversation-service:** 新增 10 个单元测试，覆盖 `_format_interactive_request_content`、`_format_interactive_response_content`、`submit_interactive_response` 落库全路径（含适配器不可用时不落库的负向场景）

### 🐛 Bug 修复

* **ci:** 修复 `auto-deploy-non-prod` job 内联 `sed` 绕过 `BLOCKED_SERVICES` 保护导致 `opsAgent.tag` 被 htp CI tag 错误覆盖的问题 ([#260](https://github.com/tomturing/hci-troubleshoot-platform/pull/260))
* **ci/scripts:** 修复 `update_db_migrate_image` 使用错误结构（单行 URL）匹配，实际 values.yaml 为嵌套 `image.tag` 结构，导致 dbMigrate 从未被正确更新 ([#260](https://github.com/tomturing/hci-troubleshoot-platform/pull/260))

### ♻️ 重构

* **ci:** `auto-deploy-non-prod` job 改为调用 `scripts/ops/sync-env-repo-tags.sh`，消除内联重复逻辑；`env-repo-sync.yml`（手动触发）与 CI 自动触发共用同一脚本 ([#260](https://github.com/tomturing/hci-troubleshoot-platform/pull/260))
* **scripts:** `sync-env-repo-tags.sh` 新增 `SKIP_DB_MIGRATE` 环境变量、`set -euo pipefail` 严格模式 ([#260](https://github.com/tomturing/hci-troubleshoot-platform/pull/260))

——session/done 无文本内容时抛出 `BrainUnavailableError`，触发 HTP fallback，消除空白气泡 ([#251](https://github.com/tomturing/hci-troubleshoot-platform/pull/251))
* **conversation-service:** 修正 `/interactive-response` 接口注释 404→503，日志文案"已丢就"→"已丢弃/已降级" ([#251](https://github.com/tomturing/hci-troubleshoot-platform/pull/251))
* **frontend:** 修正 `InteractiveRequestCard` metadata 字段类型为 `InteractiveRequestMetadata`，消除 vue-tsc strict 模式类型错误；`@pinia/testing` 降级至 `^0.1.7` 与 pinia 2.x 兼容 ([#251](https://github.com/tomturing/hci-troubleshoot-platform/pull/251))

### 🧪 测试

* **conversation-service:** 新增 `test_ops_agent_adapter.py`（6个单元测试），覆盖 `_consume_events` 所有关键路径 ([#251](https://github.com/tomturing/hci-troubleshoot-platform/pull/251))
* **ci:** 新增 `frontend-unit-test` job，`unit-tests` job 依赖前端测试通过 ([#251](https://github.com/tomturing/hci-troubleshoot-platform/pull/251))

## [2.8.0](https://github.com/tomturing/hci-troubleshoot-platform/compare/v2.7.0...v2.8.0) (2026-05-08)


### ✨ 新功能

* **brain:** ops-agent ACP REST 客户端集成 + OOMKilled 修复 + BrainInteractiveRequest ([#249](https://github.com/tomturing/hci-troubleshoot-platform/issues/249)) ([0a9e02d](https://github.com/tomturing/hci-troubleshoot-platform/commit/0a9e02d86838d0e5f723e71a938ceae1c05f53f3))
* **brain:** T-E6/T-E7 ops-agent 交互卡片全链路实现 ([#250](https://github.com/tomturing/hci-troubleshoot-platform/issues/250)) ([84777fb](https://github.com/tomturing/hci-troubleshoot-platform/commit/84777fbc85ee5861a8dcb7f12439799ebfb2486e))


### 🐛 Bug 修复

* htp 助手选择恢复 + 大脑诊断检出质量 P0-P3 修复 ([#248](https://github.com/tomturing/hci-troubleshoot-platform/issues/248)) ([1b7bccb](https://github.com/tomturing/hci-troubleshoot-platform/commit/1b7bccbfae5c01000ad06098f73108ae83605a20))
* ops-agent 使用 imagePullPolicy: Always ([#242](https://github.com/tomturing/hci-troubleshoot-platform/issues/242)) ([6acb188](https://github.com/tomturing/hci-troubleshoot-platform/commit/6acb18840a494d2634f39933fd7c6742287babd7))
* ops-agent 镜像使用独立 registry 不拼接 global.imageRegistry ([#240](https://github.com/tomturing/hci-troubleshoot-platform/issues/240)) ([b059f4e](https://github.com/tomturing/hci-troubleshoot-platform/commit/b059f4e94812456fb8165a281671677c37e531c5))
* **ops-agent:** SOP 数据 HostPath 挂载方案 ([#245](https://github.com/tomturing/hci-troubleshoot-platform/issues/245)) ([5637782](https://github.com/tomturing/hci-troubleshoot-platform/commit/5637782bb4fb8a16c5629a542fde3208831014a2))
* **ops-agent:** 修复 Helm template imagePullPolicy YAML parse 错误 ([#246](https://github.com/tomturing/hci-troubleshoot-platform/issues/246)) ([bead216](https://github.com/tomturing/hci-troubleshoot-platform/commit/bead216f8bb6039920edb8ee2c863802629970d9))
* **scheduler:** 修复助手选择器可用性判断 Bug + ops-agent 注册 ([#243](https://github.com/tomturing/hci-troubleshoot-platform/issues/243)) ([f48677d](https://github.com/tomturing/hci-troubleshoot-platform/commit/f48677d873779e186d7f9629e519f49e928f984b))


### 📝 文档

* ops-agent 手动更新 Skill + 跨仓库联动方案设计 ([#244](https://github.com/tomturing/hci-troubleshoot-platform/issues/244)) ([e213225](https://github.com/tomturing/hci-troubleshoot-platform/commit/e21322563a4725e5773d4b2a14478d3e304de6e9))

## [2.7.0](https://github.com/tomturing/hci-troubleshoot-platform/compare/v2.6.0...v2.7.0) (2026-04-29)


### ✨ 新功能

* **conversation:** Phase 1 大脑可选——BrainPort/Adapter/Router 架构 ([#238](https://github.com/tomturing/hci-troubleshoot-platform/issues/238)) ([8ccbc67](https://github.com/tomturing/hci-troubleshoot-platform/commit/8ccbc67d5bb3ee9ec0bbb4a1206b2a6bee973586))
* **helm:** ops-agent 大脑服务 Helm 部署配置（dashscope glm-5） ([#237](https://github.com/tomturing/hci-troubleshoot-platform/issues/237)) ([7a747e5](https://github.com/tomturing/hci-troubleshoot-platform/commit/7a747e56f38266fb14b463db12cdeac64d0fbf82))


### 🐛 Bug 修复

* **conversation-service:** 探针改用分级健康检查端点 ([#230](https://github.com/tomturing/hci-troubleshoot-platform/issues/230)) ([d4ca503](https://github.com/tomturing/hci-troubleshoot-platform/commit/d4ca503a70474b4dd6fc6508b23bef30e66991bf))
* **data:** 彻底删除 Alembic 熔断器，解决配置冲突 ([#231](https://github.com/tomturing/hci-troubleshoot-platform/issues/231)) ([4e6ae44](https://github.com/tomturing/hci-troubleshoot-platform/commit/4e6ae443380c77feb3faf46f8662fa5b7239c98c))
* **deploy:** 修复 ArgoCD Hook 并统一 prod/staging HTTPS 基线 ([#234](https://github.com/tomturing/hci-troubleshoot-platform/issues/234)) ([9f6fbc9](https://github.com/tomturing/hci-troubleshoot-platform/commit/9f6fbc9f30a36df7289c733f461e449d5ff2ab8e))
* **frontend:** no-SSH 流程 completeCaseCreationFlow 因 currentCase 为 null 导致 createConversation 失败 ([#239](https://github.com/tomturing/hci-troubleshoot-platform/issues/239)) ([446c4a4](https://github.com/tomturing/hci-troubleshoot-platform/commit/446c4a4be6f36057f6166ae612a50356f6c5fb1a))
* **ingress:** Grafana Ingress 支持 TLS 时自动切换到 websecure 入口 ([#229](https://github.com/tomturing/hci-troubleshoot-platform/issues/229)) ([4c45d74](https://github.com/tomturing/hci-troubleshoot-platform/commit/4c45d74820578dc01059c7df79a9d740d66da784))
* **ingress:** 支持 TLS 时自动切换到 websecure 入口 ([#227](https://github.com/tomturing/hci-troubleshoot-platform/issues/227)) ([c78e3ac](https://github.com/tomturing/hci-troubleshoot-platform/commit/c78e3ac70d85a9fb9fc64c209a23777d38d652ac))
* **terminal_bridge:** 修正 CORS 头使用请求 Origin 回填 ([#226](https://github.com/tomturing/hci-troubleshoot-platform/issues/226)) ([97c6c2e](https://github.com/tomturing/hci-troubleshoot-platform/commit/97c6c2eae13157e3893e33cfc926d89421066d44))
* **terminal_bridge:** 添加 CORS 头支持 Chrome Private Network Access ([#225](https://github.com/tomturing/hci-troubleshoot-platform/issues/225)) ([2a59b5c](https://github.com/tomturing/hci-troubleshoot-platform/commit/2a59b5cb7b269dd9a324f4a1d150a15c2183103d))


### 📝 文档

* Phase 1 大脑可选集成规范化文档 ([#236](https://github.com/tomturing/hci-troubleshoot-platform/issues/236)) ([6a39488](https://github.com/tomturing/hci-troubleshoot-platform/commit/6a39488b8f0bf2e4b5aff674328e3ef026e1792e))
* 更新部署架构文档，补充完整端口映射和环境说明 ([#233](https://github.com/tomturing/hci-troubleshoot-platform/issues/233)) ([c501d6e](https://github.com/tomturing/hci-troubleshoot-platform/commit/c501d6e52188b8d428290e91e66c1e69a0104021))
* 添加 D-006 GitHub PAT 失效导致镜像拉取失败避坑指南 ([#223](https://github.com/tomturing/hci-troubleshoot-platform/issues/223)) ([bb19d9e](https://github.com/tomturing/hci-troubleshoot-platform/commit/bb19d9e2ce90693d5097e249a00b6a64b1278f92))
* 补充 D-007 易踩坑说明，明确 CORS 头仅在 HTTPS 场景有效 ([#228](https://github.com/tomturing/hci-troubleshoot-platform/issues/228)) ([1dcd368](https://github.com/tomturing/hci-troubleshoot-platform/commit/1dcd368d23cf6509ba8c4872929c9545ce629b85))

## [2.6.0](https://github.com/tomturing/hci-troubleshoot-platform/compare/v2.5.0...v2.6.0) (2026-04-26)


### ✨ 新功能

* **argocd:** 统一dev/staging ArgoCD App of Apps架构 ([#221](https://github.com/tomturing/hci-troubleshoot-platform/issues/221)) ([569010e](https://github.com/tomturing/hci-troubleshoot-platform/commit/569010e46ed3b40a7c9c0fb5c99ebff9865fe93d))
* SSH UX 全场景重构 - CaseCreateDialog 6视图状态机 ([#204](https://github.com/tomturing/hci-troubleshoot-platform/issues/204)) ([0a8bdc6](https://github.com/tomturing/hci-troubleshoot-platform/commit/0a8bdc61ba334695f3760f04a641ffed73cec2b3))
* SSH UX 全场景重构 - CaseCreateDialog 6视图状态机 ([#205](https://github.com/tomturing/hci-troubleshoot-platform/issues/205)) ([39558d5](https://github.com/tomturing/hci-troubleshoot-platform/commit/39558d520ce0616b99271ac7b9dbd6197dbc5b15))
* 新增 Prompt 审计 Dashboard 和上下文可观测性文档 ([#210](https://github.com/tomturing/hci-troubleshoot-platform/issues/210)) ([85f78c4](https://github.com/tomturing/hci-troubleshoot-platform/commit/85f78c4f39b5fef498016f5dffa0b96324cdf5b6))
* 添加 k8s-routing-bypass 脚本修复 Clash TUN 下 Pod DNS 问题 ([#222](https://github.com/tomturing/hci-troubleshoot-platform/issues/222)) ([5a4be53](https://github.com/tomturing/hci-troubleshoot-platform/commit/5a4be5312592b5af82cd58e1278368fe0e47a0af))
* 终端操作录制功能 (Task 42) [WIP] ([#211](https://github.com/tomturing/hci-troubleshoot-platform/issues/211)) ([6d9c3fc](https://github.com/tomturing/hci-troubleshoot-platform/commit/6d9c3fca88c3f79b14fcd2611679ee36eb7b2cfd))


### 🐛 Bug 修复

* **admin:** 修复分类详情页 UI 三处问题（对齐/命中次数/Markdown渲染） ([#200](https://github.com/tomturing/hci-troubleshoot-platform/issues/200)) ([2dafd46](https://github.com/tomturing/hci-troubleshoot-platform/commit/2dafd465e1e25efc24f95860082562b5ecf0c1bf))
* **argocd:** PreSync Hook 镜像改为 bitnami/kubectl:1.31 ([#195](https://github.com/tomturing/hci-troubleshoot-platform/issues/195)) ([6311d95](https://github.com/tomturing/hci-troubleshoot-platform/commit/6311d9574c413148b90f53b85ae2a5b77c26c0d2))
* **cluster+s0:** Issue A 集群数据解析错误 + Issue B S0 提前 confirm ([#217](https://github.com/tomturing/hci-troubleshoot-platform/issues/217)) ([f5d60ee](https://github.com/tomturing/hci-troubleshoot-platform/commit/f5d60ee1b6b8032f5217225384b0a087f6bfaaea))
* **frontend:** 终端历史强制刷新 + 选项置灰 + 以上都不是输入框 ([#220](https://github.com/tomturing/hci-troubleshoot-platform/issues/220)) ([825850d](https://github.com/tomturing/hci-troubleshoot-platform/commit/825850d508e8f886498997ea98f8097ca8821181))
* **s0+terminal-replay:** S0→S1 AI流程断开 + 终端回放导航失效 ([#219](https://github.com/tomturing/hci-troubleshoot-platform/issues/219)) ([7afdf19](https://github.com/tomturing/hci-troubleshoot-platform/commit/7afdf19649cb6af3aae7cdb7880896cd2f3b018c))
* SSH 连接日志增强，用于排查前端无输出问题 ([#194](https://github.com/tomturing/hci-troubleshoot-platform/issues/194)) ([5a1f8e5](https://github.com/tomturing/hci-troubleshoot-platform/commit/5a1f8e5059e7495cd4346a06c84c85eae7e11183))
* SSH 采集超时和 AI 对话无响应问题 ([#207](https://github.com/tomturing/hci-troubleshoot-platform/issues/207)) ([c808e68](https://github.com/tomturing/hci-troubleshoot-platform/commit/c808e68a124c99ad06ddf1f386a3eac944c463d4))
* SSH 集成体验修复 - upsert机制/统一入口/SshFlowPanel重构 ([#203](https://github.com/tomturing/hci-troubleshoot-platform/issues/203)) ([c22a9e0](https://github.com/tomturing/hci-troubleshoot-platform/commit/c22a9e0fb3fb12876a78d2c91d68de3645e25357))
* SSH 集成创建工单流程增强 - 解决卡住问题并新增排查日志 ([#202](https://github.com/tomturing/hci-troubleshoot-platform/issues/202)) ([2b684ca](https://github.com/tomturing/hci-troubleshoot-platform/commit/2b684cadda0d884cebaf09d93ed739fd96de4795))
* 修复 ArgoCD PreSync Hook 镜像版本无效问题 ([#196](https://github.com/tomturing/hci-troubleshoot-platform/issues/196)) ([109064b](https://github.com/tomturing/hci-troubleshoot-platform/commit/109064b2e3e12afccac21188dd073f78d03b8940))
* 修复 Copilot Review 提出的 15 个问题 ([#206](https://github.com/tomturing/hci-troubleshoot-platform/issues/206)) ([2e6a3d9](https://github.com/tomturing/hci-troubleshoot-platform/commit/2e6a3d9ffac1a7a4c2224176acff4b8b37e52e87))
* 修复 PreSync Hook 镜像不含 shell 问题 ([#197](https://github.com/tomturing/hci-troubleshoot-platform/issues/197)) ([7aa2663](https://github.com/tomturing/hci-troubleshoot-platform/commit/7aa266366a03b08d4d84b2acf23a5d0a86e10cab))
* 修复 S0 Prompt Segment 4 为空问题 ([#209](https://github.com/tomturing/hci-troubleshoot-platform/issues/209)) ([8303fad](https://github.com/tomturing/hci-troubleshoot-platform/commit/8303fadede918b9f61d369bcbc5dfe9bc888cf68))
* 修复分类管理页面三处 Bug（API路径/排序/对齐） ([#193](https://github.com/tomturing/hci-troubleshoot-platform/issues/193)) ([e85cf0d](https://github.com/tomturing/hci-troubleshoot-platform/commit/e85cf0d6341958c407ce57e0bdddedefd71a72f8))
* 修复前端 UX 五个问题（SSH采集/工单badge/AI无响应/环境数据） ([#208](https://github.com/tomturing/hci-troubleshoot-platform/issues/208)) ([d1d20d1](https://github.com/tomturing/hci-troubleshoot-platform/commit/d1d20d1265ec61033d3969ef09f3f99bff306774))
* 修复工单状态流转、S0→S1 诊断卡死及终端录制无法写库四处缺陷 ([#215](https://github.com/tomturing/hci-troubleshoot-platform/issues/215)) ([893268f](https://github.com/tomturing/hci-troubleshoot-platform/commit/893268fadbaf8c60f8d079568906ba5eeedb1efa))
* 修复环境数据全链路字段映射错误及SSH终端显示异常（B1-B5） ([#212](https://github.com/tomturing/hci-troubleshoot-platform/issues/212)) ([c65c8a4](https://github.com/tomturing/hci-troubleshoot-platform/commit/c65c8a48644f711f4c3d09c0c0ad6e0cd8ecfee3))
* 修复环境数据统计和显示字段不一致问题 ([#214](https://github.com/tomturing/hci-troubleshoot-platform/issues/214)) ([bbb6dc5](https://github.com/tomturing/hci-troubleshoot-platform/commit/bbb6dc524b56b7e332366615843ae2139485c888))
* 修复终端操作接口500、集群信息未知、SSH配置恢复及S0选项渲染 ([#216](https://github.com/tomturing/hci-troubleshoot-platform/issues/216)) ([41bee8c](https://github.com/tomturing/hci-troubleshoot-platform/commit/41bee8c74a81be57493c856e4cbaf2d0349eb44a))
* 恢复全局SSH连接方法，修复合并冲突丢失的代码 ([#191](https://github.com/tomturing/hci-troubleshoot-platform/issues/191)) ([93164ea](https://github.com/tomturing/hci-troubleshoot-platform/commit/93164ea6ac8d61a607c98b4de4836027241088dc))
* 根治 Issue1/2/3 三个生产 Bug ([#218](https://github.com/tomturing/hci-troubleshoot-platform/issues/218)) ([3ac78af](https://github.com/tomturing/hci-troubleshoot-platform/commit/3ac78af4570fafba5ff274fe656b41b7b5318f4d))
* 补充 api-gateway 缺失的 sqlalchemy 和 asyncpg 依赖 ([#213](https://github.com/tomturing/hci-troubleshoot-platform/issues/213)) ([74ef599](https://github.com/tomturing/hci-troubleshoot-platform/commit/74ef5991fea6216a986700e64b21940e55c30be1))


### ♻️ 代码重构

* ArgoCD 架构重构 - 分离 Root Application 解决循环引用问题 ([#199](https://github.com/tomturing/hci-troubleshoot-platform/issues/199)) ([89c3213](https://github.com/tomturing/hci-troubleshoot-platform/commit/89c32130f3b0e278f447527745abb1ae7cff6b80))
* SSH 连接架构重构 - 全局统一管理 + Bridge刷新 + UX优化 ([#189](https://github.com/tomturing/hci-troubleshoot-platform/issues/189)) ([d07b161](https://github.com/tomturing/hci-troubleshoot-platform/commit/d07b16100dd262c2cb21455c90be9760e6ab46db))
* 拆分 argocd-ops RBAC 至独立 Application 解决同步顺序依赖 ([#198](https://github.com/tomturing/hci-troubleshoot-platform/issues/198)) ([1c18cff](https://github.com/tomturing/hci-troubleshoot-platform/commit/1c18cff68d33f4aa99694ac2ba56169602037c31))


### 📝 文档

* 客户端设计.md v1.4、对话设计.md v1.5 同步变更历史 ([3ac78af](https://github.com/tomturing/hci-troubleshoot-platform/commit/3ac78af4570fafba5ff274fe656b41b7b5318f4d))
* 对话任务.md 追加 BUG 修复记录 ([825850d](https://github.com/tomturing/hci-troubleshoot-platform/commit/825850d508e8f886498997ea98f8097ca8821181))
* 对话任务.md 追加 BUG 修复记录 ([7afdf19](https://github.com/tomturing/hci-troubleshoot-platform/commit/7afdf19649cb6af3aae7cdb7880896cd2f3b018c))
* 整理分类管理KBD统计显示方案与任务文档 ([#192](https://github.com/tomturing/hci-troubleshoot-platform/issues/192)) ([8e9205b](https://github.com/tomturing/hci-troubleshoot-platform/commit/8e9205b81f93625bbd35ef452daf2d8bcaa72e0b))

## [2.5.0](https://github.com/tomturing/hci-troubleshoot-platform/compare/v2.4.1...v2.5.0) (2026-04-21)


### ✨ 新功能

* AI 助手选择器交互优化 — 支持对话中随时切换 ([#172](https://github.com/tomturing/hci-troubleshoot-platform/issues/172)) ([bdc32cc](https://github.com/tomturing/hci-troubleshoot-platform/commit/bdc32cc08ae75dcd24e29e2e8b75d9378d6b25a6))
* AI 助手选择器智能显示重构（v2.1） ([#171](https://github.com/tomturing/hci-troubleshoot-platform/issues/171)) ([8276f30](https://github.com/tomturing/hci-troubleshoot-platform/commit/8276f300d9b7d1f2b718cb370f63df6c1c196ca5))
* **kbd:** Pipeline 日志持久化与进度追踪改进 ([#180](https://github.com/tomturing/hci-troubleshoot-platform/issues/180)) ([bbb607a](https://github.com/tomturing/hci-troubleshoot-platform/commit/bbb607acf42396b6bdd70d8e23993ccc4c38cecb))
* **kbd:** 截图语义化重构 v3 — Vision LLM 单次调用+文档上下文注入 ([#175](https://github.com/tomturing/hci-troubleshoot-platform/issues/175)) ([5c19e22](https://github.com/tomturing/hci-troubleshoot-platform/commit/5c19e22a75c3339e1a675d6d6f02bb041def6691))
* **kbd:** 新增 override + override_status 参数支持 ([#174](https://github.com/tomturing/hci-troubleshoot-platform/issues/174)) ([7b2aa66](https://github.com/tomturing/hci-troubleshoot-platform/commit/7b2aa66523ad33251ae94f18c729d7f66f959a15))
* SSH 集成创建工单 — Environment 数据采集 UI 入口 ([#187](https://github.com/tomturing/hci-troubleshoot-platform/issues/187)) ([ace5f0f](https://github.com/tomturing/hci-troubleshoot-platform/commit/ace5f0f0d755ae08590c9ba210aca830bda227b3))
* 分类管理增强 — KBD/SOP 统计显示与多项问题修复 ([#179](https://github.com/tomturing/hci-troubleshoot-platform/issues/179)) ([dd95cdd](https://github.com/tomturing/hci-troubleshoot-platform/commit/dd95cdd0ba0bbbe7830e3980979c57b51f697515))
* 实现 Environment API — alert/task/environment 数据存库 ([#181](https://github.com/tomturing/hci-troubleshoot-platform/issues/181)) ([f7b7f1e](https://github.com/tomturing/hci-troubleshoot-platform/commit/f7b7f1ecd8cdf42f77acf84ef85e644774f70d53))
* 知识命中统计（hit_count）重设计 - T1~T10 完整实现 ([#184](https://github.com/tomturing/hci-troubleshoot-platform/issues/184)) ([02674da](https://github.com/tomturing/hci-troubleshoot-platform/commit/02674da2d8175f78201c00301a063e9b06a78ffe))


### 🐛 Bug 修复

* ArgoCD v3.3.6 升级问题复盘 - 补充避坑指南并优化升级脚本 ([#188](https://github.com/tomturing/hci-troubleshoot-platform/issues/188)) ([6436c84](https://github.com/tomturing/hci-troubleshoot-platform/commit/6436c847e0c653bf0fed554e80070b4d49d7e59d))
* **argocd:** StrategicMergePatch 改为 PreSync Hook Job ([#170](https://github.com/tomturing/hci-troubleshoot-platform/issues/170)) ([732610f](https://github.com/tomturing/hci-troubleshoot-platform/commit/732610f77f363f2caf8d2a66f775b45fc204b0aa))
* **argocd:** 优化 repo-server probe 策略，解决 CrashLoopBackOff ([#168](https://github.com/tomturing/hci-troubleshoot-platform/issues/168)) ([86da16e](https://github.com/tomturing/hci-troubleshoot-platform/commit/86da16e808d2561ab61ff8ce623650c5eef83f21))
* Environment API 类型与状态修复 ([#182](https://github.com/tomturing/hci-troubleshoot-platform/issues/182)) ([7a97118](https://github.com/tomturing/hci-troubleshoot-platform/commit/7a97118f7bd180415cc4be081e739543d8792290))
* Environment API 补充修复 ([#183](https://github.com/tomturing/hci-troubleshoot-platform/issues/183)) ([364009e](https://github.com/tomturing/hci-troubleshoot-platform/commit/364009e8cdb9f057ef59031ec06ec6510f498ec2))
* **kbd:** 修复 KBD Pipeline 配置问题 + 自动 port-forward 检测 ([#173](https://github.com/tomturing/hci-troubleshoot-platform/issues/173)) ([7553928](https://github.com/tomturing/hci-troubleshoot-platform/commit/755392890472332da3548fed1f1f06e2822b0ff3))
* 恢复知识库设计.md 文档内容（PR [#182](https://github.com/tomturing/hci-troubleshoot-platform/issues/182)误删1265行） ([#185](https://github.com/tomturing/hci-troubleshoot-platform/issues/185)) ([07c5dca](https://github.com/tomturing/hci-troubleshoot-platform/commit/07c5dca62b316fc95779f1ab3085d90541a2fdf8))
* 捕获 httpx.RemoteProtocolError 异常 ([#176](https://github.com/tomturing/hci-troubleshoot-platform/issues/176)) ([843eb14](https://github.com/tomturing/hci-troubleshoot-platform/commit/843eb1476a6bc9afeaf25ae5cfca1bf6b96063a7))


### ♻️ 代码重构

* **kbd:** 抽取公共图片 URL 提取函数 ([#177](https://github.com/tomturing/hci-troubleshoot-platform/issues/177)) ([1bb8fa9](https://github.com/tomturing/hci-troubleshoot-platform/commit/1bb8fa95ca5bdd4a0887c316e53bdb84cff7e17d))


### 📝 文档

* 文档治理合规审计 + SSH 集成创建工单方案文档 ([#186](https://github.com/tomturing/hci-troubleshoot-platform/issues/186)) ([851faf8](https://github.com/tomturing/hci-troubleshoot-platform/commit/851faf84aa389ef952c166aff591959cb04b042d))

## [Unreleased] - 知识命中统计（hit_count）重设计

### ✨ 新功能

* **kb-service**: SOP/KBD hit_count 统计接口（POST /api/kb/sop/{id}/hit，POST /api/kb/kbd/{id}/hit[/decrement]）
* **conversation-service**: S1 阶段写入 conversation.sop_document_id，S4 根因确认写入 resolved_kbd_entry_id
* **admin-UI (CaseDetailView)**: 工单详情页展示关联 KBD，支持管理员手动修正并自动调整 hit_count
* **admin-UI (CategoryManageView)**: SOP/KBD 列表展示真实 hit_count 数据

### 🐛 Bug 修复

* **conversation-service**: 修复 kb_category.hit_count 断线重连虚增问题（case 级去重）
* **kb-service**: KBD/SOP 列表 API 补充 hit_count 字段返回

### 🗄️ Schema 变更（需执行 Atlas migrate diff）

* `conversation` 表新增 `sop_document_id`、`resolved_kbd_entry_id` 字段
* `kbd_entry` / `sop_document` 表新增 `hit_count` 字段

## [2.4.1](https://github.com/tomturing/hci-troubleshoot-platform/compare/v2.4.0...v2.4.1) (2026-04-17)


### 🐛 Bug 修复

* **db-password-check:** 修复 Secret 名称依赖错误，采用业界最佳实践 ([#167](https://github.com/tomturing/hci-troubleshoot-platform/issues/167)) ([ac60f71](https://github.com/tomturing/hci-troubleshoot-platform/commit/ac60f712c18daaf80055dac128f0227f12c5663e))
* **helm:** 修复 regexReplaceAll pipeline 参数顺序错误导致 Job 名为空 ([#162](https://github.com/tomturing/hci-troubleshoot-platform/issues/162)) ([e6075c5](https://github.com/tomturing/hci-troubleshoot-platform/commit/e6075c5c5cb75f686d62e74daa2c16b995aea1d9))
* **helm:** 同步 ai_client.py 到 ConfigMap 版本，修复 provider_api_key 参数缺失 ([#165](https://github.com/tomturing/hci-troubleshoot-platform/issues/165)) ([33bb311](https://github.com/tomturing/hci-troubleshoot-platform/commit/33bb3113ac5a8a2a21d649850f31da655e42eaa8))
* **helm:** 彻底移除 aiClientPatch 双重维护机制 ([#166](https://github.com/tomturing/hci-troubleshoot-platform/issues/166)) ([28b0ed7](https://github.com/tomturing/hci-troubleshoot-platform/commit/28b0ed722644d2cde29f3e137664e33541ccfda1))
* **helm:** 移除 HookSucceeded delete-policy 避免 ArgoCD sync 卡住 ([#164](https://github.com/tomturing/hci-troubleshoot-platform/issues/164)) ([ba437f2](https://github.com/tomturing/hci-troubleshoot-platform/commit/ba437f22605b38348236b4be57d6ab21c6c0fc0a))

## [2.4.0](https://github.com/tomturing/hci-troubleshoot-platform/compare/v2.3.3...v2.4.0) (2026-04-17)


### ✨ 新功能

* dashscope 多模型直连 ([#158](https://github.com/tomturing/hci-troubleshoot-platform/issues/158)) ([d0dd51a](https://github.com/tomturing/hci-troubleshoot-platform/commit/d0dd51a9942d871836575aec5e77508b9f1acf1f))
* **gitops:** 引入 App of Apps 分层架构，统一命名规范（D-001） ([#159](https://github.com/tomturing/hci-troubleshoot-platform/issues/159)) ([778eae7](https://github.com/tomturing/hci-troubleshoot-platform/commit/778eae7c3ec1d3437534ff746ef88b84f4b2f700))


### 🐛 Bug 修复

* **helm:** 修复 db-migrate hook 死锁缺陷（Revision 命名 + delete-policy） ([#157](https://github.com/tomturing/hci-troubleshoot-platform/issues/157)) ([7b7fc6a](https://github.com/tomturing/hci-troubleshoot-platform/commit/7b7fc6ad61edc51a96df5afb588aebd297f97169))
* **kb-client:** 修复 categories API 三层 Bug 导致 S0 分类注入为空 ([#156](https://github.com/tomturing/hci-troubleshoot-platform/issues/156)) ([472ba55](https://github.com/tomturing/hci-troubleshoot-platform/commit/472ba55f63d52baf9aa1b5625f1e265299809c43))
* nginx 动态 DNS 解析解决启动时 upstream 未就绪问题 ([#160](https://github.com/tomturing/hci-troubleshoot-platform/issues/160)) ([1aa014f](https://github.com/tomturing/hci-troubleshoot-platform/commit/1aa014f4b3925f0c3f10bd856383022f0709c617))
* **obs:** 修复 Tempo→Loki 跳转按钮不显示；固定观测组件镜像版本 ([#154](https://github.com/tomturing/hci-troubleshoot-platform/issues/154)) ([857b0eb](https://github.com/tomturing/hci-troubleshoot-platform/commit/857b0eb2127a5752e071cff9dc5527fbd324da9c))


### 📝 文档

* 全量文档同步更新 — App of Apps架构/dashscope多模型/nginx动态DNS (PR [#157](https://github.com/tomturing/hci-troubleshoot-platform/issues/157)-160) ([#161](https://github.com/tomturing/hci-troubleshoot-platform/issues/161)) ([9785846](https://github.com/tomturing/hci-troubleshoot-platform/commit/97858469b55630cf5c3b7e3110ea3b2948b3f137))

## [2.3.3](https://github.com/tomturing/hci-troubleshoot-platform/compare/v2.3.2...v2.3.3) (2026-04-16)


### 🐛 Bug 修复

* **case-service:** 补充 prometheus-client 依赖，修复新镜像启动崩溃 ([#151](https://github.com/tomturing/hci-troubleshoot-platform/issues/151)) ([36155b5](https://github.com/tomturing/hci-troubleshoot-platform/commit/36155b5bb3097544c683b989c9522330130b5544))
* **ci:** 绕过 hci-platform-env workflow dispatch，改为直接 git push 同步镜像标签 ([#153](https://github.com/tomturing/hci-troubleshoot-platform/issues/153)) ([a34c19d](https://github.com/tomturing/hci-troubleshoot-platform/commit/a34c19d6130dee72bbe6a3bb2a897cc760e94448))

## [2.3.2](https://github.com/tomturing/hci-troubleshoot-platform/compare/v2.3.1...v2.3.2) (2026-04-16)


### 🐛 Bug 修复

* **obs:** 全面修复可观测性 14 项缺陷 ([#149](https://github.com/tomturing/hci-troubleshoot-platform/issues/149)) ([eb4e387](https://github.com/tomturing/hci-troubleshoot-platform/commit/eb4e3874603b946590dee8045476d60530211a78))

## [2.3.1](https://github.com/tomturing/hci-troubleshoot-platform/compare/v2.3.0...v2.3.1) (2026-04-15)


### 🐛 Bug 修复

* **db:** 清理 Alembic 遗留触发器，修复 message_count 双倍计数 bug ([#147](https://github.com/tomturing/hci-troubleshoot-platform/issues/147)) ([fc3f171](https://github.com/tomturing/hci-troubleshoot-platform/commit/fc3f171704daca7ee51b5bd73c572bbfc15400d2))
* SOP 发布 HTTP 500 改为带原因的错误提示 + 管理台按钮布局修复 ([#146](https://github.com/tomturing/hci-troubleshoot-platform/issues/146)) ([750d23b](https://github.com/tomturing/hci-troubleshoot-platform/commit/750d23ba84e3e33c058a77283fb0f10892d2c883))

## [2.3.0](https://github.com/tomturing/hci-troubleshoot-platform/compare/v2.2.0...v2.3.0) (2026-04-14)


### ✨ 新功能

* add terminal_bridge.exe to downloads for customer UI ([4b78d82](https://github.com/tomturing/hci-troubleshoot-platform/commit/4b78d829f9b3bff4fd3a241489dda7d8a771eab5))
* add terminal_bridge.exe to downloads for customer UI ([6f0844a](https://github.com/tomturing/hci-troubleshoot-platform/commit/6f0844a0c6757391d56df95aa1e7f8ec4f7d2918))
* **admin-ui:** KBD 条目详情 UI 重构（分类 select + 截图 accordion + 内联编辑） ([c97cbf3](https://github.com/tomturing/hci-troubleshoot-platform/commit/c97cbf3d937adad12692756df9942907561e2440))
* **admin:** 调整侧边栏菜单顺序，按业务优先级排列 ([#103](https://github.com/tomturing/hci-troubleshoot-platform/issues/103)) ([d999647](https://github.com/tomturing/hci-troubleshoot-platform/commit/d999647abc593dee49c35ed639c58c9ede0a9ecc))
* **api-gateway:** Task 37 SSH 代理与终端交互后端能力 [model: opus] ([96b4212](https://github.com/tomturing/hci-troubleshoot-platform/commit/96b42128a64289f479c97ed2dc9c112460d2ba68))
* ArgoCD 升级脚本增强 + Git commit 标识规范 ([#76](https://github.com/tomturing/hci-troubleshoot-platform/issues/76)) ([4db398a](https://github.com/tomturing/hci-troubleshoot-platform/commit/4db398a9d5e510e34ce29d1a72aae712287deea8))
* **case-service:** 实现 QualityScoreService (Task 30-C) [model: opus] ([2e1d412](https://github.com/tomturing/hci-troubleshoot-platform/commit/2e1d4121639fee7d88399493668b489422fc8fbd))
* **case-service:** 实现工单关闭逻辑 (Task 30-B) [model: sonnet] ([d8abffe](https://github.com/tomturing/hci-troubleshoot-platform/commit/d8abffe65df120195ee8173b5854a31561f91f76))
* **ci:** dev/staging 环境自动晋级，prod 需手动审批 ([#69](https://github.com/tomturing/hci-troubleshoot-platform/issues/69)) ([c55820f](https://github.com/tomturing/hci-troubleshoot-platform/commit/c55820f5c28175bbe0c2e63c5200e81a17b7efe6))
* **ci:** 解耦 db-migrate 镜像构建，仅 schema 变更时触发（方案 A1） ([#139](https://github.com/tomturing/hci-troubleshoot-platform/issues/139)) ([1e6dcfd](https://github.com/tomturing/hci-troubleshoot-platform/commit/1e6dcfd2e42dd8e83eda4230359650aaaa14c9c8))
* **conversation:** 实现用户评分API (Task 30-E) ([17d4928](https://github.com/tomturing/hci-troubleshoot-platform/commit/17d492841beb8e3c58c4f016f16c1f98ec9c571c))
* **conversation:** 实现重复提问检测功能 ([3325e8b](https://github.com/tomturing/hci-troubleshoot-platform/commit/3325e8b113cf726ae186d1e1fc84fac3a4fc5cdb))
* **customer:** Markdown 渲染改造，支持标题、列表、引用、代码块 ([c0c5f1c](https://github.com/tomturing/hci-troubleshoot-platform/commit/c0c5f1cf34b5c937e03e57546f15a54301e6155e))
* **customer:** Task 35 命令卡片化与一键发送到终端 ([662e351](https://github.com/tomturing/hci-troubleshoot-platform/commit/662e3514a5a6d20177966e306fc19f6b307b7281))
* **customer:** Task 36 侧边栏 SSH 登录与交互终端页面 ([dfe65cd](https://github.com/tomturing/hci-troubleshoot-platform/commit/dfe65cdea27d3db9681236577db1df622e3e8e6e))
* **database:** 数据库表清理迁移脚本 ([#91](https://github.com/tomturing/hci-troubleshoot-platform/issues/91)) ([0eb1535](https://github.com/tomturing/hci-troubleshoot-platform/commit/0eb1535da03a439cb49954f5defb91a8de5f1713))
* **data:** postgres 服务支持 NodePort 配置 ([#43](https://github.com/tomturing/hci-troubleshoot-platform/issues/43)) ([a4d5104](https://github.com/tomturing/hci-troubleshoot-platform/commit/a4d51044767207841764fe5ab74bc4ddfed76c6f))
* **db:** 引入 Atlas 声明式 Schema 管理，替换 dbmate + ConfigMap 手动同步方案 ([#124](https://github.com/tomturing/hci-troubleshoot-platform/issues/124)) ([a62fce5](https://github.com/tomturing/hci-troubleshoot-platform/commit/a62fce59a7de584d7c446deeeb14a917c8a3b2ae))
* **db:** 新增评分评价体系迁移脚本 (migrate_evaluation_v1) ([4ae2659](https://github.com/tomturing/hci-troubleshoot-platform/commit/4ae2659f96d9d9be814034f18feedcc18fd1308b))
* **db:** 添加数据库迁移同步自动化机制 ([#116](https://github.com/tomturing/hci-troubleshoot-platform/issues/116)) ([3320dd0](https://github.com/tomturing/hci-troubleshoot-platform/commit/3320dd03f62b82ce1c563fc7360c4dc55d26cdc4))
* **etl:** Task 25 P0 产品案例ETL数据管道 - fetcher/converter/enricher/reviewer_cli/ingestor/pipeline 六脚本 + ETL依赖 ([f12d8ff](https://github.com/tomturing/hci-troubleshoot-platform/commit/f12d8ff95f8de083268af285f14c1c656b611fd2))
* **frontend:** 实现工单关闭后的评分卡组件 ([6b67221](https://github.com/tomturing/hci-troubleshoot-platform/commit/6b67221e15bbd8d0928c05ae438b1f01f5f924ce))
* Git 标识规则完善（增加 hostname + gpr 函数） ([#79](https://github.com/tomturing/hci-troubleshoot-platform/issues/79)) ([9d0c7aa](https://github.com/tomturing/hci-troubleshoot-platform/commit/9d0c7aa9d1887513fa4c0c1775918a2331c47461))
* **gitops:** 完成 hub-spoke prod 集群应用与发布手册修复 ([#61](https://github.com/tomturing/hci-troubleshoot-platform/issues/61))（aihci_copilot） ([8f6bb81](https://github.com/tomturing/hci-troubleshoot-platform/commit/8f6bb81cc63d8a9506d11d27cc105ee246a376df))
* **helm:** 支持 ghcr.io imagePullSecret 认证拉取镜像 ([#10](https://github.com/tomturing/hci-troubleshoot-platform/issues/10)) ([5513657](https://github.com/tomturing/hci-troubleshoot-platform/commit/5513657fa726091144cf22e04c464cde950ff61d))
* **helm:** 支持 ghcr.io imagePullSecret 认证拉取镜像 ([#31](https://github.com/tomturing/hci-troubleshoot-platform/issues/31)) ([c0cadf0](https://github.com/tomturing/hci-troubleshoot-platform/commit/c0cadf083229095b1a54e4cb6cc7273ee25c31b1))
* K3s集群健壮性改进计划 Sprint1/2/3 全量实现 ([#62](https://github.com/tomturing/hci-troubleshoot-platform/issues/62))（ubuntu_sz_copilot） ([2172354](https://github.com/tomturing/hci-troubleshoot-platform/commit/2172354530ecb4fb7a75fb0f0536ce4e19d52c77))
* **kb-service:** Helm template 支持 llmBaseUrl/llmModel 覆盖 ZAI 配置 ([89dfa2d](https://github.com/tomturing/hci-troubleshoot-platform/commit/89dfa2d106932a5b24ea1b42017e45b5c2c3d832))
* **kb-service:** 实现知识库模块核心功能 ([#87](https://github.com/tomturing/hci-troubleshoot-platform/issues/87)) ([eb5265f](https://github.com/tomturing/hci-troubleshoot-platform/commit/eb5265f29386667254437b8967e6db3970d924f6))
* **kb-service:** 扩展知识库 API + 代码质量修复 ([#89](https://github.com/tomturing/hci-troubleshoot-platform/issues/89)) ([c9185e0](https://github.com/tomturing/hci-troubleshoot-platform/commit/c9185e020de5a2140559e6d609ea652f3369f294))
* **kbd:** KBD知识生产管道v1 + 审核UI + 59个单元测试 ([#83](https://github.com/tomturing/hci-troubleshoot-platform/issues/83)) ([33dcca3](https://github.com/tomturing/hci-troubleshoot-platform/commit/33dcca341fa2d9307f5b963412f761d2ea7c2844))
* KBD截图识别重构——Vision+分析双LLM+v2格式+前端类型差异化展示 ([#143](https://github.com/tomturing/hci-troubleshoot-platform/issues/143)) ([1e38e5d](https://github.com/tomturing/hci-troubleshoot-platform/commit/1e38e5d9d95a04351bc815567f9b3fd9f9606ed6))
* **kb:** 完成 SOP 批量摄入 + 修复大文件 Embedding 超时问题 ([0231897](https://github.com/tomturing/hci-troubleshoot-platform/commit/02318976f25ccb336b90e0cb8393cbaa756871a2))
* **observability:** Task 28 Prometheus进K3s - Helm模板+RBAC+Grafana数据源+5服务/metrics端点 ([969b02c](https://github.com/tomturing/hci-troubleshoot-platform/commit/969b02c002e15f4220725a148f1ac8b404fab08b))
* **observability:** 增加Pod异常监测与飞书告警能力 ([d61f6c5](https://github.com/tomturing/hci-troubleshoot-platform/commit/d61f6c58a6de09ab7dd9725f138979716e6f061f))
* **obs:** hci-platform-obs 引入 env 仓库 values，Grafana 密码由环境仓库统一管理 ([#8](https://github.com/tomturing/hci-troubleshoot-platform/issues/8)) ([aec7b98](https://github.com/tomturing/hci-troubleshoot-platform/commit/aec7b9821c43532ed37e1abc9ddf9ec6b1cd8dbd))
* **openclaw:** 挂载宿主机 /srv/openclaw/shared 到容器 /shared（只读） ([2273545](https://github.com/tomturing/hci-troubleshoot-platform/commit/2273545fe8d5d479e15ad65b028cc2bc5eee3a90))
* **postgres:** 支持 NodePort 配置以便外部访问数据库 ([#42](https://github.com/tomturing/hci-troubleshoot-platform/issues/42)) ([e16e664](https://github.com/tomturing/hci-troubleshoot-platform/commit/e16e6644a467af4a6acf935bc72d69a2f75bcecd))
* **S0/S6:** S0候选确认模式v2 + S6三选项闭环 + 数据库v6.3全量落地 ([a356183](https://github.com/tomturing/hci-troubleshoot-platform/commit/a356183aa2c9efbe73768c79ac37c140e1a04db9))
* **s0:** S0 意图识别与分类基线重构 ([#88](https://github.com/tomturing/hci-troubleshoot-platform/issues/88)) ([a9fbd31](https://github.com/tomturing/hci-troubleshoot-platform/commit/a9fbd3102df66f13314e25a377775eccda392d90))
* **sop:** 新增虚拟机开关机失败排障SOP知识库 ([2905a3c](https://github.com/tomturing/hci-troubleshoot-platform/commit/2905a3c19b6aa1332b6427e6c28b9377a3f01262))
* **task30+etl:** Task 30 A-F 全量验证通过 + ETL P0 KB数据建设 ([27a35ff](https://github.com/tomturing/hci-troubleshoot-platform/commit/27a35ff5f2a13d4a82109be042b06f2a46a31271))
* **terminal-bridge:** nginx 支持 exe 下载 + release 脚本检查 + public 目录占位 ([8895a3c](https://github.com/tomturing/hci-troubleshoot-platform/commit/8895a3c9b02a2cc0eb5958dcd167739c12e02ddb))
* **terminal-bridge:** 完整源码+打包脚本+release脚本优化 ([e453069](https://github.com/tomturing/hci-troubleshoot-platform/commit/e45306941e23c7c6dcddfab03388afd015362e46))
* **terminal-bridge:** 添加静态文件托管支持 terminal_bridge.exe 下载 ([fdac9d1](https://github.com/tomturing/hci-troubleshoot-platform/commit/fdac9d1207d128836a94509198190765468f53fe))
* **test:** Task 29 Phase 4 测试覆盖 + CI/CD ([b71bafa](https://github.com/tomturing/hci-troubleshoot-platform/commit/b71bafa2815ac17b4ca09107d38d207b3fcd6b49))
* **ui:** 实现AI回复三阶段渲染状态机（thinking→流式→CommandBlock升级） ([e7842cb](https://github.com/tomturing/hci-troubleshoot-platform/commit/e7842cbcf23d6c023b7281c34bfef5dc7b106b48))
* Vision prompt 增加背景色字段 + 前端截图多维度分类 ([057e3d5](https://github.com/tomturing/hci-troubleshoot-platform/commit/057e3d5ee9196a8e26ff689fd6ef5c907a0bd62c))
* 三层自动化防御 - PostSync冒烟测试 + CI探针路径对齐检查 ([#67](https://github.com/tomturing/hci-troubleshoot-platform/issues/67))（ubuntu_sz_copilot） ([fe67a22](https://github.com/tomturing/hci-troubleshoot-platform/commit/fe67a22bb0ebaf5277c73dda65c1525138de2f9e))
* 优化SSH终端与历史工单交互及文案样式 ([c00cf2f](https://github.com/tomturing/hci-troubleshoot-platform/commit/c00cf2f05871d74c9af4e2a1dc5c0b181bef4ac4))
* 升级 ArgoCD 到 v3.3.6 并新增 repo-server copyutil watchdog ([882ac86](https://github.com/tomturing/hci-troubleshoot-platform/commit/882ac866bb915cc3ce47cdf085ca71e65b6b7b40))
* 增加K3s一键发布与选择性镜像构建 ([c20d524](https://github.com/tomturing/hci-troubleshoot-platform/commit/c20d524df1229f6dea9c03fa82c8606d35ee68c4))
* 新增 SOP 管理 UI 及后端接口，扩展 KBD 编辑和重发布功能 ([89e677e](https://github.com/tomturing/hci-troubleshoot-platform/commit/89e677eb285be552ef6179ec39328b935500e68d))
* 添加 ArgoCD Server NodePort 覆盖配置（端口 30808） ([#81](https://github.com/tomturing/hci-troubleshoot-platform/issues/81)) ([c14ec5f](https://github.com/tomturing/hci-troubleshoot-platform/commit/c14ec5f5e08dfadf0a7d0bf21388c9dbb8f2dc51))
* 避坑指南体系统一化升级 ([#60](https://github.com/tomturing/hci-troubleshoot-platform/issues/60))（aihci_copilot） ([5779f8f](https://github.com/tomturing/hci-troubleshoot-platform/commit/5779f8f43cfdcb0b3e518c949aecf2d2f684290e))
* 项目交付标准化整改（Sprint 1/2/3） ([#3](https://github.com/tomturing/hci-troubleshoot-platform/issues/3)) ([dd1c1c1](https://github.com/tomturing/hci-troubleshoot-platform/commit/dd1c1c13266f2866b17d868a6d443058610b26e6))


### 🐛 Bug 修复

* **admin:** 修复侧边栏菜单顺序，按 order 字段排序 ([#110](https://github.com/tomturing/hci-troubleshoot-platform/issues/110)) ([49429f0](https://github.com/tomturing/hci-troubleshoot-platform/commit/49429f0ba0025c14d7f80d4bfa92d95970b8ec05))
* **admin:** 修复管理台分类基线/KBD审核API路由，清理废弃知识审核模块 ([#115](https://github.com/tomturing/hci-troubleshoot-platform/issues/115)) ([6e566d2](https://github.com/tomturing/hci-troubleshoot-platform/commit/6e566d27906d62b74046917eb1dfc24fb0c6ec0a))
* **admin:** 删除classify.py死代码端点解除路由冲突，网关代理改用自身Token鉴权 ([#119](https://github.com/tomturing/hci-troubleshoot-platform/issues/119)) ([80aeabd](https://github.com/tomturing/hci-troubleshoot-platform/commit/80aeabd8639fc18a946adf3a0d14c209f3acb12b))
* **ai_client:** 根据 endpoint 类型动态选择正确的 API 路径 ([7ea0276](https://github.com/tomturing/hci-troubleshoot-platform/commit/7ea027645b4f26ace04b418ebda3c5a8fa65fd99))
* **ai_client:** 检测 AI 服务返回空响应（rate limit 静默失败） ([7e6ef18](https://github.com/tomturing/hci-troubleshoot-platform/commit/7e6ef18204421b1c25a9b84e4e98e0ac839eee8f))
* **alertmanager:** 修复 Clash fake-IP 导致飞书 webhook 无法连通（PIT-034） ([6237665](https://github.com/tomturing/hci-troubleshoot-platform/commit/6237665bb64bb2c9c5e6932968601810e1d5d9c3))
* **argocd:** argocd-ops 扩展为 App of Apps 守护 argo-apps/local/，防止 Application 被手动旧 yaml 覆盖（PIT-043） ([217556b](https://github.com/tomturing/hci-troubleshoot-platform/commit/217556b5065a22a56a3f52232a2e507e8a7bf291))
* **case-service:** prometheus_client 条件导入修复基础镜像兼容性\n\n- quality_score.py: 将 prometheus_client 改为条件导入，未安装时跳过指标上报\n- main.py: 将 prometheus_client 改为条件导入，/metrics 端点在无库时返回空内容\n- 解决 K3s 部署在旧镜像(2026.03.07-1)上缺少 prometheus_client 时服务崩溃的问题" ([d9d6b3b](https://github.com/tomturing/hci-troubleshoot-platform/commit/d9d6b3be0fe5b7ccdf7a2fdee22bf31251af2756))
* **ci:** build-hci-openclaw 登录 ghcr.io 改用 GHCR_PAT 以支持首次创建新包 ([#48](https://github.com/tomturing/hci-troubleshoot-platform/issues/48))（ubuntu_sz_copilot） ([7bc04dd](https://github.com/tomturing/hci-troubleshoot-platform/commit/7bc04dda2e0c599b08897aab936db8b679d6c6e9))
* **ci:** upload-sarif continue-on-error ([#15](https://github.com/tomturing/hci-troubleshoot-platform/issues/15)) ([6d55bdc](https://github.com/tomturing/hci-troubleshoot-platform/commit/6d55bdc33e1182229fb801da0820985789ad7574))
* **ci:** 为 release-please PR 添加状态检查旁路，解决发版 PR 永久卡住问题 ([#111](https://github.com/tomturing/hci-troubleshoot-platform/issues/111)) ([c644b81](https://github.com/tomturing/hci-troubleshoot-platform/commit/c644b815dd5c47ff5cac46a671b78c4b7caaac19))
* **ci:** 修复 build-and-push 和 auto-deploy-dev 的 always() 条件 ([#40](https://github.com/tomturing/hci-troubleshoot-platform/issues/40)) ([cc4d883](https://github.com/tomturing/hci-troubleshoot-platform/commit/cc4d8835bfa13c4304d33fca82891a8ea9aec737))
* **ci:** 修复 doc-review-agent workflow 因无效 models:read 权限导致持续失败 ([#118](https://github.com/tomturing/hci-troubleshoot-platform/issues/118)) ([8c7563a](https://github.com/tomturing/hci-troubleshoot-platform/commit/8c7563a706b20ad8d5eaae0f782256505760e725))
* **ci:** 修复 Docker build context ([#13](https://github.com/tomturing/hci-troubleshoot-platform/issues/13)) ([ac956ef](https://github.com/tomturing/hci-troubleshoot-platform/commit/ac956efdb41f1ee0cf0dd3dc92951beefa293250))
* **ci:** 修复 push 事件时所有 job 被级联跳过的问题 ([#12](https://github.com/tomturing/hci-troubleshoot-platform/issues/12)) ([2bd7021](https://github.com/tomturing/hci-troubleshoot-platform/commit/2bd7021862de5ea873b053da84ea34cd1c334edf))
* **ci:** 修复 push 到 main 时构建链被跳过的问题 ([#38](https://github.com/tomturing/hci-troubleshoot-platform/issues/38)) ([32eb7fb](https://github.com/tomturing/hci-troubleshoot-platform/commit/32eb7fbe25450518179b4d163a4929592181947c))
* **ci:** 将 hci-openclaw 从主构建矩阵拆分为独立 workflow ([#47](https://github.com/tomturing/hci-troubleshoot-platform/issues/47))（ubuntu_sz_copilot） ([cd5a683](https://github.com/tomturing/hci-troubleshoot-platform/commit/cd5a683b4a15b844eb9cb5aa66bdcd514964f750))
* **ci:** 将 hci-openclaw 从主构建矩阵拆分为独立 workflow ([#49](https://github.com/tomturing/hci-troubleshoot-platform/issues/49)) ([5ae7744](https://github.com/tomturing/hci-troubleshoot-platform/commit/5ae77449c4bc29a6900e600446d5f18237fa15dc))
* **ci:** 添加 always() 条件确保构建链在依赖跳过时仍能运行 ([#39](https://github.com/tomturing/hci-troubleshoot-platform/issues/39)) ([3c8dbef](https://github.com/tomturing/hci-troubleshoot-platform/commit/3c8dbefeec5761c594487a6ddf621352f852d763))
* **ci:** 环境同步改为串行执行，避免并发竞争 ([#104](https://github.com/tomturing/hci-troubleshoot-platform/issues/104)) ([04f51b9](https://github.com/tomturing/hci-troubleshoot-platform/commit/04f51b92de0a08f32ab750e1c3ce85006c0cd495))
* conversation-service DNS 搜索域硬编码旧命名空间 hci-troubleshoot ([#30](https://github.com/tomturing/hci-troubleshoot-platform/issues/30)) ([26410df](https://github.com/tomturing/hci-troubleshoot-platform/commit/26410dffefbd03e937befc037b9158576cf3e150))
* **conversation-service:** SSE 流异常添加日志记录 ([424d125](https://github.com/tomturing/hci-troubleshoot-platform/commit/424d1251481d496904a760671e66f332360b0329))
* **conversation-service:** 修复 KBClient._headers 缺失和日志导入问题 ([73546b4](https://github.com/tomturing/hci-troubleshoot-platform/commit/73546b48ec2b3bc3f6be6e989d329d59f61a4930))
* **conversation-service:** 修正 MessageRole.USER 为 MessageRole.user ([cf7a002](https://github.com/tomturing/hci-troubleshoot-platform/commit/cf7a002cabf58c921f98531863eafa5f6a7ef322))
* **conversation-service:** 补充 ConversationRepository.get_recent_user_messages 方法 ([e1d6167](https://github.com/tomturing/hci-troubleshoot-platform/commit/e1d6167e38477e70425f4ab0a09e55c4ce24f68c))
* **conversation-service:** 补充缺失的 Repo 方法并重构 prompt_audit ([da33a4e](https://github.com/tomturing/hci-troubleshoot-platform/commit/da33a4e052e5a0fb3aa145faaeeea8bdf5ae8d24))
* **conversation:** AI回复消息后台任务使用独立session保存 ([59abbb2](https://github.com/tomturing/hci-troubleshoot-platform/commit/59abbb22b7ab986511209485972809cb5bf4c0f6))
* **conversation:** get_messages 改用独立 session，彻底修复 assistant 消息不落库 ([bc762b5](https://github.com/tomturing/hci-troubleshoot-platform/commit/bc762b554945ee819364038252f687401f5fef23))
* **conversation:** 恢复 9d56852 回退的 knowledge-rag 依赖注入链 ([#45](https://github.com/tomturing/hci-troubleshoot-platform/issues/45))（ubuntu_sz_copilot） ([9595b2e](https://github.com/tomturing/hci-troubleshoot-platform/commit/9595b2ede8ad6e0327900c42f1dbfe11341bd492))
* **dashboard:** 三个面板添加 Init 容器指标覆盖 ImagePullBackOff 初始化容器异常 ([#57](https://github.com/tomturing/hci-troubleshoot-platform/issues/57)) ([9fb8823](https://github.com/tomturing/hci-troubleshoot-platform/commit/9fb8823848db0ed9184454d47e0c19ddcab17676))
* **database:** 在 desired_schema.sql 中添加 pending_resolution 列 ([8ac2eee](https://github.com/tomturing/hci-troubleshoot-platform/commit/8ac2eee2b3027d2961ce77b0f7aee07dd409eb2f))
* **db:** 修复 atlas 二进制路径 ([#128](https://github.com/tomturing/hci-troubleshoot-platform/issues/128)) ([e15de63](https://github.com/tomturing/hci-troubleshoot-platform/commit/e15de63fae825be0dac02b5ea65b1cb097504092))
* **db:** 修复 atlas.sum checksum 格式 ([c6e4b10](https://github.com/tomturing/hci-troubleshoot-platform/commit/c6e4b10d3a7e9265aa4dceb7024142da2310629a))
* **db:** 修复 atlas.sum checksum 格式 ([#130](https://github.com/tomturing/hci-troubleshoot-platform/issues/130)) ([c6e4b10](https://github.com/tomturing/hci-troubleshoot-platform/commit/c6e4b10d3a7e9265aa4dceb7024142da2310629a))
* **db:** 修复 db-migrate 镜像构建失败 ([#127](https://github.com/tomturing/hci-troubleshoot-platform/issues/127)) ([4682d9c](https://github.com/tomturing/hci-troubleshoot-platform/commit/4682d9c608a942f8f77b32ee57f1a56266dbd751))
* **db:** 修复 idle-in-transaction 导致 message INSERT 阻塞 ([be798ee](https://github.com/tomturing/hci-troubleshoot-platform/commit/be798ee57689e62a185f76931ba90869bf9e78f7))
* **db:** 修复迁移链断裂，解决 tool_audit_log 不存在导致的阻塞 ([#121](https://github.com/tomturing/hci-troubleshoot-platform/issues/121)) ([2fd6997](https://github.com/tomturing/hci-troubleshoot-platform/commit/2fd699758ebfafb567e515b71f83aad618c8df95))
* **db:** 修正 migration 文件命名格式 — 纯数字前缀以匹配 dbmate version 提取正则 ([#85](https://github.com/tomturing/hci-troubleshoot-platform/issues/85)) ([5894c7c](https://github.com/tomturing/hci-troubleshoot-platform/commit/5894c7c50fe2b32d88ea6ad4aa4af8bd18d6bedd))
* **db:** 添加 HOME 环境变量解决 atlas 写入权限问题 ([f204945](https://github.com/tomturing/hci-troubleshoot-platform/commit/f204945bcdcea512ee4372c9a1d38f9c890a1bf1))
* **db:** 添加 HOME 环境变量解决 atlas 写入权限问题 ([#129](https://github.com/tomturing/hci-troubleshoot-platform/issues/129)) ([f204945](https://github.com/tomturing/hci-troubleshoot-platform/commit/f204945bcdcea512ee4372c9a1d38f9c890a1bf1))
* **db:** 真正实现 Atlas 声明式 Schema 管理（schema apply + psql extras） ([#132](https://github.com/tomturing/hci-troubleshoot-platform/issues/132)) ([175f7d5](https://github.com/tomturing/hci-troubleshoot-platform/commit/175f7d51cbd1eef959f58f09c51fe906c1f16c57))
* **db:** 移除 --allow-dirty 标志（与 --baseline 冲突） ([e678fc0](https://github.com/tomturing/hci-troubleshoot-platform/commit/e678fc05e9c03a2760d3f2b6186580f52f6c709c))
* **db:** 移除 --allow-dirty 标志（与 --baseline 冲突） ([#131](https://github.com/tomturing/hci-troubleshoot-platform/issues/131)) ([e678fc0](https://github.com/tomturing/hci-troubleshoot-platform/commit/e678fc05e9c03a2760d3f2b6186580f52f6c709c))
* **deploy:** 修复 dbMigrate.image 格式，使 env-repo-sync 能自动更新 tag ([#133](https://github.com/tomturing/hci-troubleshoot-platform/issues/133)) ([6775ecc](https://github.com/tomturing/hci-troubleshoot-platform/commit/6775eccbb31c00b0fdee42ca5bf3186e4c613330))
* **deploy:** 修复 staging 环境 Pod 崩溃问题 ([#64](https://github.com/tomturing/hci-troubleshoot-platform/issues/64)) ([5be4a0c](https://github.com/tomturing/hci-troubleshoot-platform/commit/5be4a0c5460e8ae569ccc15a8a4bd1fefd7dfdb4))
* **deploy:** 修复健康检查路径和 Node.js 内存配置 ([#65](https://github.com/tomturing/hci-troubleshoot-platform/issues/65)) ([1db5973](https://github.com/tomturing/hci-troubleshoot-platform/commit/1db597304adb5a7d2f449bcebfcdf7ed016701de))
* **docs:** 将 admin-ui 事件文档移至模块目录下 ([#105](https://github.com/tomturing/hci-troubleshoot-platform/issues/105)) ([84b1a08](https://github.com/tomturing/hci-troubleshoot-platform/commit/84b1a08d85aa0b7477327937ca56dbb2e76edf44))
* **error-handling:** 透传真实错误信息而非笼统的"内部错误"提示 ([593ea78](https://github.com/tomturing/hci-troubleshoot-platform/commit/593ea782bfd0a62b5ed4e9443ec140389bb0db42))
* **frontend:** admin tsconfig.node.json 补 composite:true，修复 vue-tsc -b 构建失败 ([bd8707b](https://github.com/tomturing/hci-troubleshoot-platform/commit/bd8707bc2f7b1e9dce103ec1b87420625e1746a4))
* **frontend:** 彻底规避 Docker 构建卡死和 lockfile 问题 ([e0d9f6b](https://github.com/tomturing/hci-troubleshoot-platform/commit/e0d9f6be86d746d2eb462183764eafc9c2923390))
* **gitops:** 固定Helm releaseName以消除不可变字段同步失败 ([43614a4](https://github.com/tomturing/hci-troubleshoot-platform/commit/43614a4fab7d85fffbb620bedda586eb8dccc796))
* hci-platform-data-staging 使用多源配置引用环境仓库 values ([#75](https://github.com/tomturing/hci-troubleshoot-platform/issues/75)) ([1fef02a](https://github.com/tomturing/hci-troubleshoot-platform/commit/1fef02a31ac50ff677b53f014aa79fed3cb5f6be))
* **helm:** Alembic deprecated Job 误启用时显式失败，消除静默掩盖风险 ([#122](https://github.com/tomturing/hci-troubleshoot-platform/issues/122)) ([3bf0061](https://github.com/tomturing/hci-troubleshoot-platform/commit/3bf0061549038420158c7a38a20f9261015c5aec))
* **helm:** DATABASE_URL 改用可配置 postgresHost，支持跨 namespace 数据库访问 ([#23](https://github.com/tomturing/hci-troubleshoot-platform/issues/23)) ([200fe00](https://github.com/tomturing/hci-troubleshoot-platform/commit/200fe009b446c7d9a82234b0eca2aae0a0a66a7c))
* **helm:** hci-platform values.yaml 补充 postgres.nodePort 字段 ([#44](https://github.com/tomturing/hci-troubleshoot-platform/issues/44))（ubuntu_sz_claude） ([08f8f0f](https://github.com/tomturing/hci-troubleshoot-platform/commit/08f8f0ff00c854ac2d0c2d9c507aef424dc28ec1))
* **helm:** 去除 nginx emptyDir 重复配置（PR [#63](https://github.com/tomturing/hci-troubleshoot-platform/issues/63) 与 [#64](https://github.com/tomturing/hci-troubleshoot-platform/issues/64) 冲突遗留） ([#66](https://github.com/tomturing/hci-troubleshoot-platform/issues/66))（ubuntu_sz_copilot） ([0522700](https://github.com/tomturing/hci-troubleshoot-platform/commit/05227005eb64a611dff03b8b9921d580843d84cb))
* **helm:** 拆分 postgres Service 为 Headless + 独立 NodePort ([#50](https://github.com/tomturing/hci-troubleshoot-platform/issues/50)) ([5ac86a7](https://github.com/tomturing/hci-troubleshoot-platform/commit/5ac86a7b98fdb65fc521c4f0f87ff6ea935662f0))
* **infra:** 集群最佳实践补丁 — GitOps/资源限制/存储/RS清理 ([#55](https://github.com/tomturing/hci-troubleshoot-platform/issues/55))（ubuntu_gs_copilot） ([e67cb67](https://github.com/tomturing/hci-troubleshoot-platform/commit/e67cb67a1747b8909177bbc67a72740c0d452365))
* **kb_client:** 修复 get_categories_grouped 和 increment_category_hit URL 缺少协议前缀 ([4102f42](https://github.com/tomturing/hci-troubleshoot-platform/commit/4102f4269196948a15e27c779d18b3f7540051e8))
* kb-service 204 response_class + Trivy 仅上报 ([#14](https://github.com/tomturing/hci-troubleshoot-platform/issues/14)) ([3f5326d](https://github.com/tomturing/hci-troubleshoot-platform/commit/3f5326d18e1dba43c1909c8d87cf95042b16f73e))
* **kb-service:** classify base_url 自动添加 /v1 后缀 ([bc89288](https://github.com/tomturing/hci-troubleshoot-platform/commit/bc89288fa864815a00f68f9f336f7863b6e67e09))
* **kb-service:** classify 自动适配 openclaw proxy 的 token 和模型名 ([d19ecfa](https://github.com/tomturing/hci-troubleshoot-platform/commit/d19ecfa79cb5b4e2d4cb7c3fc1205ccb606525da))
* **kb-service:** LLM_MODEL 默认值改为 OPENCLAW_DEFAULT_MODEL fallback ([dd20620](https://github.com/tomturing/hci-troubleshoot-platform/commit/dd206208cadf60defb643bf1cd2bde456cc2abe8))
* **kb-service:** response_model=None 修复 FastAPI 0.109.0 status_code=204 断言 ([#16](https://github.com/tomturing/hci-troubleshoot-platform/issues/16)) ([b480f6c](https://github.com/tomturing/hci-troubleshoot-platform/commit/b480f6c9aaa513bcb56ddb91c82c6bdf1d3a2270))
* **kb-service:** 修复 classify prompt template 花括号转义 KeyError ([2affe8a](https://github.com/tomturing/hci-troubleshoot-platform/commit/2affe8a62538c1987f9c6072b12a7b4b7884da83))
* **kb-service:** 修复分类 YAML 导入与 category_baseline.yaml 格式不匹配 ([#140](https://github.com/tomturing/hci-troubleshoot-platform/issues/140)) ([37395c6](https://github.com/tomturing/hci-troubleshoot-platform/commit/37395c6f74158c399868d3fd3b59f24b8724b113))
* **kb-service:** 修复向量0个/python-docx缺失/幂等category更新三问题 ([551c83c](https://github.com/tomturing/hci-troubleshoot-platform/commit/551c83c857e1f761bf2e1facebdd66f7459183e4))
* **kb-service:** 添加 openai 依赖 + 修复 path_labels 重复解析 ([145a8ee](https://github.com/tomturing/hci-troubleshoot-platform/commit/145a8ee8fe11e065adbec4b1c00edda6f74f7887))
* **kb:** SQLAlchemy metadata保留字修复+BGE hostPath挂载，kbService启用 ([6a231dd](https://github.com/tomturing/hci-troubleshoot-platform/commit/6a231dd3459d8bb5d526a668f08fbab5f5dd8443))
* **kb:** 清理冗余 embedding 环境变量，移除 sop-skills HostPath 挂载，保留 BGE 本地模型路径 ([e88312d](https://github.com/tomturing/hci-troubleshoot-platform/commit/e88312da0a1a5c3bc6ac9c03342eaee4de550d10))
* **learningclaw:** DUAL-010~013 — API Key 注入链修复 + WebUI 接入 ([#21](https://github.com/tomturing/hci-troubleshoot-platform/issues/21)) ([02bc157](https://github.com/tomturing/hci-troubleshoot-platform/commit/02bc1577e1faae5bdf8f28d2f6145ecf53ae7b46))
* local K3s deploy fixes & one-click deploy improvements ([#17](https://github.com/tomturing/hci-troubleshoot-platform/issues/17)) ([b1695ea](https://github.com/tomturing/hci-troubleshoot-platform/commit/b1695ea656724e7a8c3b31e898bef4eca370b42b))
* **markdown:** 修复 marked breaks:true 在代码块内插入&lt;br&gt;破坏格式的问题 ([89b2767](https://github.com/tomturing/hci-troubleshoot-platform/commit/89b276748d25628ec8038325333bb7762a73271f))
* **obs:** 修正 PVC storageClass 为 local-path 匹配现有 PVC，添加 ignoreDifferen… ([#9](https://github.com/tomturing/hci-troubleshoot-platform/issues/9)) ([9b65aa9](https://github.com/tomturing/hci-troubleshoot-platform/commit/9b65aa991d71f6b3849ed8f9b4f62b3f6ef951ee))
* **obs:** 默认启用 Grafana Ingress 修复 /grafana 路由被吞问题 ([#53](https://github.com/tomturing/hci-troubleshoot-platform/issues/53))（ubuntu_sz_claude） ([f392189](https://github.com/tomturing/hci-troubleshoot-platform/commit/f392189f8adbede8afa88e8ef4b9daaf7a3a1e24))
* openclaw Deployment 绕过 Clash fake-ip DNS 劫持 ([2a26e61](https://github.com/tomturing/hci-troubleshoot-platform/commit/2a26e61acc5f7b410b6aa8e307d8eee332458451))
* **ops:** db-repair-env.sh — 对齐 Atlas 迁移体系/修正表数量阈值 ([#126](https://github.com/tomturing/hci-troubleshoot-platform/issues/126)) ([053f0f4](https://github.com/tomturing/hci-troubleshoot-platform/commit/053f0f4f9b0a53f9329a3ffc2ee54915f559e24a))
* **prometheus:** 新增 kube-state-metrics 专用 scrape job 避免 namespace 标签被覆盖 ([#56](https://github.com/tomturing/hci-troubleshoot-platform/issues/56)) ([cf3823e](https://github.com/tomturing/hci-troubleshoot-platform/commit/cf3823e64a59beb5b411840b340599bf56d50db0))
* **rag:** 打通k3s RAG全链路 - 修复向量维度及Token配置 ([5ac7c41](https://github.com/tomturing/hci-troubleshoot-platform/commit/5ac7c4129629afcfcae5956923a88b3844ead96a))
* **scheduler, helm:** 修复 ProductionClaw 启动失败问题 ([#36](https://github.com/tomturing/hci-troubleshoot-platform/issues/36)) ([9766a95](https://github.com/tomturing/hci-troubleshoot-platform/commit/9766a95b6068bf3e5c736159254ee50c7f395d47))
* **secret:** rename ZAI_API_KEY -&gt; OPENCLAW_API_KEY to match conversation-service config.py ([#19](https://github.com/tomturing/hci-troubleshoot-platform/issues/19)) ([6a0d235](https://github.com/tomturing/hci-troubleshoot-platform/commit/6a0d23532644f2acd56b541e3a0b8b4e7b608e3a))
* **security:** securityContext加固 + Pod重启告警规则 + LimitRange兜底 ([#7](https://github.com/tomturing/hci-troubleshoot-platform/issues/7)/[#8](https://github.com/tomturing/hci-troubleshoot-platform/issues/8)/[#9](https://github.com/tomturing/hci-troubleshoot-platform/issues/9)) ([89b9c08](https://github.com/tomturing/hci-troubleshoot-platform/commit/89b9c083f06d1fb97d726a00298891f8fb328d26))
* **seeds:** 修复 00_baseline.sql 的验证 SQL — 移除不存在的 ts 列，与 dbmate 原生表结构对齐 ([#84](https://github.com/tomturing/hci-troubleshoot-platform/issues/84)) ([7365c1e](https://github.com/tomturing/hci-troubleshoot-platform/commit/7365c1e79841efa1b44c8ff33be53c6b32200db4))
* **sop-ingest:** 同名文件内容更新时改为 upsert 而非静默跳过 ([f6fdba3](https://github.com/tomturing/hci-troubleshoot-platform/commit/f6fdba309762ad36f0d496d984ff45f46df9df54))
* **sop-manage:** 修复发布失败 [object Object] + 新增导入/查看/编辑功能 ([27571d5](https://github.com/tomturing/hci-troubleshoot-platform/commit/27571d559ca884989cbe9e314e1a98c600a53916))
* **sop+category:** 修复分类SOP覆盖联动、支持正文编辑与重新分块、修复数据混乱 ([0fd28f4](https://github.com/tomturing/hci-troubleshoot-platform/commit/0fd28f4b1c5b270183ccfae3e5e62fa35487d028))
* **sop:** 修复SOP技能目录挂载及关键字覆盖 ([6fbb4cd](https://github.com/tomturing/hci-troubleshoot-platform/commit/6fbb4cddcfb74302dc5087ff9c57a53463c0c520))
* **store:** 修复流式结束后isStreaming不触发Vue重渲染的根本原因 ([b4e4e10](https://github.com/tomturing/hci-troubleshoot-platform/commit/b4e4e1051b5c499b4be5e9d08998d0ccb5e925b7))
* **store:** 方案A-在流式结束前await nextTick消灭阶段2到3切换竞态 ([6204fb5](https://github.com/tomturing/hci-troubleshoot-platform/commit/6204fb5f14fd4ecc1acdd7ee49a772833802527a))
* **stream/ui:** 修复SSE流截断换行的问题，并在流式期间暂缓渲染交互式命令块 ([dcab8c8](https://github.com/tomturing/hci-troubleshoot-platform/commit/dcab8c8503675715c6a3917221bd3055efaa3d89))
* Task26/27 E2E 验证完成 - KB push 链路修复 + Scheduler RBAC + openclaw 注册 ([9e52efa](https://github.com/tomturing/hci-troubleshoot-platform/commit/9e52efab59a6cc01ed4b2c350369a07c59bfaae3))
* **task30:** 修复 conversation-service 评分再计算的两处缺陷 ([f3d20d6](https://github.com/tomturing/hci-troubleshoot-platform/commit/f3d20d6eb1e2f7afe517e9bb4fa98259052d02ef))
* **task30:** 修复评分链路与重复提问统计关键缺陷 ([d820e89](https://github.com/tomturing/hci-troubleshoot-platform/commit/d820e896abdf81ad8cf3fc277160542304b0feed))
* **terminal-bridge:** rewrite bat in pure ASCII to fix GBK/UTF-8 encoding issue ([9b78f97](https://github.com/tomturing/hci-troubleshoot-platform/commit/9b78f970c4a49a5336adb4412b16ff37757c864b))
* **terminal:** 修复下载按钮无效问题 ([cb03527](https://github.com/tomturing/hci-troubleshoot-platform/commit/cb03527f18da08142a83684759a583202cd0c475))
* **ui:** 修复流式输出期间Markdown代码块无法实时截断解析渲染为CommandBlock的Bug ([0810d4a](https://github.com/tomturing/hci-troubleshoot-platform/commit/0810d4af73e02702d2a36a05f3d6f3ca8c13cd8c))
* **ui:** 修复阶段3升级渲染不生效的根本原因 ([564a8e0](https://github.com/tomturing/hci-troubleshoot-platform/commit/564a8e0eb128e9fc4520ccf74a058c22cfaa13df))
* **ui:** 分离SSH终端与历史工单的抽屉宽度状态，修复拖动相互影响问题 ([4274aa5](https://github.com/tomturing/hci-troubleshoot-platform/commit/4274aa5e1c3cdec882be1f7c12d2e1dd4a157411))
* **ui:** 方案B-统一流式与完成态渲染通道，彻底消灭切换竞态 ([7c032d1](https://github.com/tomturing/hci-troubleshoot-platform/commit/7c032d1cf720dd434890d7ae92ffe0a7f54d756a))
* **ui:** 方案B优化-重构段落拆分逻辑，放弃正则替换为 marked AST 彻底解决 Markdown 解析问题 ([3cddf79](https://github.com/tomturing/hci-troubleshoot-platform/commit/3cddf7966479c2cef2884e345a381c87d5d59448))
* **ui:** 解决el-drawer钉住后点击穿透被阻挡问题并支持边缘拖拽改变宽度 ([e09f1fa](https://github.com/tomturing/hci-troubleshoot-platform/commit/e09f1faf68ceca4f254ad86f60d7311946e357b1))
* 修复 categories.set_dependencies 参数签名不匹配 ([#95](https://github.com/tomturing/hci-troubleshoot-platform/issues/95)) ([54484e7](https://github.com/tomturing/hci-troubleshoot-platform/commit/54484e7346ebe13064573985edb4c6194bfe8d4f))
* 修复 DB schema 漂移 — 补齐缺失表列 + 全套事件文档 ([#108](https://github.com/tomturing/hci-troubleshoot-platform/issues/108)) ([80b56fc](https://github.com/tomturing/hci-troubleshoot-platform/commit/80b56fcf4238748671764dc957f7727f8d365990))
* 修复 kb-service 导入功能 ([#135](https://github.com/tomturing/hci-troubleshoot-platform/issues/135)) ([0667cdc](https://github.com/tomturing/hci-troubleshoot-platform/commit/0667cdcc29eaaf6615c3ea07d41887e83725a9ad))
* 修复 KbCategory 模型重复定义导致 Table already defined 错误 ([#94](https://github.com/tomturing/hci-troubleshoot-platform/issues/94)) ([3b8d90a](https://github.com/tomturing/hci-troubleshoot-platform/commit/3b8d90a15d1dc4e0e9e528de2f21aa620becfcf3))
* 修复 KBD pipeline 三项 bug ([36ac11b](https://github.com/tomturing/hci-troubleshoot-platform/commit/36ac11bb79e1e79fed244d8100758807288ca860))
* 修复 openclaw 网关 400 及 KBD 发布 500 问题 ([#145](https://github.com/tomturing/hci-troubleshoot-platform/issues/145)) ([ff60692](https://github.com/tomturing/hci-troubleshoot-platform/commit/ff60692f9d164afc854207a493794b166197d3f3))
* 修复 Prometheus 告警规则 namespace 过滤条件 ([#70](https://github.com/tomturing/hci-troubleshoot-platform/issues/70)) ([beba21a](https://github.com/tomturing/hci-troubleshoot-platform/commit/beba21a29c7afe4118b5b7278ac931268f9f1098))
* 修复 seed_categories.py JSONB 字符串解析问题 ([#93](https://github.com/tomturing/hci-troubleshoot-platform/issues/93)) ([3d373c4](https://github.com/tomturing/hci-troubleshoot-platform/commit/3d373c4272a28c21b5529e96043f50ab773943ac))
* 修复 SQLAlchemy 保留属性 metadata 冲突导致 kb-service 启动失败 ([#92](https://github.com/tomturing/hci-troubleshoot-platform/issues/92)) ([6807c1f](https://github.com/tomturing/hci-troubleshoot-platform/commit/6807c1fb15e6195fee8e32ebe79d19bc90a3693a))
* 修复K3s发布脚本静默退出与sudo交互卡住 ([1baac2b](https://github.com/tomturing/hci-troubleshoot-platform/commit/1baac2b51c46680d33f0adb160906fb41ebe354e))
* 修复截图详情字段3/4内联内容丢失导致只显示可见内容一栏的问题 ([a3223d0](https://github.com/tomturing/hci-troubleshoot-platform/commit/a3223d00a0e0b84d2a3c6a83b2166cc1789cd1f3))
* 修复截图说明 v2 格式解析——支持 BACKGROUND/TYPE/FULL_TEXT/KEY/TIPS 五字段，修复全显示为其他截图和内容溢出问题 ([acec87f](https://github.com/tomturing/hci-troubleshoot-platform/commit/acec87f637e443e118a9496ef48d1e677bc94c81))
* 修复日志截图识别——改进OCR Prompt照录英文日志+黑色背景兜底分类，更新方案文档 ([d708124](https://github.com/tomturing/hci-troubleshoot-platform/commit/d7081246de046e118988099312efc2b3d2e15263))
* 修复状态机设计问题 ([#102](https://github.com/tomturing/hci-troubleshoot-platform/issues/102)) ([37d44f5](https://github.com/tomturing/hci-troubleshoot-platform/commit/37d44f5384832c9643e7c06a4312f1a5616c0865))
* 修复空 SSE 响应检测逻辑 ([06bb1d1](https://github.com/tomturing/hci-troubleshoot-platform/commit/06bb1d13df27b5f1a4c141efe239bea3f19c345d))
* 在 prometheus Service 定义前添加缺失的 YAML 文档分隔符 ([#73](https://github.com/tomturing/hci-troubleshoot-platform/issues/73)) ([445ece1](https://github.com/tomturing/hci-troubleshoot-platform/commit/445ece1f93c1fc9ee21f48c9ce0e6dfb51bcf049))
* 增加 db-password-check Job 超时时间到 180s ([#72](https://github.com/tomturing/hci-troubleshoot-platform/issues/72)) ([a5b08e6](https://github.com/tomturing/hci-troubleshoot-platform/commit/a5b08e6e3768e619d2960f4f45ee501e17316cd6))
* 增加Helm发布锁保护并固定kubeconfig ([330c670](https://github.com/tomturing/hci-troubleshoot-platform/commit/330c67056dcd4a496869d700efde8304fa72025b))
* 恢复 admin-ui/customer-ui nginx emptyDir volumes ([#68](https://github.com/tomturing/hci-troubleshoot-platform/issues/68)) ([528aa21](https://github.com/tomturing/hci-troubleshoot-platform/commit/528aa2156df90daf134a97af5efde6389af6115f))
* 截图详情始终显示字段2/3；修复Vision截断导致字段缺失（max_tokens+补全逻辑） ([23ce5d1](https://github.com/tomturing/hci-troubleshoot-platform/commit/23ce5d193326e47e87ad12f122083010eefdfa59))
* 添加 api-gateway python-multipart 依赖 ([#137](https://github.com/tomturing/hci-troubleshoot-platform/issues/137)) ([01fa142](https://github.com/tomturing/hci-troubleshoot-platform/commit/01fa1422c37d89fe9a417291beda9c9d81a3d519))
* 添加 kb-service python-multipart 依赖 ([#136](https://github.com/tomturing/hci-troubleshoot-platform/issues/136)) ([523db3a](https://github.com/tomturing/hci-troubleshoot-platform/commit/523db3a6d63053f26fb522944912a455ea0e4f62))
* 清理 PR [#108](https://github.com/tomturing/hci-troubleshoot-platform/issues/108) 误重建的废弃表，修正 schema_repair.sql ([#113](https://github.com/tomturing/hci-troubleshoot-platform/issues/113)) ([35b8ee7](https://github.com/tomturing/hci-troubleshoot-platform/commit/35b8ee780e0ec92210d353c5d664ee61fcb34cca))
* 移除 CoreDNS hosts 插件配置，改由 Clash fake-ip-filter 解决 GitHub 解析问题 ([#71](https://github.com/tomturing/hci-troubleshoot-platform/issues/71)) ([097a3a1](https://github.com/tomturing/hci-troubleshoot-platform/commit/097a3a1615d63cfd1890baa732da097fe1a24572))


### ♻️ 代码重构

* api-gateway 透明代理重构 ([#138](https://github.com/tomturing/hci-troubleshoot-platform/issues/138)) ([f52b84a](https://github.com/tomturing/hci-troubleshoot-platform/commit/f52b84abd001f653854cfffe43111336033e5150))
* **docs:** 重组 solution/events 目录结构 ([#107](https://github.com/tomturing/hci-troubleshoot-platform/issues/107)) ([b694108](https://github.com/tomturing/hci-troubleshoot-platform/commit/b694108cd01eefc819d0c8cb1e1af599e7dd393f))
* **gitops:** 按 ArgoCD 实例重构 argo-apps 目录为 local/ 和 cloud/ ([#25](https://github.com/tomturing/hci-troubleshoot-platform/issues/25)) ([0be0185](https://github.com/tomturing/hci-troubleshoot-platform/commit/0be0185cc9e496717948470ceec88dfcc571bc22))
* **kbd:** 数据管道脚本改造为调用 kb-service API ([#90](https://github.com/tomturing/hci-troubleshoot-platform/issues/90)) ([9cfd107](https://github.com/tomturing/hci-troubleshoot-platform/commit/9cfd1076da01f858fc8568d5ce452b0f07218134))
* **observability:** alertmanager-config Secret 迁入双仓模式（Helm + env repo） ([2ae3442](https://github.com/tomturing/hci-troubleshoot-platform/commit/2ae3442a641a88e6253e8014fe37a2bbffb8c876))
* **terminal-bridge:** 替换为 Go 实现，移除 Python/PyInstaller 方案 ([9224e51](https://github.com/tomturing/hci-troubleshoot-platform/commit/9224e51b061af4f10c70d130180018808a78d627))
* **terminal:** 改为 localhost Bridge 模式，移除服务端 SSH 代理 ([86b3d39](https://github.com/tomturing/hci-troubleshoot-platform/commit/86b3d39894812b67449a036987991e79339b13ab))
* **ui:** 恢复历史工单与SSH终端为抽屉(Drawer)，并且宽度动态适配为两翼 ([08a132f](https://github.com/tomturing/hci-troubleshoot-platform/commit/08a132fb8ca47f8f2c94aa8b1d650dad9d5c47d6))
* 知识库架构重构 —— 删除 data-pipeline、清理 T17 死代码、文档目录重构 ([#100](https://github.com/tomturing/hci-troubleshoot-platform/issues/100)) ([5d807f4](https://github.com/tomturing/hci-troubleshoot-platform/commit/5d807f48c1d33a8783838ef166f74c630ba2be01))


### 📝 文档

* add DUAL-012 entry for pairing required on external browser access ([02bc157](https://github.com/tomturing/hci-troubleshoot-platform/commit/02bc1577e1faae5bdf8f28d2f6145ecf53ae7b46))
* add DUAL-012 entry for pairing required on external browser access ([523b1fe](https://github.com/tomturing/hci-troubleshoot-platform/commit/523b1fe8f818e74dd6dd1d083d39e2b06a20b4ca))
* **AGENTS.md:** 补充 Copilot 提交 PR 的两条强制规则 ([#97](https://github.com/tomturing/hci-troubleshoot-platform/issues/97)) ([0747298](https://github.com/tomturing/hci-troubleshoot-platform/commit/07472981d8e0cceb434df5d0a30b12a80dead02d))
* **copilot-instructions:** 补充 Copilot PR 提交两条强制规则 ([#98](https://github.com/tomturing/hci-troubleshoot-platform/issues/98)) ([c28f86f](https://github.com/tomturing/hci-troubleshoot-platform/commit/c28f86f49c2b5e397f39af4f94a7ac28ca302fee))
* **kb:** 完善知识库设计.md §7 知识导入方法（KBD + SOP） ([a0dea32](https://github.com/tomturing/hci-troubleshoot-platform/commit/a0dea3285a96587e7b764da363c9ae2660016bd2))
* **kb:** 整合 SOP 导入文档到知识库设计.md §7.2 ([55482bd](https://github.com/tomturing/hci-troubleshoot-platform/commit/55482bdd044f52fd64d029e041da0f6f1cd2fcd8))
* **kb:** 补充 classify LLM 集成原始设计与优化说明（v4.5） ([607de73](https://github.com/tomturing/hci-troubleshoot-platform/commit/607de73f7b719247c9dce985b678b9c9033a86ae))
* **knowledge-base:** 重构知识库设计文档，归档老方案 ([#101](https://github.com/tomturing/hci-troubleshoot-platform/issues/101)) ([59ae7be](https://github.com/tomturing/hci-troubleshoot-platform/commit/59ae7be8c7ba1035b0554aa4094ffa7e3f84205b))
* 修复 README.md 中的 ArgoCD App 路径和描述 ([#41](https://github.com/tomturing/hci-troubleshoot-platform/issues/41))（ubuntu_sz_copilot） ([3a62b30](https://github.com/tomturing/hci-troubleshoot-platform/commit/3a62b30a34ba77fea214e146d6e2f256582e8485))
* 同步 Git 规则到 AGENTS.md 和 copilot-instructions.md ([#82](https://github.com/tomturing/hci-troubleshoot-platform/issues/82)) ([63ef07f](https://github.com/tomturing/hci-troubleshoot-platform/commit/63ef07f3d2ec37b58c29687fd39ff2d70c86d399))
* 同步 Task 30 完成状态到项目进展文档 ([5225849](https://github.com/tomturing/hci-troubleshoot-platform/commit/5225849cd7dd5ecbe69be5a814530658335f8640))
* 数据库架构重构 - 基于知识库方案B精简至11张表 ([#86](https://github.com/tomturing/hci-troubleshoot-platform/issues/86)) ([54bf2e6](https://github.com/tomturing/hci-troubleshoot-platform/commit/54bf2e655af718d52313385c02a9f518d7c6b9d7))
* 新增 AI层×RAG层对接架构决策文档(doc 15)，更新 01/12/13 交叉引用 ([a5f6919](https://github.com/tomturing/hci-troubleshoot-platform/commit/a5f6919bb36560c99f5aa476d2b1b3f5e40b9a6d))
* 新增 Task 28/31 Agent 任务编排文档（19_任务编排.md） ([4ef143a](https://github.com/tomturing/hci-troubleshoot-platform/commit/4ef143a1c46c1d1939268b0956261a86c510f6fb))
* 新增§8迭代记录（Task25 ETL + Task28 Prometheus） ([215cf28](https://github.com/tomturing/hci-troubleshoot-platform/commit/215cf28580566d4124270c2d88b2cf8891cc9a8d))
* 新增20_任务编排补齐prompt_audit实现缺口 ([02a2194](https://github.com/tomturing/hci-troubleshoot-platform/commit/02a219441d507decea3030184262ebfe1f35415a))
* 新增任务编排设计文档(18_任务编排.md) ([7624b3e](https://github.com/tomturing/hci-troubleshoot-platform/commit/7624b3e40b127a0c65d83bf354dc406406550196))
* 新增评分评价体系与客户端设计文档，完善任务计划与验收标准 ([0790a5c](https://github.com/tomturing/hci-troubleshoot-platform/commit/0790a5c0e58436d0c83192b73208c958a13180c6))
* 更新 09_项目进展.md Task 26/27 状态为已完成，新增 §2.18 验证记录 ([9e52efa](https://github.com/tomturing/hci-troubleshoot-platform/commit/9e52efab59a6cc01ed4b2c350369a07c59bfaae3))
* 更新交付标准化看板，补充 GAP-06/ADR-005 完成状态 ([dd1c1c1](https://github.com/tomturing/hci-troubleshoot-platform/commit/dd1c1c13266f2866b17d868a6d443058610b26e6))
* 更新详细执行计划（P0-P3，Task25-29）- 2026-03-10 ([67ca425](https://github.com/tomturing/hci-troubleshoot-platform/commit/67ca4258df29260b9cff01e372ffbd2224d6aa9e))
* 更新项目进展 - Task 29 完成记录（§8.4 新增） ([0aa3e75](https://github.com/tomturing/hci-troubleshoot-platform/commit/0aa3e7593569d59208011e55a97e53f9876db364))
* 更新项目进展文档至 2026-03-10 ([bfbb6ad](https://github.com/tomturing/hci-troubleshoot-platform/commit/bfbb6ad57766304aa58be2ce5a72caa5031df5d1))
* 添加团队避坑指南 skill ([#35](https://github.com/tomturing/hci-troubleshoot-platform/issues/35)) ([d142030](https://github.com/tomturing/hci-troubleshoot-platform/commit/d1420308dbcc097cffc91cf24ac2af31fabadbdb))
* 统一 ArgoCD NodePort 端口为 30808（本地+云端） ([#74](https://github.com/tomturing/hci-troubleshoot-platform/issues/74)) ([8d9f43a](https://github.com/tomturing/hci-troubleshoot-platform/commit/8d9f43ad7b04504920082b0e0d4a9c3b19400755))
* 补充三阶段横向对比矩阵及阶段三详细评估到 doc 15 ([4972fba](https://github.com/tomturing/hci-troubleshoot-platform/commit/4972fba8cdb6abc55c330768e98a8023dfe78a6b))
* 补充任务编排文档与模板 ([b1806ee](https://github.com/tomturing/hci-troubleshoot-platform/commit/b1806eea54b71b2d74c4eb597048ff42b025dffa))
* 补充发布指南容器/数据库发布逻辑和 PR 检查项 ([#125](https://github.com/tomturing/hci-troubleshoot-platform/issues/125)) ([f2e12fb](https://github.com/tomturing/hci-troubleshoot-platform/commit/f2e12fb3013f36af849e837be435dde2c64f904f))
* 阶段一外挂RAG验收完成（2026-03-10）- 4-Tier Prompt+SOP命中+Loki日志全部通过 ([38e8381](https://github.com/tomturing/hci-troubleshoot-platform/commit/38e838182be8404349b681a1efd275aec01de297))

## [2.2.0](https://github.com/tomturing/hci-troubleshoot-platform/compare/v2.1.0...v2.2.0) (2026-04-07)


### ✨ 新功能

* add multi-assistant CLI adapters and native nanoclaw runtime ([86c1202](https://github.com/tomturing/hci-troubleshoot-platform/commit/86c1202ced321b2fde85038caf07c201a8ae5be5))
* add terminal_bridge.exe to downloads for customer UI ([4b78d82](https://github.com/tomturing/hci-troubleshoot-platform/commit/4b78d829f9b3bff4fd3a241489dda7d8a771eab5))
* add terminal_bridge.exe to downloads for customer UI ([6f0844a](https://github.com/tomturing/hci-troubleshoot-platform/commit/6f0844a0c6757391d56df95aa1e7f8ec4f7d2918))
* **admin:** 调整侧边栏菜单顺序，按业务优先级排列 ([#103](https://github.com/tomturing/hci-troubleshoot-platform/issues/103)) ([d999647](https://github.com/tomturing/hci-troubleshoot-platform/commit/d999647abc593dee49c35ed639c58c9ede0a9ecc))
* **ai-layer:** LearningClaw+ProductionClaw 一 Pod 一 Case 架构实现 ([60d7aec](https://github.com/tomturing/hci-troubleshoot-platform/commit/60d7aec827f7ffdb1788d2a2f12ffbdf233558a2))
* **api-gateway:** Task 37 SSH 代理与终端交互后端能力 [model: opus] ([96b4212](https://github.com/tomturing/hci-troubleshoot-platform/commit/96b42128a64289f479c97ed2dc9c112460d2ba68))
* ArgoCD 升级脚本增强 + Git commit 标识规范 ([#76](https://github.com/tomturing/hci-troubleshoot-platform/issues/76)) ([4db398a](https://github.com/tomturing/hci-troubleshoot-platform/commit/4db398a9d5e510e34ce29d1a72aae712287deea8))
* **case-service:** 实现 QualityScoreService (Task 30-C) [model: opus] ([2e1d412](https://github.com/tomturing/hci-troubleshoot-platform/commit/2e1d4121639fee7d88399493668b489422fc8fbd))
* **case-service:** 实现工单关闭逻辑 (Task 30-B) [model: sonnet] ([d8abffe](https://github.com/tomturing/hci-troubleshoot-platform/commit/d8abffe65df120195ee8173b5854a31561f91f76))
* **ci:** dev/staging 环境自动晋级，prod 需手动审批 ([#69](https://github.com/tomturing/hci-troubleshoot-platform/issues/69)) ([c55820f](https://github.com/tomturing/hci-troubleshoot-platform/commit/c55820f5c28175bbe0c2e63c5200e81a17b7efe6))
* **conversation:** 实现用户评分API (Task 30-E) ([17d4928](https://github.com/tomturing/hci-troubleshoot-platform/commit/17d492841beb8e3c58c4f016f16c1f98ec9c571c))
* **conversation:** 实现重复提问检测功能 ([3325e8b](https://github.com/tomturing/hci-troubleshoot-platform/commit/3325e8b113cf726ae186d1e1fc84fac3a4fc5cdb))
* **customer:** Markdown 渲染改造，支持标题、列表、引用、代码块 ([c0c5f1c](https://github.com/tomturing/hci-troubleshoot-platform/commit/c0c5f1cf34b5c937e03e57546f15a54301e6155e))
* **customer:** Task 35 命令卡片化与一键发送到终端 ([662e351](https://github.com/tomturing/hci-troubleshoot-platform/commit/662e3514a5a6d20177966e306fc19f6b307b7281))
* **customer:** Task 36 侧边栏 SSH 登录与交互终端页面 ([dfe65cd](https://github.com/tomturing/hci-troubleshoot-platform/commit/dfe65cdea27d3db9681236577db1df622e3e8e6e))
* **database:** 数据库表清理迁移脚本 ([#91](https://github.com/tomturing/hci-troubleshoot-platform/issues/91)) ([0eb1535](https://github.com/tomturing/hci-troubleshoot-platform/commit/0eb1535da03a439cb49954f5defb91a8de5f1713))
* **data:** postgres 服务支持 NodePort 配置 ([#43](https://github.com/tomturing/hci-troubleshoot-platform/issues/43)) ([a4d5104](https://github.com/tomturing/hci-troubleshoot-platform/commit/a4d51044767207841764fe5ab74bc4ddfed76c6f))
* **db:** 新增评分评价体系迁移脚本 (migrate_evaluation_v1) ([4ae2659](https://github.com/tomturing/hci-troubleshoot-platform/commit/4ae2659f96d9d9be814034f18feedcc18fd1308b))
* **etl:** Task 25 P0 产品案例ETL数据管道 - fetcher/converter/enricher/reviewer_cli/ingestor/pipeline 六脚本 + ETL依赖 ([f12d8ff](https://github.com/tomturing/hci-troubleshoot-platform/commit/f12d8ff95f8de083268af285f14c1c656b611fd2))
* frontend dual apps ([2620f13](https://github.com/tomturing/hci-troubleshoot-platform/commit/2620f13b7d43a0f1d27241f757aa7c6531ae09db))
* **frontend:** 实现工单关闭后的评分卡组件 ([6b67221](https://github.com/tomturing/hci-troubleshoot-platform/commit/6b67221e15bbd8d0928c05ae438b1f01f5f924ce))
* Git 标识规则完善（增加 hostname + gpr 函数） ([#79](https://github.com/tomturing/hci-troubleshoot-platform/issues/79)) ([9d0c7aa](https://github.com/tomturing/hci-troubleshoot-platform/commit/9d0c7aa9d1887513fa4c0c1775918a2331c47461))
* **gitops:** 完成 hub-spoke prod 集群应用与发布手册修复 ([#61](https://github.com/tomturing/hci-troubleshoot-platform/issues/61))（aihci_copilot） ([8f6bb81](https://github.com/tomturing/hci-troubleshoot-platform/commit/8f6bb81cc63d8a9506d11d27cc105ee246a376df))
* **helm:** 支持 ghcr.io imagePullSecret 认证拉取镜像 ([#10](https://github.com/tomturing/hci-troubleshoot-platform/issues/10)) ([5513657](https://github.com/tomturing/hci-troubleshoot-platform/commit/5513657fa726091144cf22e04c464cde950ff61d))
* **helm:** 支持 ghcr.io imagePullSecret 认证拉取镜像 ([#31](https://github.com/tomturing/hci-troubleshoot-platform/issues/31)) ([c0cadf0](https://github.com/tomturing/hci-troubleshoot-platform/commit/c0cadf083229095b1a54e4cb6cc7273ee25c31b1))
* Ingress 添加 /openclaw 路由暴露 K3s OpenClaw WebUI ([c49a579](https://github.com/tomturing/hci-troubleshoot-platform/commit/c49a579795fefee6c56f187fac6eaae90f69e31e))
* K3s集群健壮性改进计划 Sprint1/2/3 全量实现 ([#62](https://github.com/tomturing/hci-troubleshoot-platform/issues/62))（ubuntu_sz_copilot） ([2172354](https://github.com/tomturing/hci-troubleshoot-platform/commit/2172354530ecb4fb7a75fb0f0536ce4e19d52c77))
* **k8s:** K3s 生产级 Helm 部署架构落地及问题修复 ([cd0ea1f](https://github.com/tomturing/hci-troubleshoot-platform/commit/cd0ea1fb15d4d176f6b3334136a6fb71eff8cdc0))
* K8s设计文档 + Helm Chart骨架 + 配置统一整合 ([61842a3](https://github.com/tomturing/hci-troubleshoot-platform/commit/61842a390a26b5000b159190a62f1aa289a9233f))
* **kb-service:** 实现知识库模块核心功能 ([#87](https://github.com/tomturing/hci-troubleshoot-platform/issues/87)) ([eb5265f](https://github.com/tomturing/hci-troubleshoot-platform/commit/eb5265f29386667254437b8967e6db3970d924f6))
* **kb-service:** 扩展知识库 API + 代码质量修复 ([#89](https://github.com/tomturing/hci-troubleshoot-platform/issues/89)) ([c9185e0](https://github.com/tomturing/hci-troubleshoot-platform/commit/c9185e020de5a2140559e6d609ea652f3369f294))
* **kbd:** KBD知识生产管道v1 + 审核UI + 59个单元测试 ([#83](https://github.com/tomturing/hci-troubleshoot-platform/issues/83)) ([33dcca3](https://github.com/tomturing/hci-troubleshoot-platform/commit/33dcca341fa2d9307f5b963412f761d2ea7c2844))
* **kb:** 完成 SOP 批量摄入 + 修复大文件 Embedding 超时问题 ([0231897](https://github.com/tomturing/hci-troubleshoot-platform/commit/02318976f25ccb336b90e0cb8393cbaa756871a2))
* **observability:** Task 28 Prometheus进K3s - Helm模板+RBAC+Grafana数据源+5服务/metrics端点 ([969b02c](https://github.com/tomturing/hci-troubleshoot-platform/commit/969b02c002e15f4220725a148f1ac8b404fab08b))
* **observability:** 增加Pod异常监测与飞书告警能力 ([d61f6c5](https://github.com/tomturing/hci-troubleshoot-platform/commit/d61f6c58a6de09ab7dd9725f138979716e6f061f))
* **obs:** hci-platform-obs 引入 env 仓库 values，Grafana 密码由环境仓库统一管理 ([#8](https://github.com/tomturing/hci-troubleshoot-platform/issues/8)) ([aec7b98](https://github.com/tomturing/hci-troubleshoot-platform/commit/aec7b9821c43532ed37e1abc9ddf9ec6b1cd8dbd))
* **openclaw:** 挂载宿主机 /srv/openclaw/shared 到容器 /shared（只读） ([2273545](https://github.com/tomturing/hci-troubleshoot-platform/commit/2273545fe8d5d479e15ad65b028cc2bc5eee3a90))
* **postgres:** 支持 NodePort 配置以便外部访问数据库 ([#42](https://github.com/tomturing/hci-troubleshoot-platform/issues/42)) ([e16e664](https://github.com/tomturing/hci-troubleshoot-platform/commit/e16e6644a467af4a6acf935bc72d69a2f75bcecd))
* **S0/S6:** S0候选确认模式v2 + S6三选项闭环 + 数据库v6.3全量落地 ([a356183](https://github.com/tomturing/hci-troubleshoot-platform/commit/a356183aa2c9efbe73768c79ac37c140e1a04db9))
* **s0:** S0 意图识别与分类基线重构 ([#88](https://github.com/tomturing/hci-troubleshoot-platform/issues/88)) ([a9fbd31](https://github.com/tomturing/hci-troubleshoot-platform/commit/a9fbd3102df66f13314e25a377775eccda392d90))
* **sop:** 新增虚拟机开关机失败排障SOP知识库 ([2905a3c](https://github.com/tomturing/hci-troubleshoot-platform/commit/2905a3c19b6aa1332b6427e6c28b9377a3f01262))
* **storage:** postgres PV Retain策略 + pg_dump备份 + openclaw挂载精简 ([6182368](https://github.com/tomturing/hci-troubleshoot-platform/commit/61823688d71258088bccabce421681d9621424f0))
* **task30+etl:** Task 30 A-F 全量验证通过 + ETL P0 KB数据建设 ([27a35ff](https://github.com/tomturing/hci-troubleshoot-platform/commit/27a35ff5f2a13d4a82109be042b06f2a46a31271))
* **terminal-bridge:** nginx 支持 exe 下载 + release 脚本检查 + public 目录占位 ([8895a3c](https://github.com/tomturing/hci-troubleshoot-platform/commit/8895a3c9b02a2cc0eb5958dcd167739c12e02ddb))
* **terminal-bridge:** 完整源码+打包脚本+release脚本优化 ([e453069](https://github.com/tomturing/hci-troubleshoot-platform/commit/e45306941e23c7c6dcddfab03388afd015362e46))
* **terminal-bridge:** 添加静态文件托管支持 terminal_bridge.exe 下载 ([fdac9d1](https://github.com/tomturing/hci-troubleshoot-platform/commit/fdac9d1207d128836a94509198190765468f53fe))
* **test:** Task 29 Phase 4 测试覆盖 + CI/CD ([b71bafa](https://github.com/tomturing/hci-troubleshoot-platform/commit/b71bafa2815ac17b4ca09107d38d207b3fcd6b49))
* **ui:** 实现AI回复三阶段渲染状态机（thinking→流式→CommandBlock升级） ([e7842cb](https://github.com/tomturing/hci-troubleshoot-platform/commit/e7842cbcf23d6c023b7281c34bfef5dc7b106b48))
* 三层自动化防御 - PostSync冒烟测试 + CI探针路径对齐检查 ([#67](https://github.com/tomturing/hci-troubleshoot-platform/issues/67))（ubuntu_sz_copilot） ([fe67a22](https://github.com/tomturing/hci-troubleshoot-platform/commit/fe67a22bb0ebaf5277c73dda65c1525138de2f9e))
* 优化SSH终端与历史工单交互及文案样式 ([c00cf2f](https://github.com/tomturing/hci-troubleshoot-platform/commit/c00cf2f05871d74c9af4e2a1dc5c0b181bef4ac4))
* 全自动工作流 — cleanup 通过后自动创建审查 Session ([e12fdc6](https://github.com/tomturing/hci-troubleshoot-platform/commit/e12fdc62dd91c49190befb87bea7d284eac48768))
* 升级 ArgoCD 到 v3.3.6 并新增 repo-server copyutil watchdog ([882ac86](https://github.com/tomturing/hci-troubleshoot-platform/commit/882ac866bb915cc3ce47cdf085ca71e65b6b7b40))
* 合并 ST-A1 (SSE 错误回传) + ST-B1 (KB pgvector 表定义) 功能代码 ([9dc8024](https://github.com/tomturing/hci-troubleshoot-platform/commit/9dc80248cc69354e777d3043a3a542e336197386))
* 增加K3s一键发布与选择性镜像构建 ([c20d524](https://github.com/tomturing/hci-troubleshoot-platform/commit/c20d524df1229f6dea9c03fa82c8606d35ee68c4))
* 完善生产部署与多节点稳态能力，修复联调脚本可移植性与JSON组包问题 ([2bdb1f6](https://github.com/tomturing/hci-troubleshoot-platform/commit/2bdb1f6f278ea44c375615ece75e8c1e40f5ef1c))
* 完成全链路可观测性基建集成、微服务全流联调与文档系统中文化升级 ([4c6ba1b](https://github.com/tomturing/hci-troubleshoot-platform/commit/4c6ba1bd8158e7745a28a9e11c39fa79f6e2c202))
* 支持 global.publicUrl 配置路径路由模式下 Grafana Root URL（域名绑定 acli.sangfor.com.cn） ([3d6ae2a](https://github.com/tomturing/hci-troubleshoot-platform/commit/3d6ae2a9644384f7a6a8fa1c287769cf323d265f))
* 新增Admin API端点 - GET /api/cases/all (分页+筛选所有工单), /stats (统计), /clients (客户端列表) ([362eb45](https://github.com/tomturing/hci-troubleshoot-platform/commit/362eb45c5c87056b948fd78e451a711ef462b16f))
* 架构v2.0代码落地 — 多类型AI助手支持 ([05d1b99](https://github.com/tomturing/hci-troubleshoot-platform/commit/05d1b9990735b712f53ce9ab817e3ef96e0f12c1))
* 添加 ArgoCD Server NodePort 覆盖配置（端口 30808） ([#81](https://github.com/tomturing/hci-troubleshoot-platform/issues/81)) ([c14ec5f](https://github.com/tomturing/hci-troubleshoot-platform/commit/c14ec5f5e08dfadf0a7d0bf21388c9dbb8f2dc51))
* 生产环境加固 —— NetworkPolicy/HPA/openclaw ConfigMap/域名绑定/Tempo 2Gi ([363a676](https://github.com/tomturing/hci-troubleshoot-platform/commit/363a676229aa0459508eacc9e052619601b97f22))
* 质量门禁通过后自动流转 VK Issue 状态 (vk-hooks.sh + REST API) ([4b41b7a](https://github.com/tomturing/hci-troubleshoot-platform/commit/4b41b7a517490a0636a4296b8903ea5133b0a738))
* 避坑指南体系统一化升级 ([#60](https://github.com/tomturing/hci-troubleshoot-platform/issues/60))（aihci_copilot） ([5779f8f](https://github.com/tomturing/hci-troubleshoot-platform/commit/5779f8f43cfdcb0b3e518c949aecf2d2f684290e))
* 项目交付标准化整改（Sprint 1/2/3） ([#3](https://github.com/tomturing/hci-troubleshoot-platform/issues/3)) ([dd1c1c1](https://github.com/tomturing/hci-troubleshoot-platform/commit/dd1c1c13266f2866b17d868a6d443058610b26e6))


### 🐛 Bug 修复

* /admin 重定向改为 302，避免浏览器缓存旧 Location ([bfddaa8](https://github.com/tomturing/hci-troubleshoot-platform/commit/bfddaa840898df1e47c8a0fd31a0f0218adb9b39))
* /openclaw 无斜杠自动 301 跳转 /openclaw/（PIT-030） ([1d5a7fb](https://github.com/tomturing/hci-troubleshoot-platform/commit/1d5a7fb5e5a4e20e197326f0feb690e5b144f2c3))
* admin-ui nginx 加 absolute_redirect off，修复无斜杠访问 /admin 301 跳转到内部地址 ([6ac511a](https://github.com/tomturing/hci-troubleshoot-platform/commit/6ac511a2b553cacb98f5b6b3374a5cebef54ab4c))
* **admin:** 修复侧边栏菜单顺序，按 order 字段排序 ([#110](https://github.com/tomturing/hci-troubleshoot-platform/issues/110)) ([49429f0](https://github.com/tomturing/hci-troubleshoot-platform/commit/49429f0ba0025c14d7f80d4bfa92d95970b8ec05))
* AGENTS.md 改为真实文件，CLAUDE.md 改为 symlink，新增工作前必读章节 ([4aaaf76](https://github.com/tomturing/hci-troubleshoot-platform/commit/4aaaf76efc1f73daae92530fe363d16e21f50864))
* **alertmanager:** 修复 Clash fake-IP 导致飞书 webhook 无法连通（PIT-034） ([6237665](https://github.com/tomturing/hci-troubleshoot-platform/commit/6237665bb64bb2c9c5e6932968601810e1d5d9c3))
* **case-service:** prometheus_client 条件导入修复基础镜像兼容性\n\n- quality_score.py: 将 prometheus_client 改为条件导入，未安装时跳过指标上报\n- main.py: 将 prometheus_client 改为条件导入，/metrics 端点在无库时返回空内容\n- 解决 K3s 部署在旧镜像(2026.03.07-1)上缺少 prometheus_client 时服务崩溃的问题" ([d9d6b3b](https://github.com/tomturing/hci-troubleshoot-platform/commit/d9d6b3be0fe5b7ccdf7a2fdee22bf31251af2756))
* **ci:** build-hci-openclaw 登录 ghcr.io 改用 GHCR_PAT 以支持首次创建新包 ([#48](https://github.com/tomturing/hci-troubleshoot-platform/issues/48))（ubuntu_sz_copilot） ([7bc04dd](https://github.com/tomturing/hci-troubleshoot-platform/commit/7bc04dda2e0c599b08897aab936db8b679d6c6e9))
* **ci:** upload-sarif continue-on-error ([#15](https://github.com/tomturing/hci-troubleshoot-platform/issues/15)) ([6d55bdc](https://github.com/tomturing/hci-troubleshoot-platform/commit/6d55bdc33e1182229fb801da0820985789ad7574))
* **ci:** 为 release-please PR 添加状态检查旁路，解决发版 PR 永久卡住问题 ([#111](https://github.com/tomturing/hci-troubleshoot-platform/issues/111)) ([c644b81](https://github.com/tomturing/hci-troubleshoot-platform/commit/c644b815dd5c47ff5cac46a671b78c4b7caaac19))
* **ci:** 修复 build-and-push 和 auto-deploy-dev 的 always() 条件 ([#40](https://github.com/tomturing/hci-troubleshoot-platform/issues/40)) ([cc4d883](https://github.com/tomturing/hci-troubleshoot-platform/commit/cc4d8835bfa13c4304d33fca82891a8ea9aec737))
* **ci:** 修复 Docker build context ([#13](https://github.com/tomturing/hci-troubleshoot-platform/issues/13)) ([ac956ef](https://github.com/tomturing/hci-troubleshoot-platform/commit/ac956efdb41f1ee0cf0dd3dc92951beefa293250))
* **ci:** 修复 push 事件时所有 job 被级联跳过的问题 ([#12](https://github.com/tomturing/hci-troubleshoot-platform/issues/12)) ([2bd7021](https://github.com/tomturing/hci-troubleshoot-platform/commit/2bd7021862de5ea873b053da84ea34cd1c334edf))
* **ci:** 修复 push 到 main 时构建链被跳过的问题 ([#38](https://github.com/tomturing/hci-troubleshoot-platform/issues/38)) ([32eb7fb](https://github.com/tomturing/hci-troubleshoot-platform/commit/32eb7fbe25450518179b4d163a4929592181947c))
* **ci:** 将 hci-openclaw 从主构建矩阵拆分为独立 workflow ([#47](https://github.com/tomturing/hci-troubleshoot-platform/issues/47))（ubuntu_sz_copilot） ([cd5a683](https://github.com/tomturing/hci-troubleshoot-platform/commit/cd5a683b4a15b844eb9cb5aa66bdcd514964f750))
* **ci:** 将 hci-openclaw 从主构建矩阵拆分为独立 workflow ([#49](https://github.com/tomturing/hci-troubleshoot-platform/issues/49)) ([5ae7744](https://github.com/tomturing/hci-troubleshoot-platform/commit/5ae77449c4bc29a6900e600446d5f18237fa15dc))
* **ci:** 添加 always() 条件确保构建链在依赖跳过时仍能运行 ([#39](https://github.com/tomturing/hci-troubleshoot-platform/issues/39)) ([3c8dbef](https://github.com/tomturing/hci-troubleshoot-platform/commit/3c8dbefeec5761c594487a6ddf621352f852d763))
* **ci:** 环境同步改为串行执行，避免并发竞争 ([#104](https://github.com/tomturing/hci-troubleshoot-platform/issues/104)) ([04f51b9](https://github.com/tomturing/hci-troubleshoot-platform/commit/04f51b92de0a08f32ab750e1c3ce85006c0cd495))
* conversation-service DNS 搜索域硬编码旧命名空间 hci-troubleshoot ([#30](https://github.com/tomturing/hci-troubleshoot-platform/issues/30)) ([26410df](https://github.com/tomturing/hci-troubleshoot-platform/commit/26410dffefbd03e937befc037b9158576cf3e150))
* **conversation:** AI回复消息后台任务使用独立session保存 ([59abbb2](https://github.com/tomturing/hci-troubleshoot-platform/commit/59abbb22b7ab986511209485972809cb5bf4c0f6))
* **conversation:** get_messages 改用独立 session，彻底修复 assistant 消息不落库 ([bc762b5](https://github.com/tomturing/hci-troubleshoot-platform/commit/bc762b554945ee819364038252f687401f5fef23))
* **conversation:** 恢复 9d56852 回退的 knowledge-rag 依赖注入链 ([#45](https://github.com/tomturing/hci-troubleshoot-platform/issues/45))（ubuntu_sz_copilot） ([9595b2e](https://github.com/tomturing/hci-troubleshoot-platform/commit/9595b2ede8ad6e0327900c42f1dbfe11341bd492))
* **dashboard:** 三个面板添加 Init 容器指标覆盖 ImagePullBackOff 初始化容器异常 ([#57](https://github.com/tomturing/hci-troubleshoot-platform/issues/57)) ([9fb8823](https://github.com/tomturing/hci-troubleshoot-platform/commit/9fb8823848db0ed9184454d47e0c19ddcab17676))
* **db:** 修复 idle-in-transaction 导致 message INSERT 阻塞 ([be798ee](https://github.com/tomturing/hci-troubleshoot-platform/commit/be798ee57689e62a185f76931ba90869bf9e78f7))
* **db:** 修正 migration 文件命名格式 — 纯数字前缀以匹配 dbmate version 提取正则 ([#85](https://github.com/tomturing/hci-troubleshoot-platform/issues/85)) ([5894c7c](https://github.com/tomturing/hci-troubleshoot-platform/commit/5894c7c50fe2b32d88ea6ad4aa4af8bd18d6bedd))
* **deploy:** 修复 staging 环境 Pod 崩溃问题 ([#64](https://github.com/tomturing/hci-troubleshoot-platform/issues/64)) ([5be4a0c](https://github.com/tomturing/hci-troubleshoot-platform/commit/5be4a0c5460e8ae569ccc15a8a4bd1fefd7dfdb4))
* **deploy:** 修复健康检查路径和 Node.js 内存配置 ([#65](https://github.com/tomturing/hci-troubleshoot-platform/issues/65)) ([1db5973](https://github.com/tomturing/hci-troubleshoot-platform/commit/1db597304adb5a7d2f449bcebfcdf7ed016701de))
* **docs:** 将 admin-ui 事件文档移至模块目录下 ([#105](https://github.com/tomturing/hci-troubleshoot-platform/issues/105)) ([84b1a08](https://github.com/tomturing/hci-troubleshoot-platform/commit/84b1a08d85aa0b7477327937ca56dbb2e76edf44))
* **frontend:** admin tsconfig.node.json 补 composite:true，修复 vue-tsc -b 构建失败 ([bd8707b](https://github.com/tomturing/hci-troubleshoot-platform/commit/bd8707bc2f7b1e9dce103ec1b87420625e1746a4))
* **frontend:** 彻底规避 Docker 构建卡死和 lockfile 问题 ([e0d9f6b](https://github.com/tomturing/hci-troubleshoot-platform/commit/e0d9f6be86d746d2eb462183764eafc9c2923390))
* **gitops:** 固定Helm releaseName以消除不可变字段同步失败 ([43614a4](https://github.com/tomturing/hci-troubleshoot-platform/commit/43614a4fab7d85fffbb620bedda586eb8dccc796))
* hci-platform-data-staging 使用多源配置引用环境仓库 values ([#75](https://github.com/tomturing/hci-troubleshoot-platform/issues/75)) ([1fef02a](https://github.com/tomturing/hci-troubleshoot-platform/commit/1fef02a31ac50ff677b53f014aa79fed3cb5f6be))
* Helm ConfigMap 固化 KB_ENABLED 配置，与 kbService.enabled 联动 ([2935d49](https://github.com/tomturing/hci-troubleshoot-platform/commit/2935d49987838f6218b110b508477cae9685243a))
* **helm,build:** 修复无域名部署的5个生产环境问题 ([0393415](https://github.com/tomturing/hci-troubleshoot-platform/commit/03934157c562d4abdbd1bb9f3f9a0ec0ee103cae))
* **helm:** DATABASE_URL 改用可配置 postgresHost，支持跨 namespace 数据库访问 ([#23](https://github.com/tomturing/hci-troubleshoot-platform/issues/23)) ([200fe00](https://github.com/tomturing/hci-troubleshoot-platform/commit/200fe009b446c7d9a82234b0eca2aae0a0a66a7c))
* **helm:** hci-platform values.yaml 补充 postgres.nodePort 字段 ([#44](https://github.com/tomturing/hci-troubleshoot-platform/issues/44))（ubuntu_sz_claude） ([08f8f0f](https://github.com/tomturing/hci-troubleshoot-platform/commit/08f8f0ff00c854ac2d0c2d9c507aef424dc28ec1))
* **helm:** 去除 nginx emptyDir 重复配置（PR [#63](https://github.com/tomturing/hci-troubleshoot-platform/issues/63) 与 [#64](https://github.com/tomturing/hci-troubleshoot-platform/issues/64) 冲突遗留） ([#66](https://github.com/tomturing/hci-troubleshoot-platform/issues/66))（ubuntu_sz_copilot） ([0522700](https://github.com/tomturing/hci-troubleshoot-platform/commit/05227005eb64a611dff03b8b9921d580843d84cb))
* **helm:** 拆分 postgres Service 为 Headless + 独立 NodePort ([#50](https://github.com/tomturing/hci-troubleshoot-platform/issues/50)) ([5ac86a7](https://github.com/tomturing/hci-troubleshoot-platform/commit/5ac86a7b98fdb65fc521c4f0f87ff6ea935662f0))
* **infra:** 集群最佳实践补丁 — GitOps/资源限制/存储/RS清理 ([#55](https://github.com/tomturing/hci-troubleshoot-platform/issues/55))（ubuntu_gs_copilot） ([e67cb67](https://github.com/tomturing/hci-troubleshoot-platform/commit/e67cb67a1747b8909177bbc67a72740c0d452365))
* **k3s:** prevent premature exits in deployment scripts ([663d5cb](https://github.com/tomturing/hci-troubleshoot-platform/commit/663d5cb8b5ee5394b7caebb8aacdf4b4ac77d335))
* kb-service 204 response_class + Trivy 仅上报 ([#14](https://github.com/tomturing/hci-troubleshoot-platform/issues/14)) ([3f5326d](https://github.com/tomturing/hci-troubleshoot-platform/commit/3f5326d18e1dba43c1909c8d87cf95042b16f73e))
* **kb-service:** response_model=None 修复 FastAPI 0.109.0 status_code=204 断言 ([#16](https://github.com/tomturing/hci-troubleshoot-platform/issues/16)) ([b480f6c](https://github.com/tomturing/hci-troubleshoot-platform/commit/b480f6c9aaa513bcb56ddb91c82c6bdf1d3a2270))
* kbService 添加 enabled: false 开关，防止未构建镜像时意外部署 ([f1b3e39](https://github.com/tomturing/hci-troubleshoot-platform/commit/f1b3e39103e6aa8b6ef5a753cfbe18cfd43dc612))
* **kb:** SQLAlchemy metadata保留字修复+BGE hostPath挂载，kbService启用 ([6a231dd](https://github.com/tomturing/hci-troubleshoot-platform/commit/6a231dd3459d8bb5d526a668f08fbab5f5dd8443))
* **kb:** 清理冗余 embedding 环境变量，移除 sop-skills HostPath 挂载，保留 BGE 本地模型路径 ([e88312d](https://github.com/tomturing/hci-troubleshoot-platform/commit/e88312da0a1a5c3bc6ac9c03342eaee4de550d10))
* **learningclaw:** DUAL-010~013 — API Key 注入链修复 + WebUI 接入 ([#21](https://github.com/tomturing/hci-troubleshoot-platform/issues/21)) ([02bc157](https://github.com/tomturing/hci-troubleshoot-platform/commit/02bc1577e1faae5bdf8f28d2f6145ecf53ae7b46))
* local K3s deploy fixes & one-click deploy improvements ([#17](https://github.com/tomturing/hci-troubleshoot-platform/issues/17)) ([b1695ea](https://github.com/tomturing/hci-troubleshoot-platform/commit/b1695ea656724e7a8c3b31e898bef4eca370b42b))
* **markdown:** 修复 marked breaks:true 在代码块内插入&lt;br&gt;破坏格式的问题 ([89b2767](https://github.com/tomturing/hci-troubleshoot-platform/commit/89b276748d25628ec8038325333bb7762a73271f))
* **observability:** 修复 Grafana 无数据问题 ([b6e7dec](https://github.com/tomturing/hci-troubleshoot-platform/commit/b6e7dec9eaa305af13966b24642e0d022056082f))
* **obs:** 修正 PVC storageClass 为 local-path 匹配现有 PVC，添加 ignoreDifferen… ([#9](https://github.com/tomturing/hci-troubleshoot-platform/issues/9)) ([9b65aa9](https://github.com/tomturing/hci-troubleshoot-platform/commit/9b65aa991d71f6b3849ed8f9b4f62b3f6ef951ee))
* **obs:** 默认启用 Grafana Ingress 修复 /grafana 路由被吞问题 ([#53](https://github.com/tomturing/hci-troubleshoot-platform/issues/53))（ubuntu_sz_claude） ([f392189](https://github.com/tomturing/hci-troubleshoot-platform/commit/f392189f8adbede8afa88e8ef4b9daaf7a3a1e24))
* openclaw ConfigMap subPath 权限问题 —— 改为 initContainer 复制方案 ([ac29ad7](https://github.com/tomturing/hci-troubleshoot-platform/commit/ac29ad70518cae347b3893ebe18f5d82988c4168))
* openclaw Deployment 绕过 Clash fake-ip DNS 劫持 ([2a26e61](https://github.com/tomturing/hci-troubleshoot-platform/commit/2a26e61acc5f7b410b6aa8e307d8eee332458451))
* **openclaw:** /openclaw redirect 带 token，修复 WS 1008 device identity required ([9620363](https://github.com/tomturing/hci-troubleshoot-platform/commit/962036357fc641184d9b562a2fff0be33c9ae0c1))
* **openclaw:** hostPath改为/home/node与容器路径完全一致 ([4e3acac](https://github.com/tomturing/hci-troubleshoot-platform/commit/4e3acac4d4d8d6fd2b7786915616b3714721256a))
* **openclaw:** securityContext runAsUser=1001 匹配宿主机node用户 ([574b0c6](https://github.com/tomturing/hci-troubleshoot-platform/commit/574b0c62a0dbf399dee61aede80afe98aae1e53f))
* pnpm-workspace.yaml 引号规范化（统一使用双引号） ([7ea2c78](https://github.com/tomturing/hci-troubleshoot-platform/commit/7ea2c78ab1e540417df9f1a11b5392eb2ba74dfe))
* **prometheus:** 新增 kube-state-metrics 专用 scrape job 避免 namespace 标签被覆盖 ([#56](https://github.com/tomturing/hci-troubleshoot-platform/issues/56)) ([cf3823e](https://github.com/tomturing/hci-troubleshoot-platform/commit/cf3823e64a59beb5b411840b340599bf56d50db0))
* **rag:** 打通k3s RAG全链路 - 修复向量维度及Token配置 ([5ac7c41](https://github.com/tomturing/hci-troubleshoot-platform/commit/5ac7c4129629afcfcae5956923a88b3844ead96a))
* repair multi-assistant routing and scheduler endpoint flow ([114d069](https://github.com/tomturing/hci-troubleshoot-platform/commit/114d0691e027db60c2efd5e0cd74263eb80d68bb))
* **scheduler, helm:** 修复 ProductionClaw 启动失败问题 ([#36](https://github.com/tomturing/hci-troubleshoot-platform/issues/36)) ([9766a95](https://github.com/tomturing/hci-troubleshoot-platform/commit/9766a95b6068bf3e5c736159254ee50c7f395d47))
* **secret:** rename ZAI_API_KEY -&gt; OPENCLAW_API_KEY to match conversation-service config.py ([#19](https://github.com/tomturing/hci-troubleshoot-platform/issues/19)) ([6a0d235](https://github.com/tomturing/hci-troubleshoot-platform/commit/6a0d23532644f2acd56b541e3a0b8b4e7b608e3a))
* **security:** securityContext加固 + Pod重启告警规则 + LimitRange兜底 ([#7](https://github.com/tomturing/hci-troubleshoot-platform/issues/7)/[#8](https://github.com/tomturing/hci-troubleshoot-platform/issues/8)/[#9](https://github.com/tomturing/hci-troubleshoot-platform/issues/9)) ([89b9c08](https://github.com/tomturing/hci-troubleshoot-platform/commit/89b9c083f06d1fb97d726a00298891f8fb328d26))
* **seeds:** 修复 00_baseline.sql 的验证 SQL — 移除不存在的 ts 列，与 dbmate 原生表结构对齐 ([#84](https://github.com/tomturing/hci-troubleshoot-platform/issues/84)) ([7365c1e](https://github.com/tomturing/hci-troubleshoot-platform/commit/7365c1e79841efa1b44c8ff33be53c6b32200db4))
* **sop:** 修复SOP技能目录挂载及关键字覆盖 ([6fbb4cd](https://github.com/tomturing/hci-troubleshoot-platform/commit/6fbb4cddcfb74302dc5087ff9c57a53463c0c520))
* **store:** 修复流式结束后isStreaming不触发Vue重渲染的根本原因 ([b4e4e10](https://github.com/tomturing/hci-troubleshoot-platform/commit/b4e4e1051b5c499b4be5e9d08998d0ccb5e925b7))
* **store:** 方案A-在流式结束前await nextTick消灭阶段2到3切换竞态 ([6204fb5](https://github.com/tomturing/hci-troubleshoot-platform/commit/6204fb5f14fd4ecc1acdd7ee49a772833802527a))
* **stream/ui:** 修复SSE流截断换行的问题，并在流式期间暂缓渲染交互式命令块 ([dcab8c8](https://github.com/tomturing/hci-troubleshoot-platform/commit/dcab8c8503675715c6a3917221bd3055efaa3d89))
* Task26/27 E2E 验证完成 - KB push 链路修复 + Scheduler RBAC + openclaw 注册 ([9e52efa](https://github.com/tomturing/hci-troubleshoot-platform/commit/9e52efab59a6cc01ed4b2c350369a07c59bfaae3))
* **task30:** 修复 conversation-service 评分再计算的两处缺陷 ([f3d20d6](https://github.com/tomturing/hci-troubleshoot-platform/commit/f3d20d6eb1e2f7afe517e9bb4fa98259052d02ef))
* **task30:** 修复评分链路与重复提问统计关键缺陷 ([d820e89](https://github.com/tomturing/hci-troubleshoot-platform/commit/d820e896abdf81ad8cf3fc277160542304b0feed))
* **terminal-bridge:** rewrite bat in pure ASCII to fix GBK/UTF-8 encoding issue ([9b78f97](https://github.com/tomturing/hci-troubleshoot-platform/commit/9b78f970c4a49a5336adb4412b16ff37757c864b))
* **terminal:** 修复下载按钮无效问题 ([cb03527](https://github.com/tomturing/hci-troubleshoot-platform/commit/cb03527f18da08142a83684759a583202cd0c475))
* **ui:** 修复流式输出期间Markdown代码块无法实时截断解析渲染为CommandBlock的Bug ([0810d4a](https://github.com/tomturing/hci-troubleshoot-platform/commit/0810d4af73e02702d2a36a05f3d6f3ca8c13cd8c))
* **ui:** 修复阶段3升级渲染不生效的根本原因 ([564a8e0](https://github.com/tomturing/hci-troubleshoot-platform/commit/564a8e0eb128e9fc4520ccf74a058c22cfaa13df))
* **ui:** 分离SSH终端与历史工单的抽屉宽度状态，修复拖动相互影响问题 ([4274aa5](https://github.com/tomturing/hci-troubleshoot-platform/commit/4274aa5e1c3cdec882be1f7c12d2e1dd4a157411))
* **ui:** 方案B-统一流式与完成态渲染通道，彻底消灭切换竞态 ([7c032d1](https://github.com/tomturing/hci-troubleshoot-platform/commit/7c032d1cf720dd434890d7ae92ffe0a7f54d756a))
* **ui:** 方案B优化-重构段落拆分逻辑，放弃正则替换为 marked AST 彻底解决 Markdown 解析问题 ([3cddf79](https://github.com/tomturing/hci-troubleshoot-platform/commit/3cddf7966479c2cef2884e345a381c87d5d59448))
* **ui:** 解决el-drawer钉住后点击穿透被阻挡问题并支持边缘拖拽改变宽度 ([e09f1fa](https://github.com/tomturing/hci-troubleshoot-platform/commit/e09f1faf68ceca4f254ad86f60d7311946e357b1))
* VK 固定端口 9527 + 交叉审查规则升级为强制 ([b2d01fc](https://github.com/tomturing/hci-troubleshoot-platform/commit/b2d01fc158ef90839583e7b0a69a2a94daa2a781))
* vk-hooks 使用 status_id + status_map.json 修复 REST API 状态更新 ([2916d2b](https://github.com/tomturing/hci-troubleshoot-platform/commit/2916d2b6d788d6ebfd4b6046c683cf2edfa3af98))
* 修复 categories.set_dependencies 参数签名不匹配 ([#95](https://github.com/tomturing/hci-troubleshoot-platform/issues/95)) ([54484e7](https://github.com/tomturing/hci-troubleshoot-platform/commit/54484e7346ebe13064573985edb4c6194bfe8d4f))
* 修复 DB schema 漂移 — 补齐缺失表列 + 全套事件文档 ([#108](https://github.com/tomturing/hci-troubleshoot-platform/issues/108)) ([80b56fc](https://github.com/tomturing/hci-troubleshoot-platform/commit/80b56fcf4238748671764dc957f7727f8d365990))
* 修复 KbCategory 模型重复定义导致 Table already defined 错误 ([#94](https://github.com/tomturing/hci-troubleshoot-platform/issues/94)) ([3b8d90a](https://github.com/tomturing/hci-troubleshoot-platform/commit/3b8d90a15d1dc4e0e9e528de2f21aa620becfcf3))
* 修复 Prometheus 告警规则 namespace 过滤条件 ([#70](https://github.com/tomturing/hci-troubleshoot-platform/issues/70)) ([beba21a](https://github.com/tomturing/hci-troubleshoot-platform/commit/beba21a29c7afe4118b5b7278ac931268f9f1098))
* 修复 seed_categories.py JSONB 字符串解析问题 ([#93](https://github.com/tomturing/hci-troubleshoot-platform/issues/93)) ([3d373c4](https://github.com/tomturing/hci-troubleshoot-platform/commit/3d373c4272a28c21b5529e96043f50ab773943ac))
* 修复 SQLAlchemy 保留属性 metadata 冲突导致 kb-service 启动失败 ([#92](https://github.com/tomturing/hci-troubleshoot-platform/issues/92)) ([6807c1f](https://github.com/tomturing/hci-troubleshoot-platform/commit/6807c1fb15e6195fee8e32ebe79d19bc90a3693a))
* 修复7项代码缺陷并补全 Helm kb-service 模板 ([90f0c0d](https://github.com/tomturing/hci-troubleshoot-platform/commit/90f0c0d4f9c93dd9b6ce27fa26e0fcd2cb9c0191))
* 修复K3s发布脚本静默退出与sudo交互卡住 ([1baac2b](https://github.com/tomturing/hci-troubleshoot-platform/commit/1baac2b51c46680d33f0adb160906fb41ebe354e))
* 修复全部架构审查问题，Helm lint 通过 ([1121437](https://github.com/tomturing/hci-troubleshoot-platform/commit/1121437f715b9f462bacf5dd6024c7a4aa5a35b0))
* 修复状态机设计问题 ([#102](https://github.com/tomturing/hci-troubleshoot-platform/issues/102)) ([37d44f5](https://github.com/tomturing/hci-troubleshoot-platform/commit/37d44f5384832c9643e7c06a4312f1a5616c0865))
* 修复质量门禁脚本 + ruff 全量格式化 ([bfb6051](https://github.com/tomturing/hci-troubleshoot-platform/commit/bfb6051c0fcb0a1b20ea1ce608c94b2b04b0e700))
* 在 prometheus Service 定义前添加缺失的 YAML 文档分隔符 ([#73](https://github.com/tomturing/hci-troubleshoot-platform/issues/73)) ([445ece1](https://github.com/tomturing/hci-troubleshoot-platform/commit/445ece1f93c1fc9ee21f48c9ce0e6dfb51bcf049))
* 增加 db-password-check Job 超时时间到 180s ([#72](https://github.com/tomturing/hci-troubleshoot-platform/issues/72)) ([a5b08e6](https://github.com/tomturing/hci-troubleshoot-platform/commit/a5b08e6e3768e619d2960f4f45ee501e17316cd6))
* 增加Helm发布锁保护并固定kubeconfig ([330c670](https://github.com/tomturing/hci-troubleshoot-platform/commit/330c67056dcd4a496869d700efde8304fa72025b))
* 恢复 admin-ui/customer-ui nginx emptyDir volumes ([#68](https://github.com/tomturing/hci-troubleshoot-platform/issues/68)) ([528aa21](https://github.com/tomturing/hci-troubleshoot-platform/commit/528aa2156df90daf134a97af5efde6389af6115f))
* 移除 CoreDNS hosts 插件配置，改由 Clash fake-ip-filter 解决 GitHub 解析问题 ([#71](https://github.com/tomturing/hci-troubleshoot-platform/issues/71)) ([097a3a1](https://github.com/tomturing/hci-troubleshoot-platform/commit/097a3a1615d63cfd1890baa732da097fe1a24572))
* 补充 ruff ignore 规则 (B904/UP042/N806/F841/B007) + 修复 conftest.py import 排序 ([de97a41](https://github.com/tomturing/hci-troubleshoot-platform/commit/de97a412efc05cd3c8ce7c1d8a26591bb067760a))
* 质量门禁前端 lint 检查增强 (检测 .pnpm 目录 + lint 脚本存在性) ([5afe463](https://github.com/tomturing/hci-troubleshoot-platform/commit/5afe46337344dc656770b75626949af393645eae))
* 验证期间发现的两项遗漏问题修复 ([7458fd2](https://github.com/tomturing/hci-troubleshoot-platform/commit/7458fd28e25c1d1b87c57b3b780429e405d1adc6))


### ♻️ 代码重构

* **docs:** 重组 solution/events 目录结构 ([#107](https://github.com/tomturing/hci-troubleshoot-platform/issues/107)) ([b694108](https://github.com/tomturing/hci-troubleshoot-platform/commit/b694108cd01eefc819d0c8cb1e1af599e7dd393f))
* **gitops:** 按 ArgoCD 实例重构 argo-apps 目录为 local/ 和 cloud/ ([#25](https://github.com/tomturing/hci-troubleshoot-platform/issues/25)) ([0be0185](https://github.com/tomturing/hci-troubleshoot-platform/commit/0be0185cc9e496717948470ceec88dfcc571bc22))
* **kbd:** 数据管道脚本改造为调用 kb-service API ([#90](https://github.com/tomturing/hci-troubleshoot-platform/issues/90)) ([9cfd107](https://github.com/tomturing/hci-troubleshoot-platform/commit/9cfd1076da01f858fc8568d5ce452b0f07218134))
* **observability:** alertmanager-config Secret 迁入双仓模式（Helm + env repo） ([2ae3442](https://github.com/tomturing/hci-troubleshoot-platform/commit/2ae3442a641a88e6253e8014fe37a2bbffb8c876))
* **terminal-bridge:** 替换为 Go 实现，移除 Python/PyInstaller 方案 ([9224e51](https://github.com/tomturing/hci-troubleshoot-platform/commit/9224e51b061af4f10c70d130180018808a78d627))
* **terminal:** 改为 localhost Bridge 模式，移除服务端 SSH 代理 ([86b3d39](https://github.com/tomturing/hci-troubleshoot-platform/commit/86b3d39894812b67449a036987991e79339b13ab))
* **ui:** 恢复历史工单与SSH终端为抽屉(Drawer)，并且宽度动态适配为两翼 ([08a132f](https://github.com/tomturing/hci-troubleshoot-platform/commit/08a132fb8ca47f8f2c94aa8b1d650dad9d5c47d6))
* 知识库架构重构 —— 删除 data-pipeline、清理 T17 死代码、文档目录重构 ([#100](https://github.com/tomturing/hci-troubleshoot-platform/issues/100)) ([5d807f4](https://github.com/tomturing/hci-troubleshoot-platform/commit/5d807f48c1d33a8783838ef166f74c630ba2be01))


### 📝 文档

* add DUAL-012 entry for pairing required on external browser access ([02bc157](https://github.com/tomturing/hci-troubleshoot-platform/commit/02bc1577e1faae5bdf8f28d2f6145ecf53ae7b46))
* add DUAL-012 entry for pairing required on external browser access ([523b1fe](https://github.com/tomturing/hci-troubleshoot-platform/commit/523b1fe8f818e74dd6dd1d083d39e2b06a20b4ca))
* **AGENTS.md:** 补充 Copilot 提交 PR 的两条强制规则 ([#97](https://github.com/tomturing/hci-troubleshoot-platform/issues/97)) ([0747298](https://github.com/tomturing/hci-troubleshoot-platform/commit/07472981d8e0cceb434df5d0a30b12a80dead02d))
* **copilot-instructions:** 补充 Copilot PR 提交两条强制规则 ([#98](https://github.com/tomturing/hci-troubleshoot-platform/issues/98)) ([c28f86f](https://github.com/tomturing/hci-troubleshoot-platform/commit/c28f86f49c2b5e397f39af4f94a7ac28ca302fee))
* **deploy:** 建立统一配置体系并汇总部署问题 ([1b3a46a](https://github.com/tomturing/hci-troubleshoot-platform/commit/1b3a46a4a8ef2f88c1801af1538431e0be746343))
* **knowledge-base:** 重构知识库设计文档，归档老方案 ([#101](https://github.com/tomturing/hci-troubleshoot-platform/issues/101)) ([59ae7be](https://github.com/tomturing/hci-troubleshoot-platform/commit/59ae7be8c7ba1035b0554aa4094ffa7e3f84205b))
* update README and progress for frontend completion ([76f6143](https://github.com/tomturing/hci-troubleshoot-platform/commit/76f61438515c3e9239246faf3b2f5b9ce6f63576))
* workflow.md 补充 status_map.json 初始化说明 ([bbaeb4d](https://github.com/tomturing/hci-troubleshoot-platform/commit/bbaeb4d19dcb022b8281339b6b822673910a972f))
* 优化 13_RAG设计 流程图和文件树样式 ([6eb03a5](https://github.com/tomturing/hci-troubleshoot-platform/commit/6eb03a5f8a86e51b9ed5024ec449fab595b07acf))
* 修复 README.md 中的 ArgoCD App 路径和描述 ([#41](https://github.com/tomturing/hci-troubleshoot-platform/issues/41))（ubuntu_sz_copilot） ([3a62b30](https://github.com/tomturing/hci-troubleshoot-platform/commit/3a62b30a34ba77fea214e146d6e2f256582e8485))
* 同步 Git 规则到 AGENTS.md 和 copilot-instructions.md ([#82](https://github.com/tomturing/hci-troubleshoot-platform/issues/82)) ([63ef07f](https://github.com/tomturing/hci-troubleshoot-platform/commit/63ef07f3d2ec37b58c29687fd39ff2d70c86d399))
* 同步 Task 30 完成状态到项目进展文档 ([5225849](https://github.com/tomturing/hci-troubleshoot-platform/commit/5225849cd7dd5ecbe69be5a814530658335f8640))
* 序号对齐 — 13_AI→12_AI，14_RAG→13_RAG，更新全库引用 ([3808651](https://github.com/tomturing/hci-troubleshoot-platform/commit/3808651bc214169cb7c18e8d1517820b6fb5c0a7))
* 数据库架构重构 - 基于知识库方案B精简至11张表 ([#86](https://github.com/tomturing/hci-troubleshoot-platform/issues/86)) ([54bf2e6](https://github.com/tomturing/hci-troubleshoot-platform/commit/54bf2e655af718d52313385c02a9f518d7c6b9d7))
* 文档整理合并 v4.0 ([596cb4f](https://github.com/tomturing/hci-troubleshoot-platform/commit/596cb4f2750f30619e61d31cf0f1257fd4a3cc2d))
* 新增 AI层×RAG层对接架构决策文档(doc 15)，更新 01/12/13 交叉引用 ([a5f6919](https://github.com/tomturing/hci-troubleshoot-platform/commit/a5f6919bb36560c99f5aa476d2b1b3f5e40b9a6d))
* 新增 Task 28/31 Agent 任务编排文档（19_任务编排.md） ([4ef143a](https://github.com/tomturing/hci-troubleshoot-platform/commit/4ef143a1c46c1d1939268b0956261a86c510f6fb))
* 新增§8迭代记录（Task25 ETL + Task28 Prometheus） ([215cf28](https://github.com/tomturing/hci-troubleshoot-platform/commit/215cf28580566d4124270c2d88b2cf8891cc9a8d))
* 新增20_任务编排补齐prompt_audit实现缺口 ([02a2194](https://github.com/tomturing/hci-troubleshoot-platform/commit/02a219441d507decea3030184262ebfe1f35415a))
* 新增任务编排设计文档(18_任务编排.md) ([7624b3e](https://github.com/tomturing/hci-troubleshoot-platform/commit/7624b3e40b127a0c65d83bf354dc406406550196))
* 新增评分评价体系与客户端设计文档，完善任务计划与验收标准 ([0790a5c](https://github.com/tomturing/hci-troubleshoot-platform/commit/0790a5c0e58436d0c83192b73208c958a13180c6))
* 更新 09_项目进展.md Task 26/27 状态为已完成，新增 §2.18 验证记录 ([9e52efa](https://github.com/tomturing/hci-troubleshoot-platform/commit/9e52efab59a6cc01ed4b2c350369a07c59bfaae3))
* 更新交付标准化看板，补充 GAP-06/ADR-005 完成状态 ([dd1c1c1](https://github.com/tomturing/hci-troubleshoot-platform/commit/dd1c1c13266f2866b17d868a6d443058610b26e6))
* 更新详细执行计划（P0-P3，Task25-29）- 2026-03-10 ([67ca425](https://github.com/tomturing/hci-troubleshoot-platform/commit/67ca4258df29260b9cff01e372ffbd2224d6aa9e))
* 更新项目进展 - Task 29 完成记录（§8.4 新增） ([0aa3e75](https://github.com/tomturing/hci-troubleshoot-platform/commit/0aa3e7593569d59208011e55a97e53f9876db364))
* 更新项目进展文档（2026-02-27） ([af51bff](https://github.com/tomturing/hci-troubleshoot-platform/commit/af51bff3b426e76691c83756a22dcdf9dfcfb796))
* 更新项目进展文档至 2026-03-10 ([bfbb6ad](https://github.com/tomturing/hci-troubleshoot-platform/commit/bfbb6ad57766304aa58be2ce5a72caa5031df5d1))
* 添加团队避坑指南 skill ([#35](https://github.com/tomturing/hci-troubleshoot-platform/issues/35)) ([d142030](https://github.com/tomturing/hci-troubleshoot-platform/commit/d1420308dbcc097cffc91cf24ac2af31fabadbdb))
* 生产部署问题全景复盘 + nginx HTML no-cache 修复 ([bd5f55d](https://github.com/tomturing/hci-troubleshoot-platform/commit/bd5f55dd5e252e6675563e897178f5f3c707d417))
* 统一 ArgoCD NodePort 端口为 30808（本地+云端） ([#74](https://github.com/tomturing/hci-troubleshoot-platform/issues/74)) ([8d9f43a](https://github.com/tomturing/hci-troubleshoot-platform/commit/8d9f43ad7b04504920082b0e0d4a9c3b19400755))
* 补充 REVISION 13 修复记录（nginx no-cache 固化、OpenClaw 设备身份/LLM 超时、Docker build Clash 劫持） ([6252b3c](https://github.com/tomturing/hci-troubleshoot-platform/commit/6252b3c5ccfec1f3104d02b3398e74b754fb04e4))
* 补充三阶段横向对比矩阵及阶段三详细评估到 doc 15 ([4972fba](https://github.com/tomturing/hci-troubleshoot-platform/commit/4972fba8cdb6abc55c330768e98a8023dfe78a6b))
* 补充任务编排文档与模板 ([b1806ee](https://github.com/tomturing/hci-troubleshoot-platform/commit/b1806eea54b71b2d74c4eb597048ff42b025dffa))
* 阶段一外挂RAG验收完成（2026-03-10）- 4-Tier Prompt+SOP命中+Loki日志全部通过 ([38e8381](https://github.com/tomturing/hci-troubleshoot-platform/commit/38e838182be8404349b681a1efd275aec01de297))
