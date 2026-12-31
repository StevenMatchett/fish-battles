# Voices

The narrator, Odile Carrel and Sergeant Roe are synthetic. Nobody was recorded or imitated: each is a blend of stock voices of
[Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) by hexgrad, released under the Apache License 2.0. The words are from
`shared/story.js`; `voice/make_voice.py` speaks them, adds the telephone, the water in the line and the room, and writes
`client/public/snd/voice` and `client/src/voice_lines.js`. Run it again after changing any words.

What it needs, all from npm: `kokoro-q8-shards` 1.0.0 (the weights in six parts; joined, sha256
`fbae9257e1e05ffc727e951ef9b9c98418e6d79f1c9b6b13bd59f5c9028a1478`), `kokoro-js` (the voices) and `phonemizer` (espeak, only used to make the recordings, not shipped).
