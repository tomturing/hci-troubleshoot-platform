package hciversion

import "testing"

func TestParse(t *testing.T) {
	cases := []struct {
		name   string
		output string
		want   string
	}{
		{"现行版本文件带补丁后缀", "5.8.5_R1_CSSP4.0.12\n", "5.8.5_R1_CSSP4.0.12"},
		{"现行版本文件", "6.11.1_R1\n", "6.11.1_R1"},
		{"version.cfg 键值格式", "ProductVersion=6.2.0_R2\n", "6.2.0_R2"},
		{"PTY 噪声先出现.acli 版本被跳过", "acli 1.0.4\n6.3.0_R1\n", "6.3.0_R1"},
		{"空输出", "", ""},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if got := Parse(tc.output); got != tc.want {
				t.Fatalf("Parse(%q)=%q, want %q", tc.output, got, tc.want)
			}
		})
	}
}

func TestCompareNumericNotLexical(t *testing.T) {
	cases := []struct {
		version  string
		required string
		want     int
	}{
		{"6.10.0_R2", MinSupported, 1},
		{"6.3.0_R1", MinSupported, 0},
		{"5.8.5_R1_CSSP4.0.12", MinSupported, -1},
		{"6.2.9", MinSupported, -1},
	}
	for _, tc := range cases {
		got, err := Compare(tc.version, tc.required)
		if err != nil {
			t.Fatalf("Compare(%q,%q) 出错: %v", tc.version, tc.required, err)
		}
		if got != tc.want {
			t.Fatalf("Compare(%q,%q)=%d, want %d", tc.version, tc.required, got, tc.want)
		}
	}
	if _, err := Compare("not-a-version", MinSupported); err == nil {
		t.Fatal("非法版本应返回错误")
	}
}

func TestEvaluateThreeStates(t *testing.T) {
	cases := []struct {
		version string
		state   State
	}{
		{"5.8.5_R1_CSSP4.0.12", StateUnsupported},
		{"6.2.0", StateUnsupported},
		{"6.3.0", StateSupported},
		{"6.10.0_R2", StateSupported},
		{"", StateUnknown},
		{"garbage", StateUnknown},
	}
	for _, tc := range cases {
		got := Evaluate(tc.version)
		if got.State != tc.state {
			t.Fatalf("Evaluate(%q).State=%s, want %s", tc.version, got.State, tc.state)
		}
		if got.Required != MinSupported {
			t.Fatalf("Evaluate(%q).Required=%q, want %q", tc.version, got.Required, MinSupported)
		}
	}
}
