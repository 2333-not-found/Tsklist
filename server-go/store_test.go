package main

import (
	"encoding/json"
	"path/filepath"
	"testing"
)

func newTestStore(t *testing.T) *Store {
	t.Helper()
	store, err := OpenStore(filepath.Join(t.TempDir(), "data.db"))
	if err != nil {
		t.Fatalf("open store: %v", err)
	}
	t.Cleanup(func() { _ = store.Close() })
	if err := store.EnsurePrimaryUser("2333", "123456"); err != nil {
		t.Fatalf("ensure user: %v", err)
	}
	return store
}

func TestStateRoundTrip(t *testing.T) {
	store := newTestStore(t)
	userID, _, _, err := store.FindCredentials("2333")
	if err != nil {
		t.Fatalf("find user: %v", err)
	}

	state := &State{
		Fields: []Field{{
			ID:      "title",
			Type:    "text",
			Label:   "任务描述",
			Config:  json.RawMessage(`{"placeholder":"要做什么？"}`),
			Order:   10,
			Primary: true,
		}},
		Tasks: []Task{{
			ID:        "t1",
			CreatedAt: "2026-12-02T00:00:00.000Z",
			UpdatedAt: "2026-12-02T00:00:00.000Z",
			Values: map[string]any{
				"title": "Hello",
				"steps": []any{map[string]any{"id": "s1", "text": "第一步", "done": true}},
			},
		}},
		Preferences: map[string]any{
			"nodePositions": map[string]any{"t1": map[string]any{"x": 10.0, "y": 20.0}},
		},
	}
	if err := store.WriteState(userID, state); err != nil {
		t.Fatalf("write state: %v", err)
	}
	got, err := store.ReadState(userID)
	if err != nil {
		t.Fatalf("read state: %v", err)
	}
	if !got.Seeded {
		t.Fatal("expected seeded")
	}
	if len(got.Fields) != 1 || got.Fields[0].ID != "title" || !got.Fields[0].Primary {
		t.Fatalf("unexpected fields: %+v", got.Fields)
	}
	if len(got.Tasks) != 1 || got.Tasks[0].Values["title"] != "Hello" {
		t.Fatalf("unexpected tasks: %+v", got.Tasks)
	}
	if got.Preferences["nodePositions"] == nil {
		t.Fatalf("unexpected preferences: %+v", got.Preferences)
	}
}

func TestAttachmentsWithSameName(t *testing.T) {
	store := newTestStore(t)
	userID, _, _, err := store.FindCredentials("2333")
	if err != nil {
		t.Fatalf("find user: %v", err)
	}
	first := Attachment{ID: "a1", Name: "同名.txt", Mime: "text/plain", Size: 1, StoredName: "a1"}
	second := Attachment{ID: "a2", Name: "同名.txt", Mime: "text/plain", Size: 2, StoredName: "a2"}
	if err := store.InsertAttachment(userID, first); err != nil {
		t.Fatalf("insert first: %v", err)
	}
	if err := store.InsertAttachment(userID, second); err != nil {
		t.Fatalf("insert second: %v", err)
	}
	for _, id := range []string{"a1", "a2"} {
		found, err := store.FindAttachment(userID, id)
		if err != nil || found == nil {
			t.Fatalf("find %s: %v", id, err)
		}
		if found.Name != "同名.txt" || found.StoredName != id {
			t.Fatalf("unexpected attachment: %+v", found)
		}
	}
}
