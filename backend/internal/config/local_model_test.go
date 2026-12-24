package config

import (
	"os"
	"testing"
)

func TestUpgradeUsesInstalledModelUntilGemmaIsReady(t *testing.T) {
	t.Chdir(t.TempDir())
	if err := os.MkdirAll("data/models", 0700); err != nil {
		t.Fatal(err)
	}
	old := "data/models/" + PreviousModelFile
	if err := os.WriteFile(old, []byte("GGUF"), 0600); err != nil {
		t.Fatal(err)
	}
	if defaultModelID() != LocalModel {
		t.Fatal("picked an incomplete model")
	}
	if err := os.Truncate(old, 5027784224); err != nil {
		t.Fatal(err)
	}
	if defaultModelID() != "qwen3-8b" {
		t.Fatal("ignored installed model")
	}
	if err := os.WriteFile("test.yaml", []byte("ai_model: "+LocalModel+"\n"), 0600); err != nil {
		t.Fatal(err)
	}
	cfg, err := Load("test.yaml")
	if err != nil || cfg.AIModel != LocalModel {
		t.Fatal("explicit model overridden", err)
	}
	if err := os.WriteFile("data/models/"+DefaultLocalModel().Filename, []byte("GGUF"), 0600); err != nil {
		t.Fatal(err)
	}
	if defaultModelID() != LocalModel {
		t.Fatal("ignored installed upgrade")
	}
}
