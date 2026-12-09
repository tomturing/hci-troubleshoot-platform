// seams.go R0 结构性装配缝：由 main 注入，避免 app 反向依赖装配层。
package app

import "golang.org/x/net/websocket"

// WSAuthInfo 是握手阶段已经证实的事实，派发层据此收口敏感消息。
//
// 不在域 handler 里重复鉴权：唯一入口只有握手，重复判定必然产生口径漂移。
type WSAuthInfo struct {
	// PairingVerified 表示本机 WebSocket 配对令牌已通过常量时间比较。
	PairingVerified bool
	// SensitiveRestricted 表示桌面直连环境：任意本地网页曾是威胁模型的一部分，
	// 因此会话枚举、任意命令注入、跨工单 resume 必须在派发层直接拒绝。
	SensitiveRestricted bool
}

// WSHandlerFunc WS 消息分发入口（dispatch 暂留装配层，R0c 注册式路由后收编）。
var WSHandlerFunc func(b *Bridge, ws *websocket.Conn, customUI string, auth WSAuthInfo)

// VersionFunc 返回注入的版本串（ldflags -X main.Version 要求版本变量留 package main）。
var VersionFunc = func() string { return "dev" }

// CommitIDFunc 返回注入的 git commit（ldflags -X main.CommitID）。
var CommitIDFunc = func() string { return "unknown" }

// BuildTimeFunc 返回注入的构建时间（ldflags -X main.BuildTime）。
var BuildTimeFunc = func() string { return "unknown" }
