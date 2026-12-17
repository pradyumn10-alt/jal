# Valen-Team/open-skydive

The Apache-2.0 text in `LICENSE` is the license of
https://github.com/Valen-Team/open-skydive (copyright Valen-Team and contributors).

Jal does not bundle that application. The pieces adapted into Jal, and rewritten
here, are:

- Screen capture that speeds up while the picture is changing and slows when it is still.
- Optional always-on microphone using the same sherpa-onnx streaming Zipformer model,
  on the CPU, with partial transcripts.
- Spoken stop, pause, and a stable partial that can start or correct a task.
- Overlay marks for a label, an ellipse, an arrow, and a path, which do not click.

Jal does not use Open Skydive's per-click approval or its hosted decision service.
Screenshots stay on this computer unless the person has chosen a cloud model.
