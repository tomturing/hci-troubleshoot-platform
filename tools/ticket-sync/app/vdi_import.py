"""Map a component's existing collection archive into the published VDI layout."""

from __future__ import annotations

import ipaddress
import re
import tarfile
from pathlib import Path, PurePosixPath
from zipfile import ZipFile, is_zipfile

CLIENT_TYPES = (
    "windows",
    "linux",
    "mac",
    "debian-client",
    "android-client",
    "tci-client",
    "iphone",
    "aphone",
)
GUEST_TYPES = ("windows", "linux")
FILENAME_IP_CLIENT_TYPES = frozenset({"debian-client", "android-client", "tci-client"})
TYPE_LABELS = {
    "windows": "Windows",
    "linux": "Linux",
    "mac": "macOS",
    "debian-client": "Debian 瘦终端",
    "android-client": "Android 瘦终端",
    "tci-client": "TCI 胖终端",
    "iphone": "iPhone 客户端",
    "aphone": "安卓手机客户端",
}
IPV4_PATTERN = re.compile(
    r"(?<![\d.])(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)"
    r"(?:\.(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}(?![\d.])"
)
COMPONENTS = {
    "client": "客户端日志",
    "guest": "虚拟机OS日志",
    "vdc": "VDC日志",
    "sbc": "SBC服务器日志",
    "pc": "PC纳管服务器日志",
    "iom": "IOM日志",
    "aspace": "aspace日志",
    "other": "Other日志",
}
COMPONENT_LABELS = frozenset(COMPONENTS.values())
ANCHORS = {
    "client": {
        "windows": ("vdi-Logs", "Windows-Logs", "clientbefore556", "Windows-gp"),
        "linux": ("client_log", "agent_log", "bugreport", "NetStatus"),
        "mac": ("CSAgent.log", "crash", "NetStatus"),
        "debian-client": ("var/log",),
        "android-client": ("logcat.txt", "dumpsys", "prop.txt"),
        "tci-client": ("log/tci.log",),
        "iphone": ("Documents/EasyConn.log", "Documents/Crash.log"),
        "aphone": ("sdcard/sangfor/AndroidClient.log",),
    },
    "guest": {
        "windows": ("vmtools", "vdi-Logs", "Windows-Logs", "Windows-dump"),
        "linux": ("usr/local/sangfor/vdi/log", "agent_log", "client_log"),
    },
    "vdc": ("sf/log", "app/appversion", "etc/runtime", "var/log"),
    "sbc": ("sflogs/rapp", "sflogs/xdesk", "sbcv1before556", "xdesk"),
    "pc": ("sflogs/xdesk", "devicelog", "xdesk"),
    "iom": ("home/iomlog", "iomlog", "boot.log"),
    "aspace": ("sf/log", "sf/cache", "var/log"),
}

# 共享路径锚点只能提供候选，以下内容证据用于消除 Linux/macOS 等端类型歧义。
CONTENT_EVIDENCE = {
    ("client", "linux"): (
        (re.compile(r"system\s+type\s*:\s*(?:ubuntu|debian|linux)", re.I), 6, "Linux 系统类型"),
        (re.compile(r"vdi-linux-client[^\s]*", re.I), 6, "Linux 客户端安装包"),
        (re.compile(r"os\s*type\s*:\s*(?:ubuntu|debian|linux)", re.I), 6, "Linux 客户端 OS 类型"),
        (re.compile(r"/usr/local/sangfor/", re.I), 3, "Linux 安装路径"),
    ),
    ("client", "mac"): (
        (re.compile(r"\b(?:macos|mac\s+os|darwin)\b", re.I), 6, "macOS 系统标识"),
        (re.compile(r"/applications/|\.app(?:/|\\)", re.I), 4, "macOS 应用路径"),
    ),
    ("guest", "linux"): (
        (re.compile(r"\b(?:ubuntu|debian|linux)\b", re.I), 4, "Linux 系统标识"),
        (re.compile(r"/etc/|/var/log/|/usr/local/", re.I), 2, "Linux 系统路径"),
    ),
    ("guest", "windows"): (
        (re.compile(r"\b(?:windows|win32|win64)\b", re.I), 4, "Windows 系统标识"),
        (re.compile(r"[a-z]:\\\\|\\\\windows\\\\", re.I), 3, "Windows 路径"),
    ),
}
CONTENT_FILE_NAMES = frozenset(
    {
        "vdi_install.log",
        "sdxc_client.log",
        "sdxc_agent.log",
        "csagent.log",
        "environment/ipconfig.txt",
        "environment/set.txt",
        "host/network/ip_addr.txt",
        "host/network/ifconfig.txt",
    }
)
MAX_CONTENT_EVIDENCE_BYTES = 512 * 1024


def _safe_field(value: object, label: str) -> str:
    text = str(value or "").strip()
    if not text or text in {".", ".."} or len(text) > 128 or any(c in text for c in "/\\\x00\r\n"):
        raise ValueError(f"请填写有效的{label}")
    return text


def _instance(spec: dict) -> str:
    component = spec.get("component")
    if not isinstance(component, str) or component not in COMPONENTS:
        raise ValueError("请选择有效的 VDI 组件")
    if component == "other":
        return ""
    ip = _safe_field(spec.get("ip"), "IP")
    try:
        ipaddress.ip_address(ip)
    except ValueError as exc:
        raise ValueError("请填写有效的 IP") from exc
    if component in {"client", "guest"}:
        os_type = spec.get("os")
        if os_type not in (GUEST_TYPES if component == "guest" else CLIENT_TYPES):
            raise ValueError("请选择有效的端类型")
        prefix = os_type
    else:
        prefix = component
    if component in {"client", "guest"}:
        return f"{prefix}_{ip}"
    return f"{prefix}_{ip}"


def _expected_paths(component: str, os_type: str | None, anchors: object) -> str:
    values = anchors[os_type] if component in {"client", "guest"} else anchors
    return "、".join(f"{value}/" if "." not in value.rsplit("/", 1)[-1] else value for value in values)


def detect_ip_candidates(archive, entries: list[tuple[str, object]]) -> dict[str, object]:
    """读取 Windows 收集工具生成的 Environment 文件并提取 IPv4。"""
    candidates: list[tuple[int, str, str]] = []
    for name, member in entries:
        normalized = name.replace("\\", "/").lower()
        if not normalized.endswith(
            (
                "environment/ipconfig.txt",
                "environment/set.txt",
                "environment/route.txt",
                "host/network/ip_addr.txt",
                "host/network/ifconfig.txt",
                "host/network/ip_route.txt",
            )
        ):
            continue
        priority = (
            0
            if normalized.endswith(
                ("environment/ipconfig.txt", "host/network/ip_addr.txt", "host/network/ifconfig.txt")
            )
            else 1
        )
        reader = archive.open(member) if isinstance(archive, ZipFile) else archive.extractfile(member)
        if reader is None:
            continue
        try:
            raw = reader.read(512 * 1024)
        finally:
            reader.close()
        text = raw.decode("utf-8", errors="ignore")
        if not text:
            text = raw.decode("utf-16", errors="ignore")
        for ip in IPV4_PATTERN.findall(text):
            try:
                parsed = ipaddress.ip_address(ip)
            except ValueError:
                continue
            if parsed.is_loopback or parsed.is_unspecified or parsed.is_multicast or parsed.is_link_local:
                continue
            candidates.append((priority, ip, name))
    unique: list[dict[str, str]] = []
    seen: set[str] = set()
    for _, ip, source in candidates:
        if ip in seen:
            continue
        seen.add(ip)
        unique.append({"ip": ip, "source": source})
    return {
        "ipCandidates": [item["ip"] for item in unique],
        "suggestedIp": unique[0]["ip"] if unique else None,
        "ipSources": unique,
    }


def detect_ip_candidates_from_path(archive_path, entries: list[tuple[str, object]]) -> dict[str, object]:
    readable = ZipFile(archive_path) if is_zipfile(archive_path) else tarfile.open(archive_path, mode="r:*")
    with readable as archive:
        return detect_ip_candidates(archive, entries)


def detect_ip_from_filename(filename: str, spec: dict) -> dict[str, object]:
    """从三类 Windows 瘦/胖终端收集包文件名提取 IP。"""
    if spec.get("component") != "client" or spec.get("os") not in FILENAME_IP_CLIENT_TYPES:
        return {"ipCandidates": [], "suggestedIp": None, "ipSources": []}
    candidates: list[str] = []
    for ip in IPV4_PATTERN.findall(PurePosixPath(filename).name):
        try:
            parsed = ipaddress.ip_address(ip)
        except ValueError:
            continue
        if parsed.is_loopback or parsed.is_unspecified or parsed.is_multicast or parsed.is_link_local:
            continue
        if ip not in candidates:
            candidates.append(ip)
    return {
        "ipCandidates": candidates,
        "suggestedIp": candidates[0] if candidates else None,
        "ipSources": [{"ip": ip, "source": "文件名"} for ip in candidates],
    }


def detect_ip_from_archive_names(names: list[str]) -> list[str]:
    """从已解压层级的归档文件名提取实例 IP。"""
    candidates: list[str] = []
    for name in names:
        if not name.lower().endswith((".zip", ".tgz", ".tar.gz", ".tar.xz", ".tar.bz2", ".tar.zst", ".tar")):
            continue
        for value in IPV4_PATTERN.findall(name):
            try:
                parsed = ipaddress.ip_address(value)
            except ValueError:
                continue
            if (
                parsed.version == 4
                and not (
                    parsed.is_loopback or parsed.is_unspecified or parsed.is_multicast or parsed.is_link_local
                )
                and value not in candidates
            ):
                candidates.append(value)
    return candidates


def plan_import(
    paths: list[str],
    spec: dict,
    *,
    allow_missing: bool = False,
    allow_unmatched_same_instance: bool = False,
    preserve_source_root: bool = False,
    strip_source_roots: set[str] | None = None,
) -> dict:
    """Preview matching paths and compute every archive member's destination."""
    component = spec.get("component")
    if not isinstance(component, str) or component not in COMPONENTS:
        raise ValueError("请选择有效的 VDI 组件")
    os_type = spec.get("os")
    allowed_types = GUEST_TYPES if component == "guest" else CLIENT_TYPES
    if component in {"client", "guest"} and os_type not in allowed_types:
        raise ValueError("请选择有效的端类型")
    instance_specs = spec.get("instances") or {}
    if not isinstance(instance_specs, dict) or any(
        not isinstance(value, dict) for value in instance_specs.values()
    ):
        raise ValueError("实例信息格式错误")
    anchors = ANCHORS.get(component, {})
    if component in {"client", "guest"}:
        anchors = anchors[os_type]
    candidates: list[tuple[tuple[str, ...], str]] = []
    for path in paths:
        parts = PurePosixPath(path).parts
        for anchor in anchors:
            anchor_parts = PurePosixPath(anchor).parts
            for index in range(len(parts) - len(anchor_parts) + 1):
                if parts[index : index + len(anchor_parts)] == anchor_parts:
                    candidates.append((parts[:index], anchor))
    if component != "other" and not candidates:
        label = COMPONENTS[component]
        type_text = f"，端类型为 {TYPE_LABELS.get(os_type, os_type)}" if os_type else ""
        raise ValueError(
            f"包内未找到 {label}{type_text} 的日志路径。当前规则要求包内至少包含以下任一路径："
            f"{_expected_paths(component, os_type, ANCHORS[component])}。"
            "请检查压缩包是否选错组件，或日志是否还包在未展开的内层压缩包中。"
        )
    roots = {
        root
        for root, _ in candidates
        if not any(len(other) < len(root) and root[: len(other)] == other for other, _ in candidates)
    }
    if component == "other" and paths:
        first = PurePosixPath(paths[0]).parts
        roots = {
            first[:1]
            if len(first) > 1 and all(PurePosixPath(path).parts[:1] == first[:1] for path in paths)
            else ()
        }
    if component == "client" and os_type == "tci-client":
        roots = {root[:1] if len(root) > 1 else root for root in roots}
    roots = sorted(roots)
    if not roots:
        raise ValueError("压缩包没有可归置的文件")
    groups: dict[str, dict] = {
        "/".join(root): {"root": "/".join(root), "matched": [], "files": 0} for root in roots
    }
    mapping: dict[str, str] = {}
    for path in paths:
        parts = PurePosixPath(path).parts
        if not parts or ".." in parts or PurePosixPath(path).is_absolute() or "\\" in path:
            raise ValueError("原包包含非法路径")
        matching = [root for root in roots if parts[: len(root)] == root and len(parts) > len(root)]
        if not matching:
            if not (allow_unmatched_same_instance and len(roots) == 1):
                raise ValueError(f"包内文件无法关联到已识别实例: {path}")
            root = next(iter(roots))
            root_name = "/".join(root)
            groups[root_name]["files"] += 1
            groups[root_name]["matched"] = sorted(
                {anchor for candidate_root, anchor in candidates if candidate_root == root}
            )
            group_spec = {**spec, **instance_specs.get(root_name, {})}
            instance = "" if allow_missing else _instance(group_spec)
            relative_parts = parts
            # 单段路径与归档同名时不是包装目录（实测 7z 会把内层 ZIP 的空文件名
            # 成员落成与归档同名的 0 字节文件），剥离后会变成空路径。
            if (
                preserve_source_root
                and strip_source_roots
                and len(parts) > 1
                and parts[0] in strip_source_roots
            ):
                relative_parts = parts[1:]
            relative = PurePosixPath(*relative_parts)
            mapping[path] = (PurePosixPath(COMPONENTS[component]) / instance / relative).as_posix()
            continue
        root = max(matching, key=len)
        root_name = "/".join(root)
        groups[root_name]["files"] += 1
        groups[root_name]["matched"] = sorted(
            {anchor for candidate_root, anchor in candidates if candidate_root[: len(root)] == root}
        )
        group_spec = {**spec, **instance_specs.get(root_name, {})}
        instance = "" if allow_missing else _instance(group_spec)
        relative_parts = parts if preserve_source_root else parts[len(root) :]
        if (
            preserve_source_root
            and strip_source_roots
            and len(relative_parts) > 1
            and relative_parts[0] in strip_source_roots
        ):
            relative_parts = relative_parts[1:]
        relative = PurePosixPath(*relative_parts)
        if not preserve_source_root and component == "client" and os_type == "iphone" and root:
            relative = PurePosixPath(root[-1]) / relative
        if not preserve_source_root and component == "iom" and relative.parts[:2] == ("home", "iomlog"):
            relative = PurePosixPath(*relative.parts[2:])
        elif not preserve_source_root and component == "iom" and relative.parts[:1] == ("iomlog",):
            relative = PurePosixPath(*relative.parts[1:])
        if not relative.parts:
            raise ValueError("原包包含空路径")
        mapping[path] = (PurePosixPath(COMPONENTS[component]) / instance / relative).as_posix()
    if not allow_missing and len(roots) > 1:
        instance_names = [_instance({**spec, **instance_specs.get("/".join(root), {})}) for root in roots]
        if len(set(instance_names)) != len(instance_names):
            raise ValueError("多个来源实例不能归入同一个目标实例目录")
    if not allow_missing and len(set(mapping.values())) != len(mapping):
        raise ValueError("原包归置后出现重复路径")
    return {
        "component": component,
        "matched": sorted({anchor for _, anchor in candidates}),
        "groups": list(groups.values()),
        "files": len(paths),
        "mapping": mapping,
    }


def _tree_files(root: Path) -> list[str]:
    """列出已安全解压目录中的普通文件相对路径。"""
    files: list[str] = []
    for path in root.rglob("*"):
        if (
            path.is_file()
            and not path.is_symlink()
            and not path.name.lower().endswith(
                (".zip", ".tgz", ".tar.gz", ".tar.xz", ".tar.bz2", ".tar.zst", ".tar")
            )
        ):
            files.append(path.relative_to(root).as_posix())
    return sorted(files)


ARCHIVE_SUFFIXES = (".zip", ".tgz", ".tar.gz", ".tar.xz", ".tar.bz2", ".tar.zst")
PRIMARY_ENV_FILES = (
    "environment/ipconfig.txt",
    "host/network/ip_addr.txt",
    "host/network/ifconfig.txt",
)
SECONDARY_ENV_FILES = (
    "environment/set.txt",
    "environment/route.txt",
    "host/network/ip_route.txt",
)
INET_PATTERN = re.compile(r"\binet\s+(?:addr:)?(\d{1,3}(?:\.\d{1,3}){3})", re.I)


def _dedupe_valid_ipv4(values: list[str]) -> list[str]:
    """过滤非法/回环/未指定/组播/链路本地地址并按出现顺序去重。"""
    unique: list[str] = []
    for value in values:
        try:
            parsed = ipaddress.ip_address(value)
        except ValueError:
            continue
        if parsed.version != 4 or (
            parsed.is_loopback or parsed.is_unspecified or parsed.is_multicast or parsed.is_link_local
        ):
            continue
        if value not in unique:
            unique.append(value)
    return unique


def _labeled_environment_ips(path: str, text: str) -> list[str]:
    """只取主机地址语义行，跳过子网掩码、网关、DNS 与版本号等数字串。"""
    normalized = path.replace("\\", "/").lower()
    values: list[str] = []
    if normalized.endswith("environment/ipconfig.txt"):
        for line in text.splitlines():
            lowered = line.lower()
            if "ipv4" in lowered or "ip address" in lowered:
                values.extend(IPV4_PATTERN.findall(line))
    elif normalized.endswith(("host/network/ip_addr.txt", "host/network/ifconfig.txt")):
        for line in text.splitlines():
            match = INET_PATTERN.search(line)
            if match:
                values.append(match.group(1))
    return _dedupe_valid_ipv4(values)


def _environment_ip_candidates(root: Path, paths: list[str]) -> list[str]:
    """读取环境文件中的主机 IPv4；主文件命中时不掺入 set/route 的版本号与网关。"""
    by_priority: dict[int, list[str]] = {0: [], 1: []}
    for path in paths:
        normalized = path.replace("\\", "/").lower()
        if normalized.endswith(PRIMARY_ENV_FILES):
            priority = 0
        elif normalized.endswith(SECONDARY_ENV_FILES):
            priority = 1
        else:
            continue
        try:
            raw = (root / path).read_bytes()[: 512 * 1024]
        except OSError:
            continue
        text = raw.decode("utf-8", errors="ignore") or raw.decode("utf-16", errors="ignore")
        ips = _labeled_environment_ips(path, text)
        if not ips:
            # 兼容没有标注行的简化环境文件；真实 ipconfig 会有 IPv4 地址行。
            ips = _dedupe_valid_ipv4(IPV4_PATTERN.findall(text))
        by_priority[priority].extend(ips)
    primary = _dedupe_valid_ipv4(by_priority[0])
    if primary:
        return primary
    return _dedupe_valid_ipv4(by_priority[1])


def _tree_ip_candidates(root: Path, paths: list[str]) -> list[str]:
    """从环境文件和路径提取可用于实例归置的 IPv4。

    环境文件里的主机地址优先；路径中的 IP（例如 ``NetStatus/<IP>``）只在缺少
    环境证据时兜底，避免把日志里的连接目标 IP 当成实例身份。
    """
    environment = _environment_ip_candidates(root, paths)
    if environment:
        return environment
    values: list[str] = []
    for path in paths:
        if path.lower().endswith(ARCHIVE_SUFFIXES):
            continue
        values.extend(IPV4_PATTERN.findall(path))
    return _dedupe_valid_ipv4(values)


def _component_candidates(paths: list[str]) -> list[tuple[str, str | None, set[tuple[str, ...]]]]:
    """按已知路径锚点推断组件、端类型和原始实例根目录。"""
    scored: list[tuple[int, str, str | None, set[tuple[str, ...]]]] = []
    for component in COMPONENTS:
        if component not in ANCHORS:
            continue
        os_types: tuple[str | None, ...] = (None,)
        if component == "client":
            os_types = CLIENT_TYPES
        elif component == "guest":
            os_types = GUEST_TYPES
        for os_type in os_types:
            anchors = ANCHORS[component][os_type] if os_type else ANCHORS[component]
            roots: set[tuple[str, ...]] = set()
            matched: set[str] = set()
            for path in paths:
                parts = PurePosixPath(path).parts
                for anchor in anchors:
                    anchor_parts = PurePosixPath(anchor).parts
                    for index in range(len(parts) - len(anchor_parts) + 1):
                        if parts[index : index + len(anchor_parts)] == anchor_parts:
                            roots.add(parts[:index])
                            matched.add(anchor)
            if roots:
                scored.append((len(matched), component, os_type, roots))
    if not scored:
        return []
    best = max(item[0] for item in scored)
    return [(component, os_type, roots) for score, component, os_type, roots in scored if score == best]


def _read_content_evidence(root: Path, paths: list[str], roots: set[tuple[str, ...]]) -> str:
    """读取候选实例下的少量标识文件，供端类型确定性打分。"""
    chunks: list[str] = []
    for path in paths:
        parts = PurePosixPath(path).parts
        if not any(parts[: len(candidate)] == candidate for candidate in roots):
            continue
        normalized = path.replace("\\", "/").lower()
        if not any(normalized.endswith(name) for name in CONTENT_FILE_NAMES):
            continue
        try:
            raw = (root / path).read_bytes()[:MAX_CONTENT_EVIDENCE_BYTES]
        except OSError:
            continue
        chunks.append(raw.decode("utf-8", errors="ignore") or raw.decode("utf-16", errors="ignore"))
    return "\n".join(chunks)


def _refine_candidates_by_content(
    root: Path,
    paths: list[str],
    candidates: list[tuple[str, str | None, set[tuple[str, ...]]]],
) -> tuple[list[tuple[str, str | None, set[tuple[str, ...]]]], list[str]]:
    """用日志内的 OS 证据消除共享路径锚点造成的候选歧义。"""
    if len(candidates) <= 1:
        return candidates, []
    scored: list[tuple[int, str, str | None, set[tuple[str, ...]], list[str]]] = []
    for component, os_type, roots in candidates:
        content = _read_content_evidence(root, paths, roots)
        score = 0
        evidence: list[str] = []
        for pattern, weight, label in CONTENT_EVIDENCE.get((component, os_type), ()):
            if pattern.search(content):
                score += weight
                evidence.append(label)
        scored.append((score, component, os_type, roots, evidence))
    best = max(item[0] for item in scored)
    winners = [item for item in scored if item[0] == best]
    if best <= 0 or len(winners) != 1:
        return candidates, []
    _, component, os_type, roots, evidence = winners[0]
    return [(component, os_type, roots)], evidence


def _outermost_roots(roots: set[tuple[str, ...]]) -> set[tuple[str, ...]]:
    """把同一采集包内嵌套的锚点根目录折叠到最外层。"""
    return {
        root
        for root in roots
        if not any(len(other) < len(root) and root[: len(other)] == other for other in roots)
    }


def _roots_overlap(left: set[tuple[str, ...]], right: set[tuple[str, ...]]) -> bool:
    """两个候选是否在争抢同一批路径；空根表示包根层组件，与有根目录的组件互补。"""
    for left_root in left:
        for right_root in right:
            if not left_root and not right_root:
                return True
            if not left_root or not right_root:
                continue
            shared = min(len(left_root), len(right_root))
            if left_root[:shared] == right_root[:shared]:
                return True
    return False


def _candidates_conflict(candidates: list[tuple[str, str | None, set[tuple[str, ...]]]]) -> bool:
    """只有互斥解释（共享路径锚点歧义）才允许按内容证据收敛候选。"""
    for index, (_, _, left_roots) in enumerate(candidates):
        for _, _, right_roots in candidates[index + 1 :]:
            if _roots_overlap(left_roots, right_roots):
                return True
    return False


def _archive_name_ip_entries(archive_names: list[str]) -> list[tuple[str, str]]:
    """列出带 IP 的内层归档：``(stem, ip)``。"""
    entries: list[tuple[str, str]] = []
    for name in archive_names:
        ips = detect_ip_from_archive_names([name])
        if ips:
            entries.append((PurePosixPath(name).stem, ips[0]))
    return entries


def _resolved_component_ip(
    root: Path,
    root_paths: list[str],
    roots: set[tuple[str, ...]],
    archive_entries: list[tuple[str, str]],
    claimed_archive_stems: set[str],
) -> str | None:
    """按组件归属解析唯一实例 IP，避免把一个内层包的 IP 套到另一个组件。"""
    root_names = {"/".join(root_parts) for root_parts in roots if root_parts}
    matched = [ip for stem, ip in archive_entries if stem in root_names]
    if matched:
        unique = list(dict.fromkeys(matched))
        return unique[0] if len(unique) == 1 else None
    environment = _environment_ip_candidates(root, root_paths)
    if environment:
        return environment[0] if len(environment) == 1 else None
    unclaimed = [ip for stem, ip in archive_entries if stem not in claimed_archive_stems]
    if unclaimed:
        unique = list(dict.fromkeys(unclaimed))
        return unique[0] if len(unique) == 1 else None
    return None


def _classify_multiple_candidates(
    root: Path,
    paths: list[str],
    candidates: list[tuple[str, str | None, set[tuple[str, ...]]]],
    archive_names: list[str],
    strip_source_roots: set[str],
) -> dict | None:
    """把同一外层归档中的互不重叠组件包分别映射到同一 VDI 批次。"""
    non_empty_roots = [root for _, _, roots in candidates for root in roots if root]
    assigned: set[str] = set()
    mappings: dict[str, str] = {}
    components: list[dict] = []
    evidence: list[str] = []
    archive_entries = _archive_name_ip_entries(archive_names)
    candidate_root_names = {
        "/".join(root_parts) for _, _, roots in candidates for root_parts in roots if root_parts
    }
    archive_stems = {PurePosixPath(name).stem for name in archive_names}
    claimed_archive_stems = candidate_root_names & archive_stems
    for component, os_type, roots in candidates:
        root_paths = [
            path
            for path in paths
            if (
                any(
                    PurePosixPath(path).parts[: len(candidate)] == candidate
                    for candidate in roots
                    if candidate
                )
                or (
                    not any(roots)
                    and not any(PurePosixPath(path).parts[: len(other)] == other for other in non_empty_roots)
                )
            )
        ]
        if not root_paths or assigned.intersection(root_paths):
            return None
        assigned.update(root_paths)
        ip = _resolved_component_ip(root, root_paths, roots, archive_entries, claimed_archive_stems)
        if ip is None:
            return None
        instance_specs = {"/".join(item): {"ip": ip} for item in roots}
        spec = {"component": component, "os": os_type, "instances": instance_specs}
        try:
            plan = plan_import(
                root_paths,
                spec,
                allow_unmatched_same_instance=True,
                preserve_source_root=True,
                strip_source_roots=strip_source_roots,
            )
        except ValueError:
            return None
        if set(mappings).intersection(plan["mapping"]):
            return None
        mappings.update(plan["mapping"])
        components.append({"component": component, "os": os_type, "ip": ip})
        evidence.extend(plan.get("matched", []))
    if assigned != set(paths):
        return None
    return {
        "kind": "vdi",
        "mode": "raw",
        "status": "ready",
        "component": "multi",
        "components": components,
        "mapping": mappings,
        "files": len(mappings),
        "matched": sorted(set(evidence)),
        "classificationEvidence": [
            "同一外层归档内的多个 VDI 组件分别识别",
            *[f"{item['component']}/{item.get('os') or 'generic'}/{item['ip']}" for item in components],
        ],
    }


def _known_client_component_groups(paths: list[str]) -> list[tuple[str, str, set[tuple[str, ...]]]]:
    """识别常见客户端采集包组合，避免 Android/Windows 被合成一个候选。"""
    lowered = [path.lower() for path in paths]
    groups: list[tuple[str, str, set[tuple[str, ...]]]] = []
    if any(
        path.rsplit("/", 1)[-1] in {"logcat.txt", "logcat-easyconnect.txt", "dumpsys_meminfo.txt"}
        for path in lowered
    ):
        groups.append(("client", "android-client", {()}))
    vdagent_paths = [path for path in paths if path.lower().endswith("vdagent.log")]
    if vdagent_paths:
        roots: set[tuple[str, ...]] = set()
        for path in vdagent_paths:
            parts = PurePosixPath(path).parts
            anchors = ("vdi-logs", "agent_log", "client_log", "usr/local/sangfor/vdi/log")
            matched = False
            for anchor in anchors:
                anchor_parts = PurePosixPath(anchor).parts
                for index in range(len(parts) - len(anchor_parts) + 1):
                    normalized = tuple(value.lower() for value in parts[index : index + len(anchor_parts)])
                    if normalized == anchor_parts:
                        roots.add(parts[:index])
                        matched = True
                        break
                if matched:
                    break
            if not matched:
                roots.add(parts[:-1])
        # xdesk/.../VDI/Logs 这类嵌套副本必须折叠到最外层所在实例根，
        # 否则同一虚机会被当成两个实例根，导致 IP 无法唯一确定。
        roots = _outermost_roots(roots)
        windows_evidence = any(
            any(
                part.lower() in {"windows-logs", "windows-gp", "environment"}
                for part in PurePosixPath(path).parts
            )
            for path in paths
        )
        groups.append(("guest", "windows" if windows_evidence else "linux", roots))
        return groups
    windows_paths = [
        path
        for path in paths
        if path.lower().endswith(("environment/ipconfig.txt", "vdi-logs/agentchecklist.json"))
    ]
    if windows_paths:
        roots = {
            PurePosixPath(path).parts[:-2] for path in windows_paths if len(PurePosixPath(path).parts) >= 2
        }
        groups.append(("client", "windows", _outermost_roots(roots) or {()}))
    return groups


def classify_extracted_tree(root: Path, archive_names: list[str] | None = None) -> dict:
    """根据完整解压树识别 HCI、已整理 VDI 或 VDI 原始组件包。

    归类只使用内容证据。无法唯一确定组件、端类型和实例 IP 时返回
    ``classification_required``，调用方不得猜测目标目录。
    """
    paths = _tree_files(root)
    strip_source_roots = {
        PurePosixPath(name).stem
        for name in archive_names or []
        if name.lower().endswith(".zip") and PurePosixPath(name).stem
    }
    known_groups = _known_client_component_groups(paths)
    lowered = [path.lower() for path in paths]
    hci = any(
        path.rsplit("/", 1)[-1] in {"log_list.json", "collect_record.txt"}
        or path.startswith("sp_")
        or "/sp_" in path
        for path in lowered
    )
    arranged = [
        path
        for path in paths
        if len(PurePosixPath(path).parts) >= 2
        and PurePosixPath(path).parts[0] == "vdi"
        and PurePosixPath(path).parts[1] in COMPONENT_LABELS
    ]
    vdi_root_files = [
        path for path in paths if PurePosixPath(path).parts and PurePosixPath(path).parts[0] == "vdi"
    ]
    unknown_vdi_files = [
        path
        for path in vdi_root_files
        if len(PurePosixPath(path).parts) < 2 or PurePosixPath(path).parts[1] not in COMPONENT_LABELS
    ]
    # HCI 采集树内部可能包含 sf/log、xdesk 等与 VDI 共用的路径名；明确的
    # log_collect 清单优先作为 HCI 证据。只有同时出现显式 vdi/ 根目录时才判混合。
    if hci and not vdi_root_files:
        return {"kind": "hci", "files": len(paths)}
    candidates = known_groups or _component_candidates(paths)
    candidates = [(component, os_type, _outermost_roots(roots)) for component, os_type, roots in candidates]
    if hci:
        # HCI 节点目录内部也可能出现 sf/log、xdesk 等通用路径锚点，不能把
        # 它们误判成 VDI。只有不属于 sp_* 节点树的候选才算真正的混合包证据。
        candidates = [
            (component, os_type, roots)
            for component, os_type, roots in candidates
            if not any(part.lower().startswith("sp_") for root in roots for part in root)
        ]
    vdi = bool(arranged or candidates)
    if hci and vdi:
        return {
            "kind": "mixed",
            "reason": "同一归档同时包含 HCI 采集特征和 VDI 组件特征",
            "paths": paths[:20],
        }
    if unknown_vdi_files:
        return {
            "kind": "vdi",
            "mode": "organized",
            "status": "classification_required",
            "reason": "vdi/ 下存在未知组件目录",
            "paths": unknown_vdi_files[:20],
        }
    if arranged:
        mapping = {path: path.removeprefix("vdi/") for path in arranged}
        return {
            "kind": "vdi",
            "mode": "organized",
            "status": "ready",
            "mapping": mapping,
            "files": len(mapping),
        }
    if not vdi:
        # 历史 HCI 归档可能没有采集清单，只含普通日志文件；没有任何
        # VDI 特征时沿用既有 HCI 合并行为，避免升级后阻断存量同步。
        return {"kind": "hci", "files": len(paths)}
    content_evidence: list[str] = []
    if len(candidates) > 1 and _candidates_conflict(candidates):
        candidates, content_evidence = _refine_candidates_by_content(root, paths, candidates)
    if len(candidates) != 1:
        multi = _classify_multiple_candidates(
            root, paths, candidates, archive_names or [], strip_source_roots
        )
        if multi is not None:
            return multi
        return {
            "kind": "vdi",
            "mode": "raw",
            "status": "classification_required",
            "reason": "包内存在多个可能的 VDI 组件或端类型",
            "candidates": [
                {"component": c, "os": o, "roots": ["/".join(r) for r in roots]} for c, o, roots in candidates
            ],
            "classificationEvidence": content_evidence,
        }
    component, os_type, roots = candidates[0]
    if component == "other":
        return {
            "kind": "vdi",
            "mode": "raw",
            "status": "classification_required",
            "reason": "Other 组件无法从路径自动确认",
        }
    archive_ip_candidates = detect_ip_from_archive_names(archive_names or [])
    ip_candidates = archive_ip_candidates or _tree_ip_candidates(root, paths)
    if archive_ip_candidates:
        content_evidence.append(f"采集包文件名 IP：{archive_ip_candidates[0]}")
    instance_specs: dict[str, dict[str, str]] = {}
    unresolved: list[str] = []
    for root_parts in sorted(roots):
        root_name = "/".join(root_parts)
        root_ips = [ip for ip in ip_candidates if ip in root_name]
        if len(root_ips) != 1 and len(roots) == 1 and len(ip_candidates) == 1:
            root_ips = ip_candidates
        if len(root_ips) != 1:
            unresolved.append(root_name or "<包根>")
        else:
            instance_specs[root_name] = {"ip": root_ips[0]}
    if unresolved:
        return {
            "kind": "vdi",
            "mode": "raw",
            "status": "classification_required",
            "reason": "无法为每个 VDI 实例唯一确定 IP",
            "component": component,
            "os": os_type,
            "roots": sorted("/".join(r) for r in roots),
            "ipCandidates": ip_candidates,
        }
    spec = {"component": component, "os": os_type, "instances": instance_specs}
    try:
        plan = plan_import(
            paths,
            spec,
            allow_unmatched_same_instance=True,
            preserve_source_root=True,
            strip_source_roots=strip_source_roots,
        )
    except ValueError as exc:
        return {
            "kind": "vdi",
            "mode": "raw",
            "status": "classification_required",
            "reason": str(exc),
            "component": component,
            "os": os_type,
            "ipCandidates": ip_candidates,
        }
    return {
        "kind": "vdi",
        "mode": "raw",
        "status": "ready",
        "component": component,
        "os": os_type,
        "importSpec": spec,
        "mapping": plan["mapping"],
        "files": plan["files"],
        "matched": plan["matched"],
        "classificationEvidence": content_evidence,
    }


def classify_with_import_spec(root: Path, spec: dict) -> dict:
    """使用人工补充的组件、端类型和实例信息生成可发布映射。"""
    paths = _tree_files(root)
    plan = plan_import(
        paths,
        spec,
        allow_unmatched_same_instance=True,
        preserve_source_root=True,
    )
    return {
        "kind": "vdi",
        "mode": "raw",
        "status": "ready",
        "component": spec.get("component"),
        "os": spec.get("os"),
        "importSpec": spec,
        "mapping": plan["mapping"],
        "files": plan["files"],
        "matched": plan["matched"],
        "classificationEvidence": ["人工补充组件、端类型和实例信息"],
    }
