# 第三方组件与测试样本来源

## 运行时依赖

| 组件 | 版本 | 许可 | 来源 | 仓库内制品 |
|---|---|---|---|---|
| python-evtx | 0.8.0 | Apache-2.0 | [williballenthin/python-evtx](https://github.com/williballenthin/python-evtx) | `vendor/python_evtx-0.8.0-py3-none-any.whl` |
| hexdump | 3.3 | Public Domain | [PyPI hexdump 3.3](https://pypi.org/project/hexdump/3.3/) | 由锁定 sdist 构建的 `vendor/hexdump-3.3-py3-none-any.whl` |
| etl-parser | 1.0.1 | Apache-2.0 | [airbus-cert/etl-parser](https://github.com/airbus-cert/etl-parser) | 由锁定 sdist 构建的 `vendor/etl_parser-1.0.1-py3-none-any.whl` |
| construct | 2.10.70 | MIT | [construct/construct](https://github.com/construct/construct) | `vendor/construct-2.10.70-py3-none-any.whl` |

精确下载地址、上游源码包头 SHA256 与最终 wheel SHA256 记录在 `tools.lock.json`。`hexdump` 与 `etl-parser` 上游只有 sdist，仓库内 wheel 是从对应锁定的原始 sdist 用 setuptools/wheel 构建的纯 Python wheel；构建期只校验和安装仓库内 wheel，不联网。`docs/licenses/` 保存可随发行物分发的上游许可文本。

说明：`etl-parser 1.0.1` 的发布元数据声明 Apache Software License，但该上游 sdist 未随包附带单独 LICENSE 文件；发布评审时保留此事实并按同一 Apache-2.0 标准文本核对。`hexdump 3.3` 的 setup 元数据声明 Public Domain。

## 测试样本

| 文件 | 用途 | 来源 | SHA256 |
|---|---|---|---|
| `tests/fixtures/issue_38.evtx` | 真实 EVTX 头、chunk 与单条事件解析验证 | [python-evtx tests/data/issue_38.evtx](https://github.com/williballenthin/python-evtx/blob/master/tests/data/issue_38.evtx) | `becab64455866f8fae5583fbaa5dab901115e4397ea7abe14f37ad732d5d7eb9` |
| `tests/fixtures/lxcore_kernel.etl` | 真实 ETL 头、ETW 事件与时间戳换算验证 | [etl-parser tests/example/lxcore_kernel.etl](https://github.com/airbus-cert/etl-parser/blob/main/tests/example/lxcore_kernel.etl) | `2ad61c29e8e22451a5861e940644f3b9931c7af758f11891cea06eefd8aa99ac` |

两套上游仓库均以 Apache-2.0 许可发布，样本仅用于自动化格式回归，不包含客户现场数据。测试中的 ProcMon XML 与追加的 Disk I/O ETL chunk 为代码内合成数据。
