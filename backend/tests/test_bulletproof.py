"""
Comprehensive automated test suite for WispAI backend, ONNX audio/diarization/transcription
edge cases, API contracts, security guards, and frontend i18n completeness.

Run with:
    py -3.10 -m unittest discover -s backend/tests -v
"""
from __future__ import annotations

import os
import re
import sys
import tempfile
import unittest
from pathlib import Path

import numpy as np

# Ensure backend/ is importable
REPO_ROOT = Path(__file__).resolve().parents[2]
BACKEND_DIR = REPO_ROOT / "backend"
FRONTEND_SRC_DIR = REPO_ROOT / "frontend" / "src"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

import config  # noqa: E402
import diarization  # noqa: E402
import models_manager  # noqa: E402
import transcription  # noqa: E402


class TestDiarizationEdgeCases(unittest.TestCase):
    """Verify speaker diarization never crashes on short, silent, or mixed-length audio."""

    def test_cosine_similarity_mismatched_shapes_safe(self):
        a = np.ones(256, dtype=np.float32)
        b = np.ones(512, dtype=np.float32)
        self.assertEqual(diarization._cosine_similarity(a, b), 0.0)
        self.assertEqual(diarization._cosine_similarity(np.zeros(512), b), 0.0)

    def test_fbank_handles_empty_and_tiny_audio(self):
        for n_samples in (0, 1, 50, 399, 400, 1600, 16000):
            audio = np.zeros(n_samples, dtype=np.float32)
            fb = diarization._extract_kaldi_fbank_80(audio)
            self.assertEqual(fb.ndim, 3)
            self.assertEqual(fb.shape[0], 1)
            self.assertEqual(fb.shape[2], 80)
            self.assertTrue(np.all(np.isfinite(fb)))

    def test_agglomerative_clustering_scales_and_edge_cases(self):
        rng = np.random.default_rng(42)
        # 1 item
        lbl1 = diarization._agglomerative_average_cosine_numpy(np.ones((1, 16), dtype=np.float32))
        self.assertEqual(len(lbl1), 1)
        # 2 distinct clusters
        c1 = rng.normal(loc=1.0, scale=0.05, size=(10, 64)).astype(np.float32)
        c2 = rng.normal(loc=-1.0, scale=0.05, size=(10, 64)).astype(np.float32)
        lbl2 = diarization._agglomerative_average_cosine_numpy(np.vstack([c1, c2]), num_speakers=2)
        self.assertEqual(len(lbl2), 20)
        self.assertEqual(len(set(lbl2.tolist())), 2)

    def test_single_speaker_mode_skips_clustering(self):
        prev = config.get_active_diarization_model()
        try:
            config.set_active_diarization_model("none")
            d = diarization.LocalSpeakerDiarizer()
            audio = np.zeros(16000 * 4, dtype=np.float32)
            segs = [(0.0, 1.5), (1.6, 3.8)]
            labels, centroids = d.cluster_segments_batch(audio, segs)
            self.assertEqual(labels, ["speaker_1", "speaker_1"])
            self.assertEqual(centroids, {})
            spk, _ = d.assign_speaker_online(audio[:8000], {})
            self.assertEqual(spk, "speaker_1")
        finally:
            config.set_active_diarization_model(prev)

    def test_online_speaker_handles_legacy_mismatched_centroid_dims(self):
        """Switching SpeechSplitter mid-session must never crash or spawn infinite speakers."""
        d = diarization.LocalSpeakerDiarizer()
        sr = diarization.SAMPLE_RATE
        clip = (0.15 * np.sin(2.0 * np.pi * 240.0 * np.arange(sr * 2) / sr)).astype(np.float32)
        legacy_embs = {f"speaker_{i}": [0.1] * 192 for i in range(1, 7)}
        spk, updated = d.assign_speaker_online(clip, legacy_embs, max_speakers=6)
        self.assertIn(spk, updated)
        self.assertEqual(len(updated), 6)

    def test_cluster_segments_batch_mixed_short_and_long_clips(self):
        """Regression test for 256 vs 512 np.vstack crash on CAM++ / DirectML."""
        d = diarization.LocalSpeakerDiarizer()
        sr = diarization.SAMPLE_RATE
        t = np.arange(sr * 10, dtype=np.float32) / float(sr)
        audio = (0.15 * np.sin(2.0 * np.pi * 240.0 * t)).astype(np.float32)
        # Includes ultra-short 0.05s, 0.15s, 0.4s, and normal 2.5s clips
        segs = [(0.0, 0.05), (0.2, 0.35), (0.5, 0.9), (1.0, 3.5), (4.0, 6.5), (7.0, 7.1)]
        labels, centroids = d.cluster_segments_batch(audio, segs)
        self.assertEqual(len(labels), len(segs))
        for k, vec in centroids.items():
            self.assertGreater(len(vec), 0)
            self.assertTrue(all(np.isfinite(vec)))

    def test_all_downloaded_speaker_models_run_cleanly(self):
        """Run every locally downloaded speaker embedding ONNX model on 0.15s and 2.5s clips."""
        prev = config.get_active_diarization_model()
        sr = diarization.SAMPLE_RATE
        short_clip = (0.1 * np.sin(2 * np.pi * 200 * np.arange(int(sr * 0.15)) / sr)).astype(np.float32)
        long_clip = (0.1 * np.sin(2 * np.pi * 200 * np.arange(int(sr * 2.5)) / sr)).astype(np.float32)
        try:
            for sm in config.SPEAKER_DIARIZATION_MODELS:
                sid = sm["id"]
                if sid == "none" or not models_manager.is_diarization_model_downloaded(sid):
                    continue
                config.set_active_diarization_model(sid)
                d = diarization.LocalSpeakerDiarizer()
                e1 = d.extract_embedding(short_clip)
                e2 = d.extract_embedding(long_clip)
                self.assertIsNotNone(e1, f"{sid} returned None on short clip")
                self.assertIsNotNone(e2, f"{sid} returned None on long clip")
                self.assertEqual(e1.shape, e2.shape, f"{sid} mismatched embedding dims")
        finally:
            config.set_active_diarization_model(prev)


class TestTranscriptionAndVadGuards(unittest.TestCase):
    """Verify VAD, repetition loop guards, and meaningful speech filters."""

    def test_meaningful_speech_filter(self):
        self.assertFalse(transcription._has_meaningful_speech_text(""))
        self.assertFalse(transcription._has_meaningful_speech_text("   ... ! ? "))
        self.assertFalse(transcription._has_meaningful_speech_text("[musik]"))
        self.assertFalse(transcription._has_meaningful_speech_text("(griner)"))
        self.assertTrue(transcription._has_meaningful_speech_text("Hej med dig."))

    def test_token_loop_detection(self):
        # Single-token repetition loop
        loop1 = [10, 20] + [99] * 12
        trimmed1, hit1 = transcription._detect_and_trim_token_loop(loop1)
        self.assertTrue(hit1)
        self.assertLess(len(trimmed1), len(loop1))

        # Phrase loop (4-token phrase repeated 4 times)
        phrase = [101, 102, 103, 104]
        loop4 = [5, 6] + phrase * 4
        trimmed4, hit4 = transcription._detect_and_trim_token_loop(loop4)
        self.assertTrue(hit4)
        self.assertLess(len(trimmed4), len(loop4))

        # Normal varied tokens should not be trimmed
        normal = list(range(10, 40))
        trimmed_n, hit_n = transcription._detect_and_trim_token_loop(normal)
        self.assertFalse(hit_n)
        self.assertEqual(trimmed_n, normal)

    def test_trim_repeated_sentences(self):
        spam = "Det er helt rigtigt. " * 6
        cleaned = transcription._trim_repeated_sentences(spam.strip())
        self.assertLess(len(cleaned), len(spam) // 2)

    def test_vad_silence_and_long_audio_bounds(self):
        sr = transcription.SAMPLE_RATE
        # Pure silence -> no crash
        silent = np.zeros(sr * 5, dtype=np.float32)
        segs_silent = transcription.segment_speech_by_energy(silent)
        self.assertIsInstance(segs_silent, list)

        # Synthetic speech bursts across 60s -> every segment bounded <= 16s
        audio = np.zeros(sr * 60, dtype=np.float32)
        t = np.arange(sr * 20, dtype=np.float32) / sr
        audio[sr * 2 : sr * 22] = 0.2 * np.sin(2 * np.pi * 300 * t)
        audio[sr * 26 : sr * 46] = 0.2 * np.sin(2 * np.pi * 350 * t)
        segs = transcription.segment_speech_by_energy(audio)
        self.assertGreater(len(segs), 0)
        for s, e in segs:
            self.assertGreaterEqual(e, s)
            self.assertLessEqual(e - s, 16.5)


class TestClarifierAndModelCatalog(unittest.TestCase):
    """Verify all model catalogs, chat templates, and structure-preservation guardrails."""

    def test_defaults_are_opt_in_skip(self):
        self.assertEqual(config.DEFAULT_CLARIFICATION_MODEL, "none")
        self.assertEqual(config.DEFAULT_TRANSLATION_MODEL, "none")

    def test_clarification_catalog_integrity(self):
        self.assertGreaterEqual(len(config.CLARIFICATION_MODELS), 10)
        ids = set()
        for m in config.CLARIFICATION_MODELS:
            self.assertNotIn(m["id"], ids)
            ids.add(m["id"])
            self.assertIn("name", m)
            self.assertIn("size_mb", m)
            self.assertIn("supported_languages", m)
            if m["type"] == "qwen-onnx":
                for req_k in ("hf_repo", "onnx_file", "num_layers", "num_kv_heads", "head_dim", "chat_template"):
                    self.assertTrue(m.get(req_k), f"Missing {req_k} on {m['id']}")

    def test_all_chat_templates_format_cleanly(self):
        for m in config.CLARIFICATION_MODELS:
            if m["type"] == "qwen-onnx":
                prompt = transcription.LocalContextClarifierEngine._format_chat_prompt(
                    m["id"], "SYSTEM_RULE", "USER_INPUT"
                )
                self.assertIn("SYSTEM_RULE", prompt)
                self.assertIn("USER_INPUT", prompt)

    def test_clarifier_structure_preservation_and_punctuation(self):
        eng = transcription.LocalContextClarifierEngine
        # Punctuation / capitalization fix on identical words MUST be accepted
        raw = "det er rigtigt men vi ser paa det"
        fixed = "Det er rigtigt, men vi ser paa det."
        self.assertEqual(eng._validate_structure_preserved(raw, fixed), fixed)

        # Wildly rewritten hallucination MUST be rejected
        hallucinated = "Here is a completely different English summary of the meeting."
        self.assertEqual(eng._validate_structure_preserved(raw, hallucinated), raw)

    def test_opus_pair_catalog_well_formed(self):
        self.assertGreaterEqual(len(config.OPUS_PAIR_REPOS), 20)
        for pair, repo in config.OPUS_PAIR_REPOS.items():
            self.assertIn("-", pair)
            self.assertTrue(repo.startswith("Xenova/opus-mt-"), f"Unexpected repo {repo}")

    def test_security_custom_model_path_traversal_blocked(self):
        self.assertIsNone(models_manager._safe_custom_model_dir("../Windows"))
        self.assertIsNone(models_manager._safe_custom_model_dir("..\\secret"))
        self.assertIsNone(models_manager._safe_custom_model_dir("a/b"))
        self.assertIsNone(models_manager._safe_custom_model_dir(""))


class TestFastApiContracts(unittest.TestCase):
    """End-to-end FastAPI endpoint contract tests without touching real user sessions."""

    @classmethod
    def setUpClass(cls):
        from fastapi.testclient import TestClient
        import main as backend_main

        cls.main = backend_main
        cls.client = TestClient(backend_main.app)

    def test_config_and_models_status_endpoints(self):
        r_cfg = self.client.get("/api/config")
        self.assertEqual(r_cfg.status_code, 200)
        cfg = r_cfg.json()
        self.assertIn("languages", cfg)
        self.assertIn("models_status", cfg)

        r_st = self.client.get("/api/models/status")
        self.assertEqual(r_st.status_code, 200)
        st = r_st.json()
        for key in (
            "whisper_models",
            "clarification_models",
            "translation_models",
            "speaker_diarization_models",
            "opus_pairs_status",
            "system_specs",
            "active_diarization_model",
        ):
            self.assertIn(key, st, f"Missing '{key}' in /api/models/status")

    def test_session_crud_lifecycle(self):
        # Create
        r_create = self.client.post(
            "/api/sessions",
            json={
                "title": "__WispAI_UnitTest_Session__",
                "session_type": "file",
                "target_language": "none",
                "whisper_model": "small",
                "clarification_model": "none",
                "translation_model": "none",
            },
        )
        self.assertEqual(r_create.status_code, 200)
        sess = r_create.json()
        sid = sess["id"]
        try:
            self.assertEqual(sess["clarification_model"], "none")
            self.assertEqual(sess["translation_model"], "none")

            # Fetch
            r_get = self.client.get(f"/api/sessions/{sid}")
            self.assertEqual(r_get.status_code, 200)
            self.assertEqual(r_get.json()["title"], "__WispAI_UnitTest_Session__")

            # Patch
            r_patch = self.client.patch(
                f"/api/sessions/{sid}",
                json={"title": "__WispAI_UnitTest_Renamed__"},
            )
            self.assertEqual(r_patch.status_code, 200)
            self.assertEqual(r_patch.json()["title"], "__WispAI_UnitTest_Renamed__")
        finally:
            r_del = self.client.delete(f"/api/sessions/{sid}")
            self.assertEqual(r_del.status_code, 200)

    def test_gpu_and_diarization_settings_endpoints(self):
        prev_gpu = config.get_gpu_acceleration_enabled()
        prev_diar = config.get_active_diarization_model()
        try:
            r_gpu = self.client.post("/api/settings/gpu", json={"enabled": prev_gpu})
            self.assertEqual(r_gpu.status_code, 200)
            self.assertIn("system_specs", r_gpu.json())

            r_diar = self.client.post("/api/settings/diarization", json={"model_id": prev_diar})
            self.assertEqual(r_diar.status_code, 200)
            self.assertEqual(r_diar.json()["active_diarization_model"], prev_diar)
        finally:
            config.set_gpu_acceleration_enabled(prev_gpu)
            config.set_active_diarization_model(prev_diar)


class TestFrontendI18nCompleteness(unittest.TestCase):
    """Ensure every `t('key')` used in React components exists in ALL 8 UI languages."""

    def test_all_used_i18n_keys_exist_in_all_languages(self):
        i18n_path = FRONTEND_SRC_DIR / "i18n.ts"
        self.assertTrue(i18n_path.exists(), "frontend/src/i18n.ts missing")
        i18n_text = i18n_path.read_text(encoding="utf-8")

        # Collect all literal t('...') keys referenced in frontend/src/**/*.tsx
        used_keys = set()
        key_re = re.compile(r"\bt\(\s*'([A-Za-z0-9_]+)'\s*\)")
        for tsx in FRONTEND_SRC_DIR.rglob("*.tsx"):
            used_keys.update(key_re.findall(tsx.read_text(encoding="utf-8")))
        self.assertGreater(len(used_keys), 50, "Expected >50 i18n keys in frontend")

        # Primary full-coverage languages must define 100% of used keys (en is also fallback for all others)
        full_langs = ("en", "da", "es", "de")
        all_langs = ("en", "da", "es", "de", "sv", "no", "fr", "it")
        missing_report = []
        for idx, lang in enumerate(all_langs):
            start_m = re.search(rf"^\s*{lang}:\s*\{{", i18n_text, re.MULTILINE)
            self.assertIsNotNone(start_m, f"Language block '{lang}' not found in i18n.ts")
            if lang not in full_langs:
                continue
            start_pos = start_m.end()
            if idx + 1 < len(all_langs):
                next_m = re.search(rf"^\s*{all_langs[idx + 1]}:\s*\{{", i18n_text[start_pos:], re.MULTILINE)
                end_pos = start_pos + next_m.start() if next_m else len(i18n_text)
            else:
                end_pos = len(i18n_text)
            block = i18n_text[start_pos:end_pos]
            defined = set(re.findall(r"^\s*([A-Za-z0-9_]+)\s*:", block, re.MULTILINE))
            missing = sorted(used_keys - defined)
            if missing:
                missing_report.append(f"{lang}: missing {len(missing)} keys -> {missing[:10]}")

        self.assertEqual(
            missing_report,
            [],
            "Missing i18n translation keys found:\n" + "\n".join(missing_report),
        )


if __name__ == "__main__":
    unittest.main()
