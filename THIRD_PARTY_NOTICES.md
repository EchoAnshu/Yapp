# Third-party notices

Yapp's own source code is released under the MIT License (see `LICENSE`).

Yapp runs on and downloads the following third-party components. They are not
part of this repository and keep their own licenses.

- **Electron** - MIT License - https://github.com/electron/electron
- **whisper.cpp** (`whisper-cli.exe` and its DLLs) - MIT License - https://github.com/ggml-org/whisper.cpp
- **OpenBLAS** (bundled with whisper.cpp BLAS builds) - BSD 3-Clause License - https://github.com/OpenMathLib/OpenBLAS
- **Whisper models** (ggml `.bin` weights) - MIT License (OpenAI Whisper weights) - https://huggingface.co/ggerganov/whisper.cpp

`npm run setup` downloads whisper.cpp and a model into `%USERPROFILE%\whisper`
by default (outside the repository). Their licenses apply to those components
only.
