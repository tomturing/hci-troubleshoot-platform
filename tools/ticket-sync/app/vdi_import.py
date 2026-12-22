"""Map a component's existing collection archive into the published VDI layout."""

from __future__ import annotations

import ipaddress
import re
import tarfile
from pathlib import PurePosixPath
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
        priority = 0 if normalized.endswith(
            ("environment/ipconfig.txt", "host/network/ip_addr.txt", "host/network/ifconfig.txt")
        ) else 1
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


def plan_import(paths: list[str], spec: dict, *, allow_missing: bool = False) -> dict:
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
            raise ValueError(f"包内文件无法关联到已识别实例: {path}")
        root = max(matching, key=len)
        root_name = "/".join(root)
        groups[root_name]["files"] += 1
        groups[root_name]["matched"] = sorted(
            {anchor for candidate_root, anchor in candidates if candidate_root[: len(root)] == root}
        )
        group_spec = {**spec, **instance_specs.get(root_name, {})}
        instance = "" if allow_missing else _instance(group_spec)
        relative = PurePosixPath(*parts[len(root) :])
        if component == "client" and os_type == "iphone" and root:
            relative = PurePosixPath(root[-1]) / relative
        if component == "iom" and relative.parts[:2] == ("home", "iomlog"):
            relative = PurePosixPath(*relative.parts[2:])
        elif component == "iom" and relative.parts[:1] == ("iomlog",):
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
