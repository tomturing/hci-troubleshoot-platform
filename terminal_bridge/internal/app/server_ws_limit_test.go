package app

import (
	"encoding/json"
	"net"
	"net/http/httptest"
	"strings"
	"testing"

	"golang.org/x/net/websocket"
	bruntime "terminal_bridge/internal/shared/runtime"
)

// 8MiB 双架构二进制经 base64 + JSON 约 21.4MiB；默认 32MiB 帧上限在叠加字段后
// 会触发 ErrFrameTooLarge 并断连，因此桥必须显式提高帧上限并能收到大于 32MiB 的帧。
func TestWebSocketMaxPayloadBytesAllowsLargeScriptFrame(t *testing.T) {
	config, err := NormalizeRuntimeConfig(bruntime.ClusterMode, "", DefaultWSPort, "")
	if err != nil {
		t.Fatal(err)
	}
	listener, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	defer listener.Close()
	serverHost := listener.Addr().String()
	config.AllowedHosts = []string{serverHost}
	config.AllowedOrigins = []string{"http://" + serverHost}

	previous := WSHandlerFunc
	defer func() { WSHandlerFunc = previous }()
	received := make(chan int, 1)
	WSHandlerFunc = func(b *Bridge, ws *websocket.Conn, cui string, auth WSAuthInfo) {
		if ws.MaxPayloadBytes != wsMaxPayloadBytes {
			return
		}
		var raw string
		if err := websocket.Message.Receive(ws, &raw); err != nil {
			received <- -1
			return
		}
		received <- len(raw)
	}

	server := httptest.NewUnstartedServer(NewHTTPHandler(NewBridge(), config))
	server.Listener.Close()
	server.Listener = listener
	server.Start()
	defer server.Close()

	conn, err := websocket.Dial("ws://"+serverHost+"/", "", "http://"+serverHost)
	if err != nil {
		t.Fatalf("WebSocket 连接失败: %v", err)
	}
	defer conn.Close()

	// 略大于 x/net 默认 32MiB 帧上限，证明提升生效。
	payload := strings.Repeat("a", (32<<20)+1024)
	encoded, _ := json.Marshal(payload)
	if err := websocket.Message.Send(conn, string(encoded)); err != nil {
		t.Fatalf("发送大帧失败: %v", err)
	}
	if got := <-received; got != len(encoded) {
		t.Fatalf("大帧未被完整接收：got=%d want=%d", got, len(encoded))
	}
}
