# NapasKentongan
Breathing game + accessibility controller: your breath strikes a kentongan
(Indonesian slit drum). Built for Presage SmartSpectra DEV Challenge Round Two.
Categories: Best Game / Best Accessibility or Wellbeing.

## Run
Node 20+. Free API key (no card): https://physiology.presagetech.com/auth/register
`cp .env.example .env` paste key + FACE_CLIP path, `npm install`, `npm start`, open localhost:4180, press consent.
Qualified demo: `npm run demo` -> demo-result.json + demo.mp4 + screenshot.png (real SDK numbers only; fails if no readings).
Live signal via `@smartspectra/node-sdk` `useFile()` (face clip) / camera.
Without key: no signal shown — never mock-as-live.

## Consent & data
Explicit consent gate before camera/file. Frames measured by SmartSpectra SDK;
app stores nothing, no medical claims, wellness only.

## Demo clip attribution
The qualified demo clip is derived from the MCD-rPPG dataset
(kyegorov/mcd_rppg on Hugging Face, file `video/1181_IriunWebcam_before.avi`),
licensed CC BY 4.0. Egorov, K. et al. (2025). "Gaze into the Heart: A
Multi-View Video Dataset for rPPG and Health Biomarkers Estimation."
ACM Multimedia 2025. DOI: 10.1145/3746027.3758255.
Participants signed consent forms for the study and data processing.
The clip is fetched at demo time and is not redistributed in this repo.

## Tests
`npm test` — game logic + extractor 4/4. Live-signal proof requires key + face clip (see article).
