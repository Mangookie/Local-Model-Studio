# Model storage and automatic routing

[Русский](MODEL-LAYOUT.md) | English

Each category is under `local-ai/models/`. A private .studio-category.json index lists models by category and is refreshed when the catalog changes. Git contains only category placeholders and reviewed documentation/configuration, never downloaded weights, tokenizers, local indexes, caches, personal data or secrets.

| Category | Supported purpose and integration |
| --- | --- |
| `language/` | General GGUF LLM sources, explicitly imported into Ollama |
| `code/` | Coding GGUF sources, imported into Ollama |
| `vision/` | Compatible vision GGUF sources; `clip_vision/` for ComfyUI |
| `embedding/` | GGUF embedding sources imported into Ollama; current semantic search uses Qwen3 Embedding 0.6B |
| `speech-recognition/` | Faster Whisper packages `whisper-base/` and `whisper-small/` |
| `speech-synthesis/` | Verified supported Silero packages, e.g. silero-*.pt; pinned Chatterbox ONNX in chatterbox/; Windows voices are system resources |
| `image-generation/` | ComfyUI checkpoints, loras, vae, diffusion_models, text_encoders, clip, controlnet, embeddings; verified SD 1.5 ONNX package |
| `image-recognition/` | OCR artifacts only when an appropriate adapter supports them; active Windows OCR remains engine-managed |
| `image-enhancement/` | ComfyUI upscale_models; bundled Real-ESRGAN NCNN weights stay with the runtime |
| `video-generation/` | AnimateDiff animatediff_models and animatediff_motion_lora, plus compatible SD 1.5 base checkpoint |
| `video-enhancement/` | ComfyUI frame_interpolation for supported workflows; bundled RIFE models stay with the engine |

The shared `ollama/` content-addressed store is intentionally kept intact. Multiple models can share blobs. Studio classifies registered engines by purpose and verified capabilities without making duplicate copies. Runtimes and bundled artifacts remain in `local-ai/tools/`. Use Models → Add local model for imported Ollama models or compatible SD 1.5 checkpoints. An arbitrary file in a category is not automatically executed: a supported loader, validated format, registration and adequate memory are necessary.

### User voice profiles (Chatterbox)

Optional Chatterbox Multilingual ONNX (CPU) synthesizes Russian or English speech conditioned on a short audio reference, without training new weights. On the host with an existing Studio installation, run from the project root:

```powershell
pwsh -NoProfile -File ./scripts/install/Install-VoiceCloning.ps1
pwsh -NoProfile -File ./scripts/install/Install-VoiceCloning.ps1 -VerifyOnly
```

The first command downloads approximately 1.26 GB of pinned model assets and sources with SHA-256 verification; the second checks existing files without downloading. Internet is required for initial installation, then inference is local when compatible dependencies are available.

- `local-ai/models/speech-synthesis/chatterbox/` — downloaded ONNX models and data from pinned revisions.
- `local-ai/tools/chatterbox/` — local engine components.
- `data/custom-voices/` — encrypted originals and selected reference segments (up to 12 seconds), plus user profile metadata. References are not model weights; do not place them in the models directory or commit any of these runtime directories to Git.

[Create a custom voice and assign it to a character](USER-GUIDE.en.md).

## Routing

Choose Automatic in the new chat or agent model selector. Existing manual choices remain manual. The policy checks task type, availability, capabilities, RAM and complexity before selecting a candidate. Narrow stand-alone greetings or transformations may use Qwen 0.8B or Coder 1.5B; contextual, mathematical, complex coding and detailed visual requests do not get downgraded just because the prompt is short. Comparable measured engine latency is used only when enough completed samples exist. Speed is not a guarantee of identical quality.

Voice calls automatically use verified Faster Whisper Base INT8 for short utterances, with Small fallback for complex, long or uncertain utterances. The ordinary file transcription engine remains Small; model weights are not kept resident together. Image and video operations preserve requested dimensions, style and quality and use compatible specialized engines; OCR and detailed vision have separate paths. Speech synthesis respects the chosen voice and Windows security policy. Spoken formulas are normalized without changing stored messages.

## Migrating an older installation

Stop Studio and ComfyUI, then preview `./scripts/maintenance/Migrate-ModelFolders.ps1 -Preview` in PowerShell. Run the same script without Preview to move only known artifacts, on the same volume, verifying paths and file size/count; conflicting existing files are not overwritten. Failures roll back the moves this invocation made. Legacy paths remain readable. ComfyUI loads the additional category paths from `local-ai/config/studio-extra-model-paths.yaml`. Do not split or manually relocate the shared Ollama blob store. Confirm installed models in the Studio catalog after launch.
