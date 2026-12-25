"""HCI 版本门禁单测：解析、数值比较与三态判定（与 Go/TS 同口径）。"""

from __future__ import annotations

from app.domain.hci_version import (
    MIN_SUPPORTED_HCI_VERSION,
    compare_hci_version,
    evaluate_hci_version,
    parse_hci_version,
)


def test_parse_keeps_patch_suffix_and_rejects_noise():
    assert parse_hci_version("5.8.5_R1_CSSP4.0.12\n") == "5.8.5_R1_CSSP4.0.12"
    assert parse_hci_version("ProductVersion=6.2.0_R2\n") == "6.2.0_R2"
    assert parse_hci_version("acli 1.0.4\n6.3.0_R1\n") == "6.3.0_R1"
    assert parse_hci_version("") == ""


def test_compare_is_numeric_not_lexical():
    assert compare_hci_version("6.10.0_R2", MIN_SUPPORTED_HCI_VERSION) == 1
    assert compare_hci_version("6.3.0_R1", MIN_SUPPORTED_HCI_VERSION) == 0
    assert compare_hci_version("5.8.5_R1_CSSP4.0.12", MIN_SUPPORTED_HCI_VERSION) == -1
    assert compare_hci_version("invalid", MIN_SUPPORTED_HCI_VERSION) is None


def test_evaluate_three_states():
    assert evaluate_hci_version("5.8.5_R1_CSSP4.0.12")[0] == "unsupported"
    assert evaluate_hci_version("6.2.9")[0] == "unsupported"
    assert evaluate_hci_version("6.3.0")[0] == "supported"
    assert evaluate_hci_version("6.10.0_R2")[0] == "supported"
    assert evaluate_hci_version(None) == ("unknown", "")
    assert evaluate_hci_version("garbage")[0] == "unknown"
