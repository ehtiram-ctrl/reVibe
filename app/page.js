"use client";

import { useState, useRef, useEffect } from "react";
import { FFmpeg } from "@ffmpeg/ffmpeg";
import { fetchFile, toBlobURL } from "@ffmpeg/util";

function MatrixRainOverlay({ isMax }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");

    canvas.width = canvas.offsetWidth;
    canvas.height = canvas.offsetHeight;

    const chars = "01アイウエオカキクケコABCDEF9876543210#$@";
    const fontSize = 13;
    const columns = Math.floor(canvas.width / fontSize);
    const drops = Array(columns).fill(1);

    const interval = setInterval(() => {
      ctx.fillStyle = isMax ? "rgba(18, 2, 4, 0.18)" : "rgba(0, 15, 8, 0.18)";
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      ctx.fillStyle = isMax ? "#ef4444" : "#10b981";
      ctx.font = `${fontSize}px monospace`;

      for (let i = 0; i < drops.length; i++) {
        const text = chars[Math.floor(Math.random() * chars.length)];
        ctx.fillText(text, i * fontSize, drops[i] * fontSize);

        if (drops[i] * fontSize > canvas.height && Math.random() > 0.96) {
          drops[i] = 0;
        }
        drops[i]++;
      }
    }, 45);

    return () => clearInterval(interval);
  }, [isMax]);

  return (
    <canvas
      ref={canvasRef}
      className="absolute inset-0 w-full h-full pointer-events-none opacity-80 mix-blend-screen"
    />
  );
}

const LOG_STEPS = [
  "METADATA_STRIP → OK",
  "ENCODER_SIG → WIPED",
  "HASH_SIGNATURE → RESET",
  "FRAME_MATRIX → SHIFTED",
  "AUDIO_PITCH → MODIFIED",
  "BEAT_SYNC → CALIBRATED",
];

const HASHTAG_PACKS = {
  futbol: {
    label: "⚽ Futbol",
    tags: "#futboledit #keşfet #football #edit #tiktokfutbol #fyp #viral #skills #gol #içeriküretici",
  },
  araba: {
    label: "🏎️ Araba",
    tags: "#arabaedit #bmw #caredit #keşfet #phonk #nightdrive #fyp #drift #modifiye #viral",
  },
  edit: {
    label: "🎬 Edit / CapCut",
    tags: "#capcutedit #edit #keşfet #tiktokizlenme #alightmotion #fyp #viral #edits #keşfetteyiz",
  },
  genel: {
    label: "🔥 Genel Keşfet",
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

  const drawerOriginClass =
    activeDrawer === "filters"
      ? "origin-top-left"
      : activeDrawer === "audio"
      ? "origin-top"
      : "origin-top-right";

  return (
    <main className="min-h-screen bg-[#060908] text-zinc-100 flex flex-col justify-between p-4 sm:p-6 relative overflow-hidden">
      {/* Apple Spring Pop-Out Animasiyası */}
      <style jsx global>{`
        @keyframes macPopOut {
          0% {
            opacity: 0;
            transform: scale(0.84) translateY(-8px);
          }
          100% {
            opacity: 1;
            transform: scale(1) translateY(0);
          }
        }
        .animate-mac-pop {
          animation: macPopOut 0.34s cubic-bezier(0.34, 1.56, 0.64, 1) forwards;
        }
      `}</style>

      <div
        className={`absolute top-[-15%] left-1/2 -translate-x-1/2 w-[520px] h-[320px] blur-[130px] rounded-full pointer-events-none transition-colors duration-500 ${
          isMax ? "bg-red-500/15" : "bg-emerald-500/10"
        }`}
      />

      {/* Minimalist Üst Bar */}
      <header className="w-full max-w-md mx-auto flex items-center justify-between pt-1 pb-4 relative z-10">
        <div className="flex items-center gap-2">
          <svg
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 64 64"
            className="w-7 h-7 rounded-lg shadow-md shadow-emerald-500/20 shrink-0"
          >
            <defs>
              <linearGradient
                id="revibeTopGrad"
                x1="0%"
                y1="0%"
                x2="100%"
                y2="100%"
              >
                <stop offset="0%" stopColor="#34d399" />
                <stop offset="100%" stopColor="#0d9488" />
              </linearGradient>
            </defs>
            <rect width="64" height="64" rx="16" fill="url(#revibeTopGrad)" />
            <path
              d="M21 45V19h13.5c5.2 0 8.5 3 8.5 7.6 0 3.6-2.1 6.3-5.4 7.1L44 45h-6.6l-5.6-10.4H27V45h-6zm6-15h7c2.1 0 3.3-1.1 3.3-2.9 0-1.8-1.2-2.9-3.3-2.9h-7V30z"
              fill="#060908"
            />
            <path
              d="M47 17l3.5 3.5-3.5 3.5"
              fill="none"
              stroke="#060908"
              strokeWidth="2.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          <span className="text-lg font-extrabold tracking-tight bg-gradient-to-r from-white via-zinc-200 to-emerald-400 bg-clip-text text-transparent">
            ReVibe
          </span>
        </div>

        <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-zinc-900/90 border border-zinc-800 text-[11px] text-zinc-400">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
          <span>100% Gizli • Tarayıcıda İşlenir</span>
        </div>
      </header>

      {/* Ana Kart */}
      <div
        className={`w-full max-w-md mx-auto bg-zinc-900/80 backdrop-blur-xl border rounded-3xl p-5 sm:p-6 relative z-10 my-auto transition-all duration-300 ${
          isMax
            ? "border-red-500/30 shadow-[0_0_50px_rgba(239,68,68,0.1)]"
            : "border-zinc-800/90 shadow-[0_0_50px_rgba(16,185,129,0.07)]"
        }`}
      >
        {/* Video Alanı */}
        {!previewUrl ? (
          <label className="flex flex-col items-center justify-center w-full h-48 border-2 border-dashed border-zinc-700/80 hover:border-emerald-500/70 rounded-2xl cursor-pointer bg-zinc-950/60 transition group mb-5">
            <div className="w-11 h-11 rounded-full bg-zinc-900 border border-zinc-800 group-hover:border-emerald-500/40 flex items-center justify-center mb-2.5 transition">
              <span className="text-emerald-400 text-lg">↑</span>
            </div>
            <p className="text-sm font-semibold text-zinc-200">Video Seç</p>
            <input
              type="file"
              accept="video/mp4,video/*"
              className="hidden"
              onChange={(e) => handleFileChange(e.target.files?.[0])}
            />
          </label>
        ) : (
          <div className="relative w-full h-64 sm:h-72 rounded-2xl overflow-hidden bg-black border border-zinc-800 mb-5 flex items-center justify-center select-none">
            {status === "done" && outputUrl ? (
              <div
                onClick={syncPlayPause}
                className="relative w-full h-full cursor-pointer group"
                title="Oynat / Duraklat"
              >
                <video
                  ref={afterVideoRef}
                  src={outputUrl}
                  loop
                  playsInline
                  autoPlay
                  muted
                  className="absolute inset-0 w-full h-full object-contain bg-black"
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
                    className="w-full h-full object-contain bg-black"
                  />
                </div>

                <div
                  className="absolute top-0 bottom-0 w-0.5 bg-emerald-400 shadow-[0_0_12px_rgba(16,185,129,0.9)] pointer-events-none"
                  style={{ left: `${sliderPos}%` }}
                >
                  <div className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-7 h-7 rounded-full bg-zinc-950 border-2 border-emerald-400 flex items-center justify-center text-[10px] text-emerald-400 font-bold shadow-lg">
                    ⇄
                  </div>
                </div>

                <span className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded-md bg-zinc-950/80 text-[10px] font-medium text-zinc-300 border border-zinc-800 pointer-events-none">
                  Önce
                </span>
                <span className="absolute top-2.5 right-2.5 px-2 py-0.5 rounded-md bg-emerald-500/20 text-[10px] font-semibold text-emerald-300 border border-emerald-500/30 pointer-events-none">
                  ReVibe
                </span>

                <input
                  type="range"
                  min={0}
                  max={100}
                  value={sliderPos}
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
                      ? "opacity-35 blur-[2px] scale-[1.01]"
                      : `opacity-80 ${flipHorizontal ? "-scale-x-100" : ""}`
                  }`}
                />

                {isWorking && (
                  <div
                    className={`absolute bottom-0 left-0 right-0 border-t-2 transition-all duration-300 ease-out ${
                      isMax
                        ? "bg-gradient-to-t from-red-600/55 via-red-500/35 to-red-400/20 border-red-400 shadow-[0_-8px_25px_rgba(239,68,68,0.5)]"
                        : "bg-gradient-to-t from-emerald-600/55 via-emerald-500/35 to-emerald-400/20 border-emerald-400 shadow-[0_-8px_25px_rgba(16,185,129,0.5)]"
                    }`}
                    style={{ height: `${progress}%` }}
                  />
                )}

                {isWorking && <MatrixRainOverlay isMax={isMax} />}

                {isWorking && (
                  <div className="absolute inset-0 flex items-center justify-center z-20 pointer-events-none">
                    <div
                      className={`px-5 py-3 rounded-2xl bg-zinc-950/85 backdrop-blur-md border text-center shadow-xl min-w-[180px] ${
                        isMax ? "border-red-500/40" : "border-emerald-500/40"
                      }`}
                    >
                      <div
                        className={`text-2xl font-mono font-bold ${
                          isMax ? "text-red-400" : "text-emerald-400"
                        }`}
                      >
                        {status === "loading-ffmpeg" ? "..." : `${progress}%`}
                      </div>
                      <div
                        className={`text-[10px] font-mono mt-1 tracking-wider ${
                          isMax ? "text-red-300/80" : "text-emerald-300/80"
                        }`}
                      >
                        {status === "loading-ffmpeg"
                          ? "ENGINE_BOOT..."
                          : LOG_STEPS[logIndex]}
                      </div>
                    </div>
                  </div>
                )}

                {!isWorking && (
                  <label className="absolute top-3 right-3 px-3 py-1.5 rounded-xl bg-zinc-950/80 hover:bg-zinc-900 border border-zinc-700 text-xs text-zinc-300 cursor-pointer backdrop-blur-md transition">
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

        {/* Seviye Seçimi (4 Düymə: Hafif, Orta, Güçlü, MAX) */}
        <div className="grid grid-cols-4 gap-1.5 mb-2.5">
          {[
            { id: "light", title: "Hafif", desc: "Doğal" },
            { id: "medium", title: "Orta", desc: "Önerilen" },
            { id: "deep", title: "Güçlü", desc: "Yüksek" },
            { id: "max", title: "MAX", desc: "Ekstrem" },
          ].map((item) => {
            const active = mode === item.id;
            const isMaxBtn = item.id === "max";

            let btnStyle =
              "border-zinc-800 bg-zinc-950/60 text-zinc-400 hover:border-zinc-700";

            if (active && isMaxBtn) {
              btnStyle =
                "border-red-500 bg-red-500/15 text-red-100 shadow-[0_0_22px_rgba(239,68,68,0.28)]";
            } else if (active) {
              btnStyle =
                "border-emerald-500 bg-emerald-500/10 text-white shadow-[0_0_20px_rgba(16,185,129,0.12)]";
            } else if (isMaxBtn) {
              btnStyle =
                "border-red-950/80 bg-zinc-950/60 text-red-400/80 hover:border-red-500/50";
            }

            return (
              <button
                key={item.id}
                type="button"
                disabled={isWorking}
                onClick={() => setMode(item.id)}
                className={`py-2.5 px-1.5 rounded-xl border text-center transition cursor-pointer disabled:opacity-50 ${btnStyle}`}
              >
                <div className="text-xs sm:text-sm font-bold tracking-tight">
                  {item.title}
                </div>
                <div
                  className={`text-[10px] mt-0.5 ${
                    active && isMaxBtn ? "text-red-300" : "opacity-70"
                  }`}
                >
                  {item.desc}
                </div>
              </button>
            );
          })}
        </div>

        {/* Ekstra Hızlı Seçenekler (Ayna & 60 FPS) */}
        <div className="grid grid-cols-2 gap-2 mb-2.5">
          <button
            type="button"
            disabled={isWorking}
            onClick={() => setFlipHorizontal((v) => !v)}
            className={`py-2 px-3 rounded-xl border text-xs font-medium flex items-center justify-center gap-1.5 transition cursor-pointer disabled:opacity-50 ${
              flipHorizontal
                ? "border-emerald-500/70 bg-emerald-500/10 text-emerald-300"
                : "border-zinc-800/90 bg-zinc-950/50 text-zinc-400 hover:border-zinc-700"
            }`}
          >
            <span>⇄</span>
            <span>Ayna (Flip)</span>
          </button>

          <button
            type="button"
            disabled={isWorking}
            onClick={() => setSmoothFps((v) => !v)}
            className={`py-2 px-3 rounded-xl border text-xs font-medium flex items-center justify-center gap-1.5 transition cursor-pointer disabled:opacity-50 ${
              smoothFps
                ? "border-emerald-500/70 bg-emerald-500/10 text-emerald-300"
                : "border-zinc-800/90 bg-zinc-950/50 text-zinc-400 hover:border-zinc-700"
            }`}
          >
            <span>⚡</span>
            <span>60 FPS Lock</span>
          </button>
        </div>

        {/* Apple Dock Üslubunda 3 Yan-Yana Bölmə Düyməsi */}
        <div className="grid grid-cols-3 gap-1.5 mb-3">
          <button
            type="button"
            disabled={isWorking}
            onClick={() => toggleDrawer("filters")}
            className={`relative py-2 px-2 rounded-xl border text-[11px] font-semibold flex items-center justify-center gap-1.5 transition-all duration-200 cursor-pointer disabled:opacity-50 ${
              activeDrawer === "filters"
                ? "bg-white/15 border-white/30 text-white scale-[1.03] shadow-lg"
                : hasActiveFilters
                ? "bg-emerald-500/10 border-emerald-500/40 text-emerald-300"
                : "bg-zinc-950/60 border-zinc-800/90 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200"
            }`}
          >
            <span>🎨</span>
            <span>Filtreler</span>
            {hasActiveFilters && (
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
            )}
          </button>

          <button
            type="button"
            disabled={isWorking}
            onClick={() => toggleDrawer("audio")}
            className={`relative py-2 px-2 rounded-xl border text-[11px] font-semibold flex items-center justify-center gap-1.5 transition-all duration-200 cursor-pointer disabled:opacity-50 ${
              activeDrawer === "audio"
                ? "bg-white/15 border-white/30 text-white scale-[1.03] shadow-lg"
                : hasActiveAudio
                ? "bg-emerald-500/10 border-emerald-500/40 text-emerald-300"
                : "bg-zinc-950/60 border-zinc-800/90 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200"
            }`}
          >
            <span>🔊</span>
            <span>Ses & Hız</span>
            {hasActiveAudio && (
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
            )}
          </button>

          <button
            type="button"
            disabled={isWorking}
            onClick={() => toggleDrawer("tags")}
            className={`relative py-2 px-2 rounded-xl border text-[11px] font-semibold flex items-center justify-center gap-1.5 transition-all duration-200 cursor-pointer disabled:opacity-50 ${
              activeDrawer === "tags"
                ? "bg-white/15 border-white/30 text-white scale-[1.03] shadow-lg"
                : "bg-zinc-950/60 border-zinc-800/90 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200"
            }`}
          >
            <span>#️⃣</span>
            <span>Etiketler</span>
          </button>
        </div>

        {/* Apple Glassmorphism (Buzlu Şüşə) Açılan Bölmə */}
        {activeDrawer && !isWorking && (
          <div
            key={activeDrawer}
            className={`animate-mac-pop ${drawerOriginClass} mb-4 p-3.5 rounded-2xl bg-zinc-900/65 backdrop-blur-2xl backdrop-saturate-150 border border-white/15 ring-1 ring-inset ring-white/10 shadow-[0_20px_50px_rgba(0,0,0,0.65)]`}
          >
            {/* 1. FİLTRELER & FORMAT */}
            {activeDrawer === "filters" && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-zinc-300 tracking-wide">
                    Renk Paketi (LUT)
                  </span>
                  <button
                    type="button"
                    onClick={() => setActiveDrawer(null)}
                    className="text-[11px] text-zinc-400 hover:text-white px-1.5 cursor-pointer"
                  >
                    ✕
                  </button>
                </div>

                <div className="grid grid-cols-4 gap-1.5">
                  {[
                    { id: "none", label: "Normal" },
                    { id: "hdr", label: "4K HDR" },
                    { id: "moody", label: "Dark" },
                    { id: "cinema", label: "Cinema" },
                  ].map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => setColorPreset(preset.id)}
                      className={`py-1.5 px-2 rounded-lg text-[11px] font-medium border transition cursor-pointer ${
                        colorPreset === preset.id
                          ? "bg-emerald-500/20 border-emerald-400/60 text-emerald-200 shadow-sm"
                          : "bg-white/5 border-white/10 text-zinc-300 hover:bg-white/10"
                      }`}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>

                <div className="pt-1 border-t border-white/10 flex items-center justify-between">
                  <div>
                    <div className="text-xs font-medium text-zinc-200">
                      9:16 Blur Arka Plan
                    </div>
                    <div className="text-[10px] text-zinc-400">
                      Yatay videoları TikTok/Reels formatına uyarlar
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setBlurBg916((v) => !v)}
                    className={`w-11 h-6 rounded-full transition-colors p-0.5 cursor-pointer ${
                      blurBg916 ? "bg-emerald-500" : "bg-white/15"
                    }`}
                  >
                    <div
                      className={`w-5 h-5 rounded-full bg-white shadow transition-transform ${
                        blurBg916 ? "translate-x-5" : "translate-x-0"
                      }`}
                    />
                  </button>
                </div>
              </div>
            )}

            {/* 2. SES & HIZ */}
            {activeDrawer === "audio" && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-zinc-300 tracking-wide">
                    Ses & Video Hızı
                  </span>
                  <button
                    type="button"
                    onClick={() => setActiveDrawer(null)}
                    className="text-[11px] text-zinc-400 hover:text-white px-1.5 cursor-pointer"
                  >
                    ✕
                  </button>
                </div>

                {/* Beat-Sync Auto Edit */}
                <button
                  type="button"
                  onClick={() => setBeatSync((v) => !v)}
                  className={`w-full py-2.5 px-3 rounded-xl border text-xs font-bold flex items-center justify-between transition cursor-pointer ${
                    beatSync
                      ? "bg-gradient-to-r from-emerald-500/25 to-teal-500/20 border-emerald-400/70 text-emerald-200 shadow-[0_0_20px_rgba(16,185,129,0.2)]"
                      : "bg-white/5 border-white/10 text-zinc-200 hover:bg-white/10"
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <span>⚡</span>
                    <div className="text-left">
                      <div>Beat-Sync Auto Edit</div>
                      <div className="text-[10px] font-normal text-zinc-400">
                        Müziğin bass vuruşlarına otomatik flash atar
                      </div>
                    </div>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-md text-[10px] font-semibold ${
                      beatSync
                        ? "bg-emerald-500 text-zinc-950"
                        : "bg-white/10 text-zinc-400"
                    }`}
                  >
                    {beatSync ? "AKTİF" : "KAPALI"}
                  </span>
                </button>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setBassBoost((v) => !v)}
                    className={`py-2 px-2.5 rounded-xl border text-xs font-medium flex items-center justify-between transition cursor-pointer ${
                      bassBoost
                        ? "bg-emerald-500/20 border-emerald-400/60 text-emerald-200"
                        : "bg-white/5 border-white/10 text-zinc-300 hover:bg-white/10"
                    }`}
                  >
                    <span>🔊 Bass Boost</span>
                    <span className="text-[10px] opacity-80">
                      {bassBoost ? "Açık" : "Kapalı"}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setAudioDenoise((v) => !v)}
                    className={`py-2 px-2.5 rounded-xl border text-xs font-medium flex items-center justify-between transition cursor-pointer ${
                      audioDenoise
                        ? "bg-emerald-500/20 border-emerald-400/60 text-emerald-200"
                        : "bg-white/5 border-white/10 text-zinc-300 hover:bg-white/10"
                    }`}
                  >
                    <span>🎙️ Gürültü Sil</span>
                    <span className="text-[10px] opacity-80">
                      {audioDenoise ? "Açık" : "Kapalı"}
                    </span>
                  </button>
                </div>

                <div className="pt-1 border-t border-white/10">
                  <div className="text-[11px] text-zinc-400 mb-1.5">
                    Oynatma Hızı
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {[
                      { val: 0.85, label: "0.85x (Yavaş)" },
                      { val: 1, label: "1.0x (Normal)" },
                      { val: 1.15, label: "1.15x (Hızlı)" },
                    ].map((sp) => (
                      <button
                        key={sp.val}
                        type="button"
                        onClick={() => setSpeedMultiplier(sp.val)}
                        className={`py-1.5 px-2 rounded-lg text-[11px] font-medium border transition cursor-pointer ${
                          speedMultiplier === sp.val
                            ? "bg-emerald-500/20 border-emerald-400/60 text-emerald-200"
                            : "bg-white/5 border-white/10 text-zinc-300 hover:bg-white/10"
                        }`}
                      >
                        {sp.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* 3. HAZIR KEŞFET ETİKETLERİ */}
            {activeDrawer === "tags" && (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-zinc-300 tracking-wide">
                    Keşfet Hashtag Üretici
                  </span>
                  <button
                    type="button"
                    onClick={() => setActiveDrawer(null)}
                    className="text-[11px] text-zinc-400 hover:text-white px-1.5 cursor-pointer"
                  >
                    ✕
                  </button>
                </div>

                <div className="grid grid-cols-4 gap-1">
                  {Object.entries(HASHTAG_PACKS).map(([key, item]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setTagCategory(key)}
                      className={`py-1 px-1.5 rounded-lg text-[10px] font-medium border transition cursor-pointer ${
                        tagCategory === key
                          ? "bg-emerald-500/20 border-emerald-400/60 text-emerald-200"
                          : "bg-white/5 border-white/10 text-zinc-300 hover:bg-white/10"
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>

                <div className="p-2.5 rounded-xl bg-black/40 border border-white/10 text-[11px] text-zinc-300 leading-relaxed select-all">
                  {HASHTAG_PACKS[tagCategory].tags}
                </div>

                <button
                  type="button"
                  onClick={handleCopyTags}
                  className="w-full py-2 rounded-xl bg-white/15 hover:bg-white/20 border border-white/20 text-xs font-semibold text-white transition cursor-pointer"
                >
                  {copiedTag ? "✓ Kopyalandı!" : "Etiketleri Kopyala"}
                </button>
              </div>
            )}
          </div>
        )}

        {/* Başlat Butonu */}
        {status !== "done" && (
          <button
            onClick={handleProcess}
            disabled={!videoFile || isWorking}
            className={`w-full py-3.5 rounded-xl disabled:from-zinc-800 disabled:to-zinc-800 disabled:text-zinc-500 font-bold transition shadow-lg disabled:shadow-none cursor-pointer ${
              isMax
                ? "bg-gradient-to-r from-red-600 to-rose-500 hover:from-red-500 hover:to-rose-400 text-white shadow-red-500/25"
                : "bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 text-zinc-950 shadow-emerald-500/20"
            }`}
          >
            {status === "loading-ffmpeg"
              ? "Hazırlanıyor..."
              : status === "processing"
              ? `İşleniyor... ${progress}%`
              : isMax
              ? "MAX Özgünleştir"
              : "Özgünleştir"}
          </button>
        )}

        {/* Hata Mesajı */}
        {status === "error" && (
          <p className="text-red-400 text-xs text-center mt-4">{errorMsg}</p>
        )}

        {/* Sonuç ve İndirme */}
        {status === "done" && outputUrl && (
          <div className="space-y-3.5">
            <div className="p-3 rounded-2xl bg-emerald-500/5 border border-emerald-500/20 grid grid-cols-2 gap-2 text-xs">
              <div className="text-emerald-400 flex items-center gap-1.5">
                <span>✓</span> Metadata sıfırlandı
              </div>
              <div className="text-emerald-400 flex items-center gap-1.5">
                <span>✓</span> Encoder imzası silindi
              </div>
              <div className="text-emerald-400 flex items-center gap-1.5">
                <span>✓</span> Ses frekansı değişti
              </div>
              <div className="text-zinc-300 font-mono">
                {(videoFile.size / (1024 * 1024)).toFixed(2)} MB →{" "}
                <span className="text-emerald-400 font-bold">{outputSizeMB} MB</span>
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
                className="px-4 py-3.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-sm font-semibold transition cursor-pointer"
              >
                Tekrar
              </button>
              <a
                href={outputUrl}
                download={outputFilename}
                className="flex-1 py-3.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 text-zinc-950 text-center font-bold transition shadow-lg shadow-emerald-500/20"
              >
                Videoyu İndir
              </a>
            </div>
          </div>
        )}
      </div>

      {/* Minimalist Alt İmza */}
      <footer className="w-full max-w-md mx-auto text-center pt-4 pb-1 text-[11px] text-zinc-600 relative z-10">
        ReVibe • Tüm hakları saklıdır
      </footer>
    </main>
  );
}
