# Third-party notices

Yapp's own source code is released under the MIT License (see `LICENSE`).

Yapp uses the following third-party components and services. They are not part
of this repository and keep their own licenses or terms.

- **Electron** (includes Chromium and Node.js) - MIT License - https://github.com/electron/electron
- **whisper.cpp** (`whisper-cli.exe`, `whisper-server.exe`, and their DLLs) - MIT License - https://github.com/ggml-org/whisper.cpp. Optional: downloaded into the user's Yapp data folder only when the user requests offline transcription.
- **OpenBLAS** (bundled with whisper.cpp BLAS builds) - BSD 3-Clause License - https://github.com/OpenMathLib/OpenBLAS. Provided only with the optional whisper.cpp download.
- **Whisper models** (`ggml-*.bin` weights) - MIT License (OpenAI Whisper weights) - https://huggingface.co/ggerganov/whisper.cpp. Optional: downloaded into the user's Yapp data folder only when the user requests a model. Model sizes are shown in the app before download.
- **Groq API** - optional cloud service - https://console.groq.com. Yapp sends audio or text only when the user dictates with Groq cloud selected, uses AI rewriting or Hinglish-to-English conversion, or invokes AI command mode. Groq's terms and privacy policy apply to that processing.

The packaged Yapp installer and portable build do not bundle whisper.cpp, OpenBLAS, or Whisper model weights. They are separate optional downloads initiated by the user.
