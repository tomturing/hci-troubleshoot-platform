#!/usr/bin/env bash
# 以当前登录用户安装 HCI 工单日志同步服务（不需要 root）。
#
# 产物：
#   ~/.local/share/hci-ticket-sync/        代码与 .venv
#   ~/.config/hci-ticket-sync/ticket-sync.env   配置（600，缺失时从模板生成并停止安装）
#   ~/.config/systemd/user/hci-ticket-sync.service
#
# 幂等：可反复执行；只覆盖代码与 unit，不碰已有的 env 文件与 .venv 里的包缓存。
#
# 升级保护：进程内任务无法无损迁移到新进程。重跑本脚本时先关入队闸门、等正在跑
# 的任务自然结束，再停服换代码；超时则原样退出，绝不杀掉在跑任务。
# 可用 TICKET_SYNC_UPGRADE_WAIT_SECONDS 调整等待上限（默认 1800 秒）。
#
# 前置：/sf/tickets 已由 node 创建；`uv` 可用；`loginctl enable-linger $USER` 成功
#       （否则重启后用户单元不会自启，脚本会在末尾给出告警）。
set -euo pipefail

src=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
data_dir="${XDG_DATA_HOME:-$HOME/.local/share}/hci-ticket-sync"
conf_dir="${XDG_CONFIG_HOME:-$HOME/.config}/hci-ticket-sync"
unit_dir="${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user"
env_file="$conf_dir/ticket-sync.env"

install -d -m 755 "$data_dir" "$unit_dir"
install -d -m 700 "$conf_dir"

if [[ ! -f "$env_file" ]]; then
  install -m 600 "$src/deploy/ticket-sync.env.example" "$env_file"
  echo "首次安装：已生成 $env_file，请填入 TICKET_ARCHIVE_PASSWORD 等值后重新运行本脚本" >&2
  exit 1
fi

# 归档密码允许为空（dry-run 不需要），但真正解压会失败，这里提前拦一道。
if ! grep -q '^TICKET_ARCHIVE_PASSWORD=.\+' "$env_file"; then
  echo "配置缺少 TICKET_ARCHIVE_PASSWORD：$env_file" >&2
  exit 1
fi

# ---- 升级保护：等正在跑的任务结束，再停服换代码 ----
listen_host=$(sed -n 's/^TICKET_LISTEN_HOST=//p' "$env_file" | tail -n 1 | tr -d '"')
listen_port=$(sed -n 's/^TICKET_LISTEN_PORT=//p' "$env_file" | tail -n 1 | tr -d '"')
# 与 service unit / Config.from_env 的默认值一致，不能默认成本机回环而漏检任务。
listen_host=${listen_host:-192.168.0.4}
listen_port=${listen_port:-18080}
base_url="http://${listen_host}:${listen_port}"
wait_seconds="${TICKET_SYNC_UPGRADE_WAIT_SECONDS:-1800}"

active_jobs() {
  curl -fsS --max-time 5 "$base_url/health" 2>/dev/null \
    | python3 -c 'import json,sys; print(json.load(sys.stdin).get("activeJobs", -1))' 2>/dev/null \
    || printf '%s' -1
}

service_running=false
if systemctl --user is-active --quiet hci-ticket-sync.service; then
  service_running=true
fi

cleanup() {
  # 闸门是内存态，重启后本来就是开的；这里主要兜住"超时/失败但服务没重启"的路径。
  curl -fsS -X POST --max-time 5 "$base_url/maintenance/resume" >/dev/null 2>&1 || true
  # 换代码阶段失败时不能把服务丢在停止状态。
  if [[ "$service_running" == true ]] && ! systemctl --user is-active --quiet hci-ticket-sync.service; then
    echo "升级未完成，正在恢复已停止的服务..." >&2
    systemctl --user start hci-ticket-sync.service >/dev/null 2>&1 || true
  fi
}

if [[ "$service_running" == true ]]; then
  trap cleanup EXIT
  # 先关入队闸门，避免等待期间自动巡检又拉起新任务。
  # 旧版本没有这个端点（404）时退化为"仅等空闲"：本次升级仍受空闲等待保护，
  # 换上新代码后后续升级才有零竞态的闸门。
  curl -fsS -X POST --max-time 5 "$base_url/maintenance/pause" >/dev/null 2>&1 \
    || echo "提示：当前服务版本不支持入队闸门，使用空闲等待兜底" >&2

  deadline=$((SECONDS + wait_seconds))
  while :; do
    active=$(active_jobs)
    if [[ "$active" == "0" ]]; then
      break
    fi
    if [[ "$active" == "-1" ]]; then
      echo "错误：无法读取 $base_url/health，拒绝在状态未知时升级" >&2
      exit 1
    fi
    if (( SECONDS >= deadline )); then
      echo "错误：等待 ${wait_seconds}s 后仍有 $active 个同步任务；升级已中止，未改动任何代码" >&2
      exit 1
    fi
    echo "等待 $active 个同步任务结束后再升级（剩余约 $((deadline - SECONDS))s）..."
    sleep 10
  done

  # 停服后才换代码：进程已退出，不可能再有任务从旧代码里跑起来。
  systemctl --user stop hci-ticket-sync.service
fi

# 代码只同步 app 包与依赖声明；.venv 由 uv 自己维护，删掉重装代价太大。
# 先确认变量非空再 rm -rf：这里拼的是 $HOME，写错一个字符就是灾难。
[[ -n "$data_dir" && "$data_dir" == */hci-ticket-sync ]] || { echo "数据目录异常：$data_dir" >&2; exit 1; }
rm -rf "$data_dir/app"
cp -a "$src/app" "$data_dir/app"
install -m 644 "$src/pyproject.toml" "$src/uv.lock" "$data_dir/"

# --frozen 严格按 uv.lock 装，--no-dev 不带测试依赖，避免把 pytest 装进生产环境。
(cd "$data_dir" && uv sync --frozen --no-dev --quiet)

install -m 644 "$src/deploy/hci-ticket-sync.user.service" "$unit_dir/hci-ticket-sync.service"

# RAR5 解码器：宿主机没有 root，装不了发行版包，改用 rarlab 的静态二进制。
# 实测 p7zip 23.01 对 RAR5（v50 -m3）报 Unsupported Method，unrar 7.x 能正常解；
# 没有它，客户自打的 .rar 只能"保留原件"。幂等：已就绪直接跳过。
# 下载失败只告警不中断安装——rar 只是少数工单里的附件，不该拖垮整个部署。
install_unrar() {
  local bin_dir="${XDG_BIN_HOME:-$HOME/.local/bin}"
  local target="$bin_dir/unrar"
  # unrar 无参数时会打印横幅但退出码非 0，在 set -o pipefail 下直接接管道
  # 会被判成失败、每次都重装，所以先捕获输出再比对。
  if [[ -x "$target" ]]; then
    local banner
    banner=$("$target" 2>&1 || true)
    if [[ "$banner" == *UNRAR* ]]; then
      echo "unrar 已就绪：$target"
      return 0
    fi
  fi
  install -d -m 755 "$bin_dir"
  local tmp pkg
  tmp=$(mktemp -d)
  # 优先取官网当前包名，取不到时回退到已验证版本，避免网页改版让安装断掉。
  pkg=$(curl -fsSL --max-time 15 https://www.rarlab.com/download.htm 2>/dev/null \
        | grep -oE 'rarlinux-x64-[0-9]+\.tar\.gz' | head -n 1) || true
  pkg=${pkg:-rarlinux-x64-723.tar.gz}
  if ! curl -fsSL --max-time 120 -o "$tmp/rar.tgz" "https://www.rarlab.com/rar/$pkg"; then
    rm -rf "$tmp"
    echo "警告：下载 unrar 失败，RAR5 归档将只能保留原件（$pkg）" >&2
    return 0
  fi
  tar xzf "$tmp/rar.tgz" -C "$tmp"
  install -m 755 "$tmp/rar/unrar" "$target"
  rm -rf "$tmp"
  echo "已安装 unrar：$target"
}

install_unrar

# zstd 是系统包，用户级部署没有 root 装不了。宿主机当前已有 /usr/bin/zstd；
# 缺失时只告警不中断——运行时会把 tar.zst 保留原件并计入"无法解压"，
# 不会让整单失败，但必须让部署者知道日志没被完整展开。
if ! command -v zstd >/dev/null 2>&1; then
  echo "警告：未找到 zstd，tar.zst 归档将保留原件（需系统包 zstd）" >&2
else
  echo "zstd 已就绪：$(command -v zstd)"
fi

systemctl --user daemon-reload
# enable 只建开机链接。此处必须 start 而不是 restart：服务已在上面确认空闲后停掉，
# 无条件 restart 会把刚好在换代码期间入队的任务杀掉。
systemctl --user enable hci-ticket-sync.service
systemctl --user start hci-ticket-sync.service

# 关键前提：没有 linger，用户管理器只在登录后存在，重启后服务不会自启。
if ! loginctl enable-linger "$USER" 2>/dev/null; then
  echo "警告：无法开启 linger，重启后服务不会自启；请让有 root 的同事执行：" >&2
  echo "  loginctl enable-linger $USER" >&2
elif [[ "$(loginctl show-user "$USER" -p Linger --value 2>/dev/null)" != "yes" ]]; then
  echo "警告：linger 未生效，重启后服务不会自启" >&2
fi

echo "已安装。查看状态：systemctl --user status hci-ticket-sync"
echo "查看日志：journalctl --user -u hci-ticket-sync -f"
