# Windows10远程应用 知识库

WIndows 10远程应用是基于windows 10虚拟机扩展的一种资源，其相对于windows虚拟机差别是：仅显示需要打开的应用窗口，不显示系统界面。默认不启动explorer窗口管理器。通过VDWinTrack跟踪窗口的大小、位置等信息，并把应用窗口信息发送给客户端进行裁剪。当前仅linux客户端支持该资源

## 环境信息

- 资源类型：Windows10远程应用
- platform_key：`agent-windows10-sbc`
- 仓库路径：TODO
- 相对目录：`./`
- 知识库路径：kb/vdi-kb/Agents/Win10SbcAgent
- 架构文件：agent-platform-windows10-sbc.md
- 最低支持版本：VDI5.5.3

## 模块列表

其大部分模块跟windows虚拟机一致，需要加载vdi/KB/product/agent-platform-windows.md文档中的模块列表和功能类别。

它比windows客户端多了这些模块：

| 模块名称 | 输出文件 | 模块描述 | 源码路径 | 日志文件 |
|--------|----------|----------|--------|--------|
| VDWinTrack | VDWinTrack.exe | windows10 sbc资源模块，窗口跟踪模块，负责管理和监控远程环境中的窗口活动。该模块通过窗口跟踪、窗口事件处理、窗口状态管理、窗口代理通信和远程代理消息处理等多种组件，提供全面的窗口跟踪和监控功能，确保系统管理员能够有效监控和管理远程环境中的窗口活动 | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/VDWinTrack` | - |

## 日志路径

- 从agent-platform-windows.md文档读取日志结构

## 最低版本

VDI5.5.3

## 备注

本文件为占位骨架，待用户提供 Windows10远程应用 的仓库路径、模块列表、日志路径等详情后补全。