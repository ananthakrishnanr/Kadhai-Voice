<div align="center">

# 📖 Reading Check

**An early reading screening and adaptive reading aid for children aged 8–10 in India**

[![Live Demo](https://img.shields.io/badge/▶_Live_Demo-kadhaivoice-2f6b4f?style=for-the-badge)](https://kadhaivoice.netlify.app/)

![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-646CFF?logo=vite&logoColor=white)
![Tailwind](https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?logo=tailwindcss&logoColor=white)
![Express](https://img.shields.io/badge/Express-4-000000?logo=express)

</div>

> [!IMPORTANT]
> **Not a diagnosis.** Reading Check does not say whether a child has dyslexia. Its cut-offs are placeholders and are not clinically validated.

## 🧭 How it works

```mermaid
flowchart LR
    A([Start + consent]) --> B[📖 Timed passage]
    B --> C[🎨 Rapid naming]
    C --> D[✏️ Spelling]
    D --> E[📊 Report]
    E --> F([📚 Adaptive Reader])
```

### Passage scoring

```mermaid
flowchart TD
    R[🎙️ Child reads aloud] --> W[Transcription service<br/>words]
    R --> P[In-browser phoneme model<br/>sounds]
    W --> M{Do both agree?}
    P --> M
    M -- Both match --> OK[✅ Correct]
    M -- Both miss --> ER[❌ Error]
    M -- Disagree --> NS[❓ Not sure]
```

## ✨ Features

- **Timed passage:** read-aloud scoring using a transcription service and an in-browser phoneme model.
- **Rapid naming:** a timed 4×5 colour grid (red, blue, black, white).
- **Spelling:** listen to a word and type it.
- **Report:** a per-task breakdown with one of three results: *no concern observed*, *monitor* or *consider a specialist assessment*. No overall result is given if the data is unreliable.
- **Adaptive Reader:** read-aloud with highlighting, syllable splitting, speed and spacing controls, and a comic view.
- **Test Page:** check the app for missed errors and false flags.

## 🛠️ Tech stack

| Part | Tools |
|---|---|
| Frontend | React 19, TypeScript, Vite, Tailwind CSS 4, lucide-react |
| Backend | Node.js, Express 4, dotenv |
| Phoneme model | Transformers.js with `robg/speako-phoneme-recognizer` (q8, WebAssembly) |
| Speech to text | Gemini, Groq Whisper, Sarvam |
| Text to speech | Gemini, Groq Orpheus, browser voice, Sarvam |

## 🚀 Run locally

You need Node.js (a current LTS release) and API keys for the services you want to use.

```bash
git clone <your-repo-url>
cd <repo-folder>
npm install
```

Create a `.env` file in the project root:

```env
GEMINI_API_KEY=your_key
GROQ_API_KEY=your_key
SARVAM_API_KEY=your_key
```

Then start the app:

```bash
npm run dev
```

The phoneme model is about 355 MB and downloads in the browser on first use. Allow microphone access when asked.

## 🔒 Privacy

- The phoneme check runs in the browser.
- Recordings are also sent to Google, Groq or Sarvam for transcription.
- Text read aloud may be sent to these services to create speech.
- The app is designed not to save recordings. Each provider's own data policy still applies.
- Get a parent's or guardian's consent before recording a child.

## ⚠️ Limitations

- Not tested or validated for clinical use.
- Speech recognition can miss reading errors or flag correct words, especially with children's voices and varied accents.
- Different transcription services can score the same reading differently.
- It does not test sounding out unfamiliar words.
- Free API tiers have tight rate limits.
