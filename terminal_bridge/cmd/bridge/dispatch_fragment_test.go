package main

import (
	"bufio"
	"encoding/base64"
	"encoding/binary"
	"encoding/json"
	"fmt"
	"io"
	"net"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"terminal_bridge/internal/app"
	"terminal_bridge/internal/shared/models"
	bruntime "terminal_bridge/internal/shared/runtime"
	"terminal_bridge/internal/terminal"
)

// writeClientFrame 以真实浏览器的方式发送一帧：客户端帧必须掩码。
// fin=false 表示还有续帧，opcode=0 表示续帧（ContinuationFrame）。
func writeClientFrame(w io.Writer, fin bool, opcode byte, payload []byte) error {
	header := make([]byte, 0, 14)
	first := opcode & 0x0f
	if fin {
		first |= 0x80
	}
	header = append(header, first)
	length := len(payload)
	switch {
	case length <= 125:
		header = append(header, 0x80|byte(length))
	case length <= 0xffff:
		header = append(header, 0x80|126, byte(length>>8), byte(length))
	default:
		header = append(header, 0x80|127)
		var buf [8]byte
		binary.BigEndian.PutUint64(buf[:], uint64(length))
		header = append(header, buf[:]...)
	}
	mask := [4]byte{0x12, 0x34, 0x56, 0x78}
	header = append(header, mask[:]...)
	masked := make([]byte, length)
	for i := range payload {
		masked[i] = payload[i] ^ mask[i%4]
	}
	_, err := w.Write(append(header, masked...))
	return err
}

// readServerFrame 读取服务端发来的一帧（服务端帧不掩码）。
func readServerFrame(r *bufio.Reader) (byte, []byte, error) {
	head := make([]byte, 2)
	if _, err := io.ReadFull(r, head); err != nil {
		return 0, nil, err
	}
	fin := head[0]&0x80 != 0
	opcode := head[0] & 0x0f
	if !fin {
		return 0, nil, fmt.Errorf("服务端返回了未完结分片帧")
	}
	length := int(head[1] & 0x7f)
	switch length {
	case 126:
		var ext [2]byte
		if _, err := io.ReadFull(r, ext[:]); err != nil {
			return 0, nil, err
		}
		length = int(binary.BigEndian.Uint16(ext[:]))
	case 127:
		var ext [8]byte
		if _, err := io.ReadFull(r, ext[:]); err != nil {
			return 0, nil, err
		}
		length = int(binary.BigEndian.Uint64(ext[:]))
	}
	payload := make([]byte, length)
	if _, err := io.ReadFull(r, payload); err != nil {
		return 0, nil, err
	}
	return opcode, payload, nil
}

// 平台下发的二进制脚本经 base64 后会形成十几 MB 的 create 消息，浏览器会把
// 单条消息拆成多个 RFC 6455 续帧。x/net/websocket 的 Message.Receive 按帧返回，
// 不合并续帧，导致整条消息被拆成上百段逐段 JSON 解析失败、create 永远到不了桥。
// 这里按 Chrome 的分片方式发送一条大于单帧的消息，验证派发入口能重组并处理。
func TestDispatchReassemblesFragmentedWebSocketMessage(t *testing.T) {
	const token = "test-pairing-token-fragmented"
	t.Setenv("HCI_BRIDGE_WS_TOKEN", token)
	config, err := app.NormalizeRuntimeConfig(bruntime.DesktopMode, "", app.DefaultWSPort, "")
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
	config.AllowedOrigins = append(config.AllowedOrigins, "http://"+serverHost)

	previous := app.WSHandlerFunc
	defer func() { app.WSHandlerFunc = previous }()
	app.WSHandlerFunc = handle
	server := httptest.NewUnstartedServer(app.NewHTTPHandler(app.NewBridge(), config))
	server.Listener.Close()
	server.Listener = listener
	server.Start()
	defer server.Close()

	conn, err := net.DialTimeout("tcp", serverHost, 3*time.Second)
	if err != nil {
		t.Fatalf("连接失败: %v", err)
	}
	defer conn.Close()

	key := base64.StdEncoding.EncodeToString([]byte("0123456789abcdef"))
	request := fmt.Sprintf(
		"GET /?token=%s HTTP/1.1\r\nHost: %s\r\nOrigin: http://%s\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: %s\r\nSec-WebSocket-Version: 13\r\n\r\n",
		token, serverHost, serverHost, key,
	)
	if _, err := conn.Write([]byte(request)); err != nil {
		t.Fatalf("发送握手失败: %v", err)
	}
	reader := bufio.NewReader(conn)
	statusLine, err := reader.ReadString('\n')
	if err != nil || !strings.Contains(statusLine, "101") {
		t.Fatalf("握手未成功: status=%q err=%v", statusLine, err)
	}
	for {
		line, err := reader.ReadString('\n')
		if err != nil {
			t.Fatalf("读取握手响应头失败: %v", err)
		}
		if line == "\r\n" {
			break
		}
	}

	msg := models.InMessage{
		Type: "vm_console_op", CaseID: "Q2026081900001", NodeIP: "10.0.0.1", ExecID: "exec-1",
		CaptureID: testVMConsoleCaptureID, Operation: "arbitrary_command",
		HostNodeID: "SIM-HCI-NODE-01", VMID: "271230001", Timeout: 20,
		// 撑大到超过 128KB，确保与现场一样跨多个分片帧。
		Data: strings.Repeat("a", 256*1024),
	}
	payload, err := json.Marshal(msg)
	if err != nil {
		t.Fatal(err)
	}
	if len(payload) <= 128*1024 {
		t.Fatalf("测试消息不够大: %d", len(payload))
	}
	// 第一片故意小一点，后续每片 131000 字节，模拟浏览器的大消息分片方式。
	chunks := [][]byte{payload[:1000]}
	rest := payload[1000:]
	for len(rest) > 131000 {
		chunks = append(chunks, rest[:131000])
		rest = rest[131000:]
	}
	chunks = append(chunks, rest)
	for i, chunk := range chunks {
		fin := i == len(chunks)-1
		opcode := byte(0) // 续帧
		if i == 0 {
			opcode = 1 // 文本帧
		}
		if err := writeClientFrame(conn, fin, opcode, chunk); err != nil {
			t.Fatalf("发送第 %d 个分片失败: %v", i, err)
		}
	}

	_ = conn.SetReadDeadline(time.Now().Add(5 * time.Second))
	for {
		opcode, data, err := readServerFrame(reader)
		if err != nil {
			t.Fatalf("读取服务端响应失败: %v", err)
		}
		if opcode != 1 {
			continue
		}
		var response models.OutMessage
		if err := json.Unmarshal(data, &response); err != nil {
			continue
		}
		if response.Type != "vm_console_result" {
			continue
		}
		if response.ErrorType != terminal.VmConsoleErrOperationInvalid {
			t.Fatalf("非法 operation 应被入口拒绝: %#v", response)
		}
		return
	}
}
