"use client";

import { useState, useRef, useEffect } from "react";
import { FFmpeg } from "@ffmpeg/ffmpeg";
import { fetchFile, toBlobURL } from "@ffmpeg/util";

const ICONS = {
  upload: "M12 16V4m0 0L7 9m5-5l5 5M5 20h14",
  swap: "M7 7h11m0 0l-3-3m3 3l-3 3M17 17H6m0 0l3-3m-3 3l3 3",
  bolt: "M13 3L5 14h6l-1 7 8-11h-6l1-7z",
  sliders: "M4 7h9m4 0h3M4 17h3m4 0h9M13 5v4m-6 6v4",
  wave: "M4 10v4m4-7v10m4-13v16m4-13v10m4-7v4",
  hash: "M9 4L7 20M17 4l-2 16M4 9h16M3 15h16",
  check: "M5 12.5l4.5 4.5L19 7.5",
  refresh: "M4 12a8 8 0 0114-5.3M20 4v4h-4M20 12a8 8 0 01-14 5.3M4 20v-4h4",
};

function Icon({ name, className = "w-4 h-4" }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d={ICONS[name]} />
    </svg>
  );
}

function Switch({ checked, onChange, label }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={onChange}
      className="relative h-7 w-12 shrink-0 rounded-full transition-colors duration-200 cursor-pointer"
      style={{ background: checked ? "var(--accent)" : "var(--s3)" }}
    >
      <span
        className="absolute left-1 top-1 h-5 w-5 rounded-full bg-white shadow-md transition-transform duration-200"
        style={{ transform: checked ? "translateX(20px)" : "translateX(0)" }}
      />
    </button>
  );
}

function Row({ title, hint, checked, onChange }) {
  return (
    <div className="flex items-center justify-between gap-4 py-2.5">
      <div className="min-w-0">
        <div className="text-[13.5px] font-bold">{title}</div>
        {hint && (
          <div className="text-[12px] mt-0.5" style={{ color: "var(--mu)" }}>
            {hint}
          </div>
        )}
      </div>
      <Switch checked={checked} onChange={onChange} label={title} />
    </div>
  );
}

function Chip({ active, onClick, disabled, className = "", children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={active}
      className={`inline-flex items-center justify-center gap-1.5 rounded-full px-4 py-2.5 text-[13px] font-bold transition active:scale-[0.96] cursor-pointer disabled:opacity-50 ${className}`}
      style={{
        background: active ? "var(--soft)" : "var(--s2)",
        color: active ? "var(--accent)" : "var(--mu)",
      }}
    >
      {children}
    </button>
  );
}

const LOG_STEPS = [
  "Dosya bilgileri temizleniyor",
  "Kodlayıcı imzası siliniyor",
  "Video yeniden kodlanıyor",
  "Kareler yenileniyor",
  "Ses ayarlanıyor",
  "Ritim eşleniyor",
];

const HASHTAG_PACKS = {
  futbol: {
    label: "Futbol",
    tags: "#futboledit #keşfet #football #edit #tiktokfutbol #fyp #viral #skills #gol #içeriküretici",
  },
  araba: {
    label: "Araba",
    tags: "#arabaedit #bmw #caredit #keşfet #phonk #nightdrive #fyp #drift #modifiye #viral",
  },
  edit: {
    label: "Edit / CapCut",
    tags: "#capcutedit #edit #keşfet #tiktokizlenme #alightmotion #fyp #viral #edits #keşfetteyiz",
  },
  genel: {
    label: "Genel keşfet",
    tags: "#keşfet #keşfetteyiz #fyp #viral #tiktok #reels #shorts #trending #içeriküretici",
  },
};

export default function Home() {
  const [videoFile, setVideoFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState(null);
  const [mode, setMode] = useState("medium");
  const [flipHorizontal, setFlipHorizontal] = useState(false);
  const [smoothFps, setSmoothFps] = useState(false);

  // Apple Dock & Glassmorphism Bölmə State-ləri
  const [activeDrawer, setActiveDrawer] = useState(null); // "filters" | "audio" | "tags" | null
  const [colorPreset, setColorPreset] = useState("none"); // "none" | "hdr" | "moody" | "cinema"
  const [blurBg916, setBlurBg916] = useState(false);
  const [beatSync, setBeatSync] = useState(false);
  const [bassBoost, setBassBoost] = useState(false);
  const [audioDenoise, setAudioDenoise] = useState(false);
  const [speedMultiplier, setSpeedMultiplier] = useState(1); // 0.85 | 1 | 1.15
  const [tagCategory, setTagCategory] = useState("futbol");
  const [copiedTag, setCopiedTag] = useState(false);

  const [status, setStatus] = useState("idle");
  const [progress, setProgress] = useState(0);
  const [logIndex, setLogIndex] = useState(0);
  const [outputUrl, setOutputUrl] = useState(null);
  const [outputFilename, setOutputFilename] = useState("VID_output.mp4");
  const [outputSizeMB, setOutputSizeMB] = useState(null);
  const [errorMsg, setErrorMsg] = useState("");
  const [sliderPos, setSliderPos] = useState(50);

  const ffmpegRef = useRef(null);
  const beforeVideoRef = useRef(null);
  const afterVideoRef = useRef(null);

  const isMax = mode === "max";

  const hasActiveFilters = colorPreset !== "none" || blurBg916;
  const hasActiveAudio =
    beatSync || bassBoost || audioDenoise || speedMultiplier !== 1;

  useEffect(() => {
    if (status !== "processing") return;
    const timer = setInterval(() => {
      setLogIndex((prev) => (prev + 1) % LOG_STEPS.length);
    }, 750);
    return () => clearInterval(timer);
  }, [status]);

  // Videodakı bass / kick zərbələrini (Beat Drop) tapan funksiya
  const detectAudioBeats = async (file) => {
    try {
      const arrayBuffer = await file.arrayBuffer();
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      const audioCtx = new AudioCtx();
      const audioBuffer = await audioCtx.decodeAudioData(arrayBuffer);

      const offlineCtx = new OfflineAudioContext(
        1,
        audioBuffer.length,
        audioBuffer.sampleRate
      );
      const source = offlineCtx.createBufferSource();
      source.buffer = audioBuffer;

      const filter = offlineCtx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = 140; // Yalnız 140 Hz altı bass zərbələri

      source.connect(filter);
      filter.connect(offlineCtx.destination);
      source.start(0);

      const filteredBuffer = await offlineCtx.startRendering();
      const data = filteredBuffer.getChannelData(0);
      const sampleRate = filteredBuffer.sampleRate;

      const windowSize = Math.floor(sampleRate * 0.05);
      const energies = [];
      for (let i = 0; i < data.length; i += windowSize) {
        let sum = 0;
        for (let j = 0; j < windowSize && i + j < data.length; j++) {
          sum += data[i + j] * data[i + j];
        }
        energies.push(Math.sqrt(sum / windowSize));
      }

      const avgEnergy =
        energies.reduce((a, b) => a + b, 0) / (energies.length || 1);
      const threshold = avgEnergy * 1.42; // Daha çox bass zərbəsi tutur

      const beatTimes = [];
      let lastBeat = -0.4;

      energies.forEach((energy, idx) => {
        const timeSec = idx * 0.05;
        if (
          energy > threshold &&
          timeSec - lastBeat >= 0.30 &&
          beatTimes.length < 36
        ) {
          beatTimes.push(Number(timeSec.toFixed(2)));
          lastBeat = timeSec;
        }
      });

      await audioCtx.close();
      return beatTimes;
    } catch (e) {
      console.warn("Beat analizi atlandı:", e);
      return [];
    }
  };

  const toggleDrawer = (drawerName) => {
    setActiveDrawer((prev) => (prev === drawerName ? null : drawerName));
  };

  const handleCopyTags = () => {
    navigator.clipboard.writeText(HASHTAG_PACKS[tagCategory].tags);
    setCopiedTag(true);
    setTimeout(() => setCopiedTag(false), 1800);
  };

  const handleFileChange = (file) => {
    if (!file) return;
    setVideoFile(file);
    setOutputUrl(null);
    setOutputSizeMB(null);
    setProgress(0);
    setStatus("idle");
    setErrorMsg("");
    setSliderPos(50);

    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
  };

  const loadFFmpeg = async () => {
    if (ffmpegRef.current) return ffmpegRef.current;

    setStatus("loading-ffmpeg");
    const ffmpeg = new FFmpeg();

    ffmpeg.on("progress", ({ progress }) => {
      const pct = Math.min(99, Math.max(2, Math.round(progress * 100)));
      setProgress(pct);
    });

    const baseURL = "https://unpkg.com/@ffmpeg/core@0.12.6/dist/umd";
    await ffmpeg.load({
      coreURL: await toBlobURL(`${baseURL}/ffmpeg-core.js`, "text/javascript"),
      wasmURL: await toBlobURL(`${baseURL}/ffmpeg-core.wasm`, "application/wasm"),
    });

    ffmpegRef.current = ffmpeg;
    return ffmpeg;
  };

  const handleProcess = async () => {
    if (!videoFile) return;

    try {
      setErrorMsg("");
      setOutputUrl(null);
      setActiveDrawer(null);
      setProgress(1);

      const ffmpeg = await loadFFmpeg();
      setStatus("processing");

      const inputName = "input.mp4";
      const outputName = "revibe_output.mp4";

      await ffmpeg.writeFile(inputName, await fetchFile(videoFile));

      let detectedBeats = [];
      if (beatSync) {
        detectedBeats = await detectAudioBeats(videoFile);
      }

      const jitter = (Math.random() * 0.006 - 0.003).toFixed(4);

      let vfParts = [];
      let afParts = [];
      let basePts = 0.98;

      if (mode === "light") {
        const c = (1.02 + Number(jitter)).toFixed(3);
        basePts = 0.99;
        vfParts.push(
          `crop=iw*0.98:ih*0.98,scale=iw:ih,eq=contrast=${c}:saturation=1.03`
        );
        afParts.push(`atempo=${(1.01 * speedMultiplier).toFixed(4)}`);
      } else if (mode === "medium") {
        const c = (1.04 + Number(jitter)).toFixed(3);
        basePts = 0.98;
        vfParts.push(
          `crop=iw*0.96:ih*0.96,scale=iw:ih,eq=contrast=${c}:brightness=0.01:saturation=1.06`
        );
        afParts.push(
          `asetrate=44100*1.015,aresample=44100,atempo=${(
            1.005 * speedMultiplier
          ).toFixed(4)}`
        );
      } else if (mode === "deep") {
        const c = (1.06 + Number(jitter)).toFixed(3);
        basePts = 0.97;
        vfParts.push(
          `crop=iw*0.94:ih*0.94,scale=iw:ih,eq=contrast=${c}:brightness=0.015:saturation=1.08,noise=alls=2:allf=t`
        );
        afParts.push(
          `asetrate=44100*1.025,aresample=44100,atempo=${(
            1.005 * speedMultiplier
          ).toFixed(4)}`
        );
      } else {
        const c = (1.11 + Number(jitter)).toFixed(3);
        basePts = 0.96;
        vfParts.push(
          "rotate=0.008:ow=rotw(0.008):oh=roth(0.008)",
          "crop=iw*0.91:ih*0.91:(iw-ow)/2+sin(t*1.5)*2:(ih-oh)/2+cos(t*1.5)*2",
          "scale=iw:ih",
          "unsharp=5:5:0.7:5:5:0.0",
          "hue=h=4:s=1.15",
          `eq=contrast=${c}:brightness=0.02:gamma=1.03`,
          "vignette=PI/6",
          "noise=alls=3:allf=t"
        );
        afParts.push(
          `asetrate=44100*1.035,aresample=44100,atempo=${(
            1.006 * speedMultiplier
          ).toFixed(4)}`
        );
      }

      // Ekstra Rəng Paketləri
      if (colorPreset === "hdr") {
        vfParts.push(
          "eq=contrast=1.14:saturation=1.24:brightness=0.01,unsharp=5:5:0.75:5:5:0.0"
        );
      } else if (colorPreset === "moody") {
        vfParts.push(
          "colorbalance=bs=0.05:bm=0.03:bh=0.02,eq=contrast=1.16:brightness=-0.02:saturation=0.94"
        );
      } else if (colorPreset === "cinema") {
        vfParts.push(
          "colorbalance=rs=0.06:gs=0.02:bs=-0.03,eq=contrast=1.08:saturation=1.08"
        );
      }

      // Sürət tənzimləməsi
      const finalPts = (basePts / speedMultiplier).toFixed(4);
      vfParts.push(`setpts=${finalPts}*PTS`);

      if (flipHorizontal) {
        vfParts.push("hflip");
      }

      if (smoothFps) {
        vfParts.push(
          "fps=60",
          "scale='min(1080,iw)':-2:flags=lanczos",
          "unsharp=5:5:0.45:5:5:0.0"
        );
      }

     // Beat-Sync Auto Edit (Güclü Flash + Sərt Zoom Punch + Shake)
      if (beatSync && detectedBeats.length > 0) {
        const beatWindow = 0.16; // Effektin davametmə müddəti (saniyə)

        // Zərbə anında 1-dən 0-a doğru azalan zərbə əmsalı (sönmə effekti üçün)
        const decayExpr = detectedBeats
          .map((t) => {
            const adjT = Number((t * finalPts).toFixed(2));
            return `if(between(t,${adjT},${(adjT + beatWindow).toFixed(2)}), 1-(t-${adjT})/${beatWindow}, 0)`;
          })
          .join("+");

        const activeBeatExpr = detectedBeats
          .map((t) => {
            const adjT = Number((t * finalPts).toFixed(2));
            return `between(t,${adjT},${(adjT + beatWindow).toFixed(2)})`;
          })
          .join("+");

        vfParts.push(
          // 1. Gözqamaşdıran Flash + Kontrast + Doyğunluq sıçrayışı (0.42 → 0-a sönür)
          `eq=brightness='min(0.45,(${decayExpr})*0.42)':contrast='1+min(0.35,(${decayExpr})*0.32)':saturation='1+min(0.3,(${decayExpr})*0.25)'`,
          // 2. Sərt Zoom Punch (16% yaxınlaşma) + 24px Kamera Titrəməsi (Shake)
          `crop=w='if(${activeBeatExpr},iw*0.84,iw)':h='if(${activeBeatExpr},ih*0.84,ih)':x='if(${activeBeatExpr},(iw-ow)/2+sin(t*95)*24,0)':y='if(${activeBeatExpr},(ih-oh)/2+cos(t*95)*24,0)'`,
          `scale=trunc(iw/2)*2:trunc(ih/2)*2:eval=frame`
        );
      }

      // 9:16 Blur Arka Plan (TikTok / Reels Auto-Fit)
      if (blurBg916) {
        vfParts.push(
          "split[bg][fg];[bg]scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,boxblur=20:5[bgb];[fg]scale=1080:1920:force_original_aspect_ratio=decrease[fgb];[bgb][fgb]overlay=(W-w)/2:(H-h)/2,setsar=1"
        );
      }

      // Ekstra Səs Effektləri
      if (bassBoost) {
        afParts.push(
          "equalizer=f=55:width_type=o:width=1.2:g=11",
          "equalizer=f=110:width_type=o:width=1.0:g=6",
          "alimiter=limit=0.95"
        );
      }
      if (audioDenoise) {
        afParts.push("afftdn=nf=-25");
      }

      const execArgs = [
        "-i",
        inputName,
        "-map_metadata",
        "-1",
        "-fflags",
        "+bitexact",
        "-flags:v",
        "+bitexact",
        "-flags:a",
        "+bitexact",
        "-vf",
        vfParts.join(","),
        "-af",
        afParts.join(","),
        "-c:v",
        "libx264",
        "-preset",
        "ultrafast",
        "-pix_fmt",
        "yuv420p",
      ];

      if (smoothFps) {
        execArgs.push(
          "-vsync",
          "cfr",
          "-r",
          "60",
          "-b:v",
          "8M",
          "-maxrate",
          "10M",
          "-bufsize",
          "16M"
        );
      } else {
        execArgs.push("-crf", "23");
      }

      execArgs.push("-c:a", "aac", "-b:a", "128k", outputName);

      await ffmpeg.exec(execArgs);

      const data = await ffmpeg.readFile(outputName);
      const blob = new Blob([data.buffer], { type: "video/mp4" });
      const url = URL.createObjectURL(blob);

      const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, "");
      const randId = Math.floor(100000 + Math.random() * 900000);
      setOutputFilename(`VID_${dateStr}_${randId}.mp4`);

      setProgress(100);
      setOutputSizeMB((blob.size / (1024 * 1024)).toFixed(2));
      setOutputUrl(url);
      setStatus("done");
    } catch (err) {
      console.error(err);
      setErrorMsg(
        "İşlem sırasında hata oluştu. Farklı bir .mp4 dosyası deneyin."
      );
      setStatus("error");
    }
  };

  const syncPlayPause = () => {
    const b = beforeVideoRef.current;
    const a = afterVideoRef.current;
    if (!b || !a) return;
    if (a.paused) {
      b.currentTime = a.currentTime;
      a.play();
      b.play();
    } else {
      a.pause();
      b.pause();
    }
  };

  const isWorking = status === "loading-ffmpeg" || status === "processing";

  const levels = [
    { id: "light", title: "Hafif", desc: "Doğal" },
    { id: "medium", title: "Orta", desc: "Önerilen" },
    { id: "deep", title: "Güçlü", desc: "Yüksek" },
    { id: "max", title: "MAX", desc: "Ekstrem" },
  ];
  const levelIdx = levels.findIndex((l) => l.id === mode);
  const canStart = !!videoFile && !isWorking;
  const muted = { color: "var(--mu)" };

  const theme = {
    "--bg": "#16151c",
    "--s1": "#1f1d29",
    "--s2": "#2a2736",
    "--s3": "#383349",
    "--tx": "#f2eef8",
    "--mu": "#a59fb8",
    "--accent-ink": "#1b1626",
    "--accent": isMax ? "#ff8fa8" : "#b9a8ff",
    "--soft": isMax ? "rgba(255,143,168,.16)" : "rgba(185,168,255,.16)",
    background: "var(--bg)",
    color: "var(--tx)",
  };

  const tabs = [
    { id: "filters", label: "Görüntü", icon: "sliders", on: hasActiveFilters },
    { id: "audio", label: "Ses ve hız", icon: "wave", on: hasActiveAudio },
    { id: "tags", label: "Etiketler", icon: "hash", on: false },
  ];

  return (
    <main
      className="rv-root min-h-screen flex flex-col justify-between p-4 sm:p-6"
      style={theme}
    >
      <link
        rel="stylesheet"
        href="https://fonts.googleapis.com/css2?family=Nunito:wght@500;600;700;800&display=swap"
      />
      <style jsx global>{`
        .rv-root {
          font-family: "Nunito", system-ui, sans-serif;
        }
        .rv-in {
          animation: rvIn 0.22s ease-out;
        }
        @keyframes rvIn {
          from {
            opacity: 0;
            transform: translateY(6px);
          }
          to {
            opacity: 1;
            transform: none;
          }
        }
        .rv-root button:focus-visible,
        .rv-root a:focus-visible {
          outline: 2px solid var(--accent);
          outline-offset: 2px;
        }
        @media (prefers-reduced-motion: reduce) {
          .rv-in {
            animation: none;
          }
          .rv-root * {
            transition-duration: 0.01ms !important;
          }
        }
      `}</style>

      <header className="w-full max-w-md mx-auto flex items-center justify-between pt-1 pb-5">
        <div className="flex items-center gap-2.5">
          <svg viewBox="0 0 64 64" className="w-8 h-8" aria-hidden="true">
            <rect width="64" height="64" rx="20" style={{ fill: "var(--accent)" }} />
            <path
              d="M21 45V19h13.5c5.2 0 8.5 3 8.5 7.6 0 3.6-2.1 6.3-5.4 7.1L44 45h-6.6l-5.6-10.4H27V45h-6zm6-15h7c2.1 0 3.3-1.1 3.3-2.9 0-1.8-1.2-2.9-3.3-2.9h-7V30z"
              style={{ fill: "var(--accent-ink)" }}
            />
          </svg>
          <span className="text-[19px] font-extrabold tracking-tight">ReVibe</span>
        </div>
        <span
          className="text-[12px] font-semibold px-3 py-1.5 rounded-full"
          style={{ background: "var(--s1)", ...muted }}
        >
          Tarayıcıda işlenir
        </span>
      </header>

      <section
        className="w-full max-w-md mx-auto my-auto rounded-[32px] p-4 sm:p-5"
        style={{
          background: "var(--s1)",
          boxShadow: "0 24px 60px -28px rgba(0,0,0,.6)",
        }}
      >
        {/* Video alanı */}
        {!previewUrl ? (
          <label
            className="flex flex-col items-center justify-center h-52 rounded-3xl cursor-pointer transition active:scale-[0.99] mb-4"
            style={{ background: "var(--s2)" }}
          >
            <span
              className="grid place-items-center w-14 h-14 rounded-full mb-3"
              style={{ background: "var(--soft)", color: "var(--accent)" }}
            >
              <Icon name="upload" className="w-6 h-6" />
            </span>
            <span className="text-[15px] font-bold">Video seç</span>
            <span className="text-[12.5px] mt-1" style={muted}>
              Dosya cihazında kalır
            </span>
            <input
              type="file"
              accept="video/mp4,video/*"
              className="hidden"
              onChange={(e) => handleFileChange(e.target.files?.[0])}
            />
          </label>
        ) : (
          <div
            className="relative w-full h-64 sm:h-72 rounded-3xl overflow-hidden mb-4 grid place-items-center select-none"
            style={{ background: "#0f0e14" }}
          >
            {status === "done" && outputUrl ? (
              <div
                onClick={syncPlayPause}
                className="relative w-full h-full cursor-pointer"
                title="Oynat / Duraklat"
              >
                <video
                  ref={afterVideoRef}
                  src={outputUrl}
                  loop
                  playsInline
                  autoPlay
                  muted
                  className="absolute inset-0 w-full h-full object-contain"
                />
                <div
                  className="absolute inset-0 overflow-hidden"
                  style={{ clipPath: `inset(0 ${100 - sliderPos}% 0 0)` }}
                >
                  <video
                    ref={beforeVideoRef}
                    src={previewUrl}
                    loop
                    playsInline
                    autoPlay
                    muted
                    className="w-full h-full object-contain"
                  />
                </div>
                <div
                  className="absolute top-0 bottom-0 w-[3px] -translate-x-1/2 bg-white/90 pointer-events-none"
                  style={{ left: `${sliderPos}%` }}
                >
                  <span
                    className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 grid place-items-center w-9 h-9 rounded-full bg-white shadow-lg"
                    style={{ color: "var(--accent-ink)" }}
                  >
                    <Icon name="swap" className="w-4 h-4" />
                  </span>
                </div>
                <span
                  className="absolute top-3 left-3 px-3 py-1 rounded-full text-[12px] font-bold pointer-events-none backdrop-blur-md"
                  style={{ background: "rgba(22,21,28,.7)" }}
                >
                  Önce
                </span>
                <span
                  className="absolute top-3 right-3 px-3 py-1 rounded-full text-[12px] font-bold pointer-events-none"
                  style={{ background: "var(--accent)", color: "var(--accent-ink)" }}
                >
                  ReVibe
                </span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={sliderPos}
                  aria-label="Önce ve sonra karşılaştırma"
                  onClick={(e) => e.stopPropagation()}
                  onChange={(e) => setSliderPos(Number(e.target.value))}
                  className="absolute inset-0 w-full h-full opacity-0 cursor-ew-resize z-20"
                />
              </div>
            ) : (
              <>
                <video
                  src={previewUrl}
                  muted
                  playsInline
                  className={`w-full h-full object-contain transition-all duration-500 ${
                    isWorking
                      ? "opacity-30 blur-[3px]"
                      : flipHorizontal
                      ? "-scale-x-100"
                      : ""
                  }`}
                />

                {isWorking && (
                  <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 pointer-events-none">
                    <div className="relative w-20 h-20">
                      <svg viewBox="0 0 44 44" className="w-full h-full -rotate-90">
                        <circle
                          cx="22"
                          cy="22"
                          r="19"
                          fill="none"
                          strokeWidth="3.5"
                          stroke="rgba(255,255,255,.14)"
                        />
                        <circle
                          cx="22"
                          cy="22"
                          r="19"
                          fill="none"
                          strokeWidth="3.5"
                          strokeLinecap="round"
                          stroke="var(--accent)"
                          strokeDasharray="119.4"
                          strokeDashoffset={119.4 * (1 - progress / 100)}
                          style={{ transition: "stroke-dashoffset .3s ease" }}
                        />
                      </svg>
                      <span className="absolute inset-0 grid place-items-center text-[17px] font-extrabold tabular-nums">
                        {status === "loading-ffmpeg" ? "…" : `${progress}%`}
                      </span>
                    </div>
                    <span className="text-[13px] font-semibold">
                      {status === "loading-ffmpeg"
                        ? "Motor hazırlanıyor"
                        : LOG_STEPS[logIndex]}
                    </span>
                  </div>
                )}

                {!isWorking && (
                  <label
                    className="absolute top-3 right-3 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-[12.5px] font-bold cursor-pointer backdrop-blur-md transition active:scale-95"
                    style={{ background: "rgba(22,21,28,.7)" }}
                  >
                    <Icon name="refresh" className="w-3.5 h-3.5" />
                    Değiştir
                    <input
                      type="file"
                      accept="video/mp4,video/*"
                      className="hidden"
                      onChange={(e) => handleFileChange(e.target.files?.[0])}
                    />
                  </label>
                )}
              </>
            )}
          </div>
        )}

        {/* Seviye seçimi */}
        <div
          role="radiogroup"
          aria-label="Seviye"
          className="relative grid grid-cols-4 p-1 rounded-full mb-3"
          style={{ background: "var(--s2)" }}
        >
          <span
            aria-hidden="true"
            className="absolute top-1 bottom-1 left-1 rounded-full transition-all duration-300"
            style={{
              width: "calc((100% - 8px) / 4)",
              transform: `translateX(${levelIdx * 100}%)`,
              background: "var(--accent)",
              transitionTimingFunction: "cubic-bezier(.3,1.2,.5,1)",
            }}
          />
          {levels.map((item) => {
            const active = mode === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="radio"
                aria-checked={active}
                disabled={isWorking}
                onClick={() => setMode(item.id)}
                className="relative z-10 py-2 rounded-full text-center transition-colors cursor-pointer disabled:opacity-60"
                style={{ color: active ? "var(--accent-ink)" : "var(--mu)" }}
              >
                <div className="text-[13.5px] font-extrabold leading-tight">
                  {item.title}
                </div>
                <div className="text-[10.5px] font-semibold opacity-80">
                  {item.desc}
                </div>
              </button>
            );
          })}
        </div>

        {/* Hızlı seçenekler */}
        <div className="grid grid-cols-2 gap-2 mb-3">
          <Chip
            active={flipHorizontal}
            disabled={isWorking}
            onClick={() => setFlipHorizontal((v) => !v)}
          >
            <Icon name="swap" />
            Ayna
          </Chip>
          <Chip
            active={smoothFps}
            disabled={isWorking}
            onClick={() => setSmoothFps((v) => !v)}
          >
            <Icon name="bolt" />
            60 FPS
          </Chip>
        </div>

        {/* Ayar sekmeleri */}
        <div className="grid grid-cols-3 gap-2">
          {tabs.map((t) => {
            const open = activeDrawer === t.id;
            return (
              <button
                key={t.id}
                type="button"
                disabled={isWorking}
                onClick={() => toggleDrawer(t.id)}
                aria-expanded={open}
                className="relative inline-flex items-center justify-center gap-1.5 py-2.5 rounded-full text-[12.5px] font-bold transition active:scale-[0.97] cursor-pointer disabled:opacity-50"
                style={{
                  background: open ? "var(--s3)" : "var(--s2)",
                  color: open ? "var(--tx)" : "var(--mu)",
                }}
              >
                <Icon name={t.icon} />
                {t.label}
                {t.on && (
                  <span
                    className="absolute top-2 right-3 w-1.5 h-1.5 rounded-full"
                    style={{ background: "var(--accent)" }}
                  />
                )}
              </button>
            );
          })}
        </div>

        {/* Açılan panel */}
        {activeDrawer && !isWorking && (
          <div
            key={activeDrawer}
            className="rv-in mt-3 rounded-3xl p-4"
            style={{ background: "var(--s2)" }}
          >
            {activeDrawer === "filters" && (
              <div>
                <div className="text-[13px] font-bold mb-2.5">Renk paketi</div>
                <div className="flex flex-wrap gap-2">
                  {[
                    { id: "none", label: "Normal" },
                    { id: "hdr", label: "4K HDR" },
                    { id: "moody", label: "Dark" },
                    { id: "cinema", label: "Cinema" },
                  ].map((p) => (
                    <Chip
                      key={p.id}
                      active={colorPreset === p.id}
                      onClick={() => setColorPreset(p.id)}
                      className="!bg-[var(--s1)]"
                    >
                      {p.label}
                    </Chip>
                  ))}
                </div>
                <div className="mt-2">
                  <Row
                    title="9:16 bulanık arka plan"
                    hint="Yatay videoyu TikTok ve Reels boyutuna sığdırır"
                    checked={blurBg916}
                    onChange={() => setBlurBg916((v) => !v)}
                  />
                </div>
              </div>
            )}

            {activeDrawer === "audio" && (
              <div>
                <Row
                  title="Ritim eşleme"
                  hint="Bass vuruşlarında otomatik flaş atar"
                  checked={beatSync}
                  onChange={() => setBeatSync((v) => !v)}
                />
                <Row
                  title="Bass güçlendir"
                  checked={bassBoost}
                  onChange={() => setBassBoost((v) => !v)}
                />
                <Row
                  title="Gürültüyü sil"
                  checked={audioDenoise}
                  onChange={() => setAudioDenoise((v) => !v)}
                />
                <div className="text-[13px] font-bold mt-3 mb-2.5">Oynatma hızı</div>
                <div className="flex flex-wrap gap-2">
                  {[
                    { val: 0.85, label: "0.85x Yavaş" },
                    { val: 1, label: "1x Normal" },
                    { val: 1.15, label: "1.15x Hızlı" },
                  ].map((sp) => (
                    <Chip
                      key={sp.val}
                      active={speedMultiplier === sp.val}
                      onClick={() => setSpeedMultiplier(sp.val)}
                      className="!bg-[var(--s1)]"
                    >
                      {sp.label}
                    </Chip>
                  ))}
                </div>
              </div>
            )}

            {activeDrawer === "tags" && (
              <div>
                <div className="flex flex-wrap gap-2 mb-3">
                  {Object.entries(HASHTAG_PACKS).map(([key, item]) => (
                    <Chip
                      key={key}
                      active={tagCategory === key}
                      onClick={() => setTagCategory(key)}
                      className="!bg-[var(--s1)]"
                    >
                      {item.label}
                    </Chip>
                  ))}
                </div>
                <div
                  className="rounded-2xl p-3.5 text-[13px] leading-relaxed select-all"
                  style={{ background: "var(--s1)", color: "var(--tx)" }}
                >
                  {HASHTAG_PACKS[tagCategory].tags}
                </div>
                <button
                  type="button"
                  onClick={handleCopyTags}
                  className="mt-3 w-full h-11 rounded-full text-[13.5px] font-bold transition active:scale-[0.98] cursor-pointer"
                  style={{ background: "var(--s3)" }}
                >
                  {copiedTag ? "Kopyalandı" : "Etiketleri kopyala"}
                </button>
              </div>
            )}
          </div>
        )}

        {/* Başlat */}
        {status !== "done" && (
          <button
            onClick={handleProcess}
            disabled={!canStart}
            className="mt-4 w-full h-14 rounded-full text-[15px] font-extrabold transition active:scale-[0.98] cursor-pointer disabled:cursor-not-allowed"
            style={{
              background: canStart || isWorking ? "var(--accent)" : "var(--s2)",
              color: canStart || isWorking ? "var(--accent-ink)" : "var(--mu)",
              opacity: isWorking ? 0.75 : 1,
              boxShadow: canStart ? "0 12px 26px -12px var(--accent)" : "none",
            }}
          >
            {status === "loading-ffmpeg"
              ? "Hazırlanıyor…"
              : status === "processing"
              ? `İşleniyor ${progress}%`
              : isMax
              ? "MAX özgünleştir"
              : "Özgünleştir"}
          </button>
        )}

        {status === "error" && (
          <p className="mt-3 text-center text-[13px] font-semibold" style={{ color: "#ff9aa8" }}>
            {errorMsg}
          </p>
        )}

        {/* Sonuç */}
        {status === "done" && outputUrl && (
          <div className="rv-in mt-4 space-y-3">
            <div
              className="rounded-3xl p-4 space-y-2 text-[13.5px] font-semibold"
              style={{ background: "var(--s2)" }}
            >
              {["Metadata sıfırlandı", "Encoder imzası silindi", "Ses frekansı değişti"].map(
                (t) => (
                  <div key={t} className="flex items-center gap-2.5">
                    <span
                      className="grid place-items-center w-5 h-5 rounded-full"
                      style={{ background: "var(--soft)", color: "var(--accent)" }}
                    >
                      <Icon name="check" className="w-3 h-3" />
                    </span>
                    {t}
                  </div>
                )
              )}
              <div className="pt-1 tabular-nums" style={muted}>
                {(videoFile.size / (1024 * 1024)).toFixed(2)} MB →{" "}
                <span style={{ color: "var(--tx)" }}>{outputSizeMB} MB</span>
              </div>
            </div>

            <div className="flex gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setStatus("idle");
                  setOutputUrl(null);
                  setProgress(0);
                }}
                className="h-14 px-6 rounded-full text-[14px] font-bold transition active:scale-[0.97] cursor-pointer"
                style={{ background: "var(--s2)" }}
              >
                Tekrar
              </button>
              <a
                href={outputUrl}
                download={outputFilename}
                className="flex-1 h-14 grid place-items-center rounded-full text-[15px] font-extrabold transition active:scale-[0.98]"
                style={{
                  background: "var(--accent)",
                  color: "var(--accent-ink)",
                  boxShadow: "0 12px 26px -12px var(--accent)",
                }}
              >
                Videoyu indir
              </a>
            </div>
          </div>
        )}
      </section>

      <footer className="w-full max-w-md mx-auto text-center pt-5 pb-1 text-[12px]" style={muted}>
        ReVibe • Tüm hakları saklıdır
      </footer>
    </main>
  );
}
