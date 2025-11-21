document.addEventListener("DOMContentLoaded", () => {
  const API_BASE_URL = "http://localhost:3000";

  // ===== DOM REFS =====
  const homeScreen = document.getElementById("homeScreen");
  const quizScreen = document.getElementById("quizScreen");
  const hafalanScreen = document.getElementById("hafalanScreen");

  const materialInput = document.getElementById("materialInput");

  const startQuizBtn = document.getElementById("startQuizBtn");
  const startHafalanBtn = document.getElementById("startHafalanBtn");

  const backFromQuizBtn = document.getElementById("backFromQuizBtn");
  const backFromHafalanBtn = document.getElementById("backFromHafalanBtn");

  const quizTextTitle = document.getElementById("quizTextTitle");
  const quizContent = document.getElementById("quizContent");
  const quizFeedback = document.getElementById("quizFeedback");
  const quizScoreText = document.getElementById("quizScoreText");
  const nextQuestionBtn = document.getElementById("nextQuestionBtn");
  const finishQuizBtn = document.getElementById("finishQuizBtn");

  const hafalanTextTitle = document.getElementById("hafalanTextTitle");
  const hafalanLineLabel = document.getElementById("hafalanLineLabel");
  const hafalanOriginalLine = document.getElementById("hafalanOriginalLine"); // KALIMAT ASLI (pakai clue bertahap)
  const hafalanHiddenLine = document.getElementById("hafalanHiddenLine");     // KALIMAT LENGKAP (saat tekan Tampilkan Kalimat)
  const listenLineBtn = document.getElementById("listenLineBtn");
  const showClueBtn = document.getElementById("showClueBtn");
  const showFullBtn = document.getElementById("showFullBtn");
  const hafalanClueText = document.getElementById("hafalanClueText");
  const prevLineBtn = document.getElementById("prevLineBtn");
  const nextLineBtn = document.getElementById("nextLineBtn");
  const hafalanProgressText = document.getElementById("hafalanProgressText");

  const recordLineBtn = document.getElementById("recordLineBtn");
  const speechResultText = document.getElementById("speechResultText");

  // ===== STATE =====
  let sourceText = "";
  let sourceTitle = "";

  let quizQuestions = [];
  let currentQuestionIndex = 0;
  let correctCount = 0;
  let answeredCurrent = false;

  let hafalanLines = [];
  let currentLineIndex = 0;
  let currentRevealCount = 0; // berapa kata yang sudah ditampilkan di Kalimat Asli

  // ===== UTIL =====
  function setScreen(screenName) {
    homeScreen.classList.remove("active");
    quizScreen.classList.remove("active");
    hafalanScreen.classList.remove("active");

    if (screenName === "home") homeScreen.classList.add("active");
    if (screenName === "quiz") quizScreen.classList.add("active");
    if (screenName === "hafalan") hafalanScreen.classList.add("active");
  }

  function makeTitleFromText(text) {
    const clean = text.replace(/\s+/g, " ").trim();
    const words = clean.split(" ");
    if (words.length <= 6) return clean;
    return words.slice(0, 6).join(" ") + "…";
  }

  function getWords(text) {
    return text
      .toLowerCase()
      .replace(/[^a-z0-9À-ÖØ-öø-ÿ]+/gi, " ")
      .split(/\s+/)
      .filter(Boolean);
  }

  function sanitizeWord(word) {
    return word.replace(/^[^A-Za-z0-9À-ÖØ-öø-ÿ]+|[^A-Za-z0-9À-ÖØ-öø-ÿ]+$/g, "");
  }

  function shuffle(arr) {
    const copy = [...arr];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  function speakText(text) {
    if (!("speechSynthesis" in window)) {
      alert("Browser ini belum mendukung fitur suara.");
      return;
    }
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = "id-ID";
    window.speechSynthesis.speak(u);
  }

  // ===== QUIZ: panggil AI + fallback lokal =====
  async function buildQuizFromText(text) {
    // reset state
    quizQuestions = [];
    currentQuestionIndex = 0;
    correctCount = 0;
    answeredCurrent = false;

    quizTextTitle.textContent = `Teks: ${sourceTitle}`;
    quizFeedback.textContent = "";
    quizScoreText.textContent = "";

    // --- 1. Coba minta soal ke server AI dulu ---
    try {
      const response = await fetch(`${API_BASE_URL}/api/ask`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
      });

      if (response.ok) {
        const data = await response.json();
        if (data && Array.isArray(data.questions) && data.questions.length > 0) {
          quizQuestions = data.questions.map((q) => ({
            question: q.question,
            options: q.options,
            answerIndex: q.answerIndex,
            explanation: q.explanation || "",
            originalWord: "",
          }));

          nextQuestionBtn.disabled = false;
          finishQuizBtn.disabled = false;
          quizFeedback.textContent =
            "Soal berhasil dibuat oleh AI. Selamat menyiksa otakmu sendiri. 😌";
          renderCurrentQuestion();
          return; // sukses pakai AI
        }
        console.warn("Format respon AI tidak sesuai:", data);
      } else {
        const errText = await response.text();
        console.error("Error HTTP dari AI:", errText);
      }
    } catch (err) {
      console.error("Gagal memanggil API AI:", err);
    }

    // --- 2. Kalau AI gagal, pakai generator lokal lama ---
    quizFeedback.textContent =
      "AI lagi ngadat. Kita pakai mode soal otomatis biasa dulu ya.";

    const sentences = text
      .split(/(?<=[.?!])\s+/)
      .map((s) => s.trim())
      .filter((s) => s.length > 0);

    if (sentences.length === 0) {
      quizContent.innerHTML =
        "<p>Teks terlalu pendek untuk dibuat soal. Coba tambah kalimat lagi.</p>";
      nextQuestionBtn.disabled = true;
      finishQuizBtn.disabled = true;
      return;
    }

    const allWords = getWords(text);
    const maxQuestions = Math.min(5, sentences.length);

    for (let i = 0; i < maxQuestions; i++) {
      const sentence = sentences[i];
      const words = sentence.split(/\s+/);

      let bestIndex = -1;
      let bestLen = 0;
      for (let j = 0; j < words.length; j++) {
        const w = sanitizeWord(words[j]);
        if (w.length >= 4 && w.length > bestLen) {
          bestLen = w.length;
          bestIndex = j;
        }
      }
      if (bestIndex === -1) bestIndex = 0;

      const correctRaw = sanitizeWord(words[bestIndex]);
      if (!correctRaw) continue;

      const originalWord = words[bestIndex];
      words[bestIndex] = "____";
      const questionText = words.join(" ");

      const optionsSet = new Set();
      optionsSet.add(correctRaw);

      let safety = 0;
      while (optionsSet.size < 4 && safety < 100) {
        safety++;
        if (allWords.length === 0) break;
        const candidate =
          allWords[Math.floor(Math.random() * allWords.length)];
        if (!candidate) continue;
        if (candidate.toLowerCase() === correctRaw.toLowerCase()) continue;
        if (candidate.length < 3) continue;
        optionsSet.add(candidate);
      }

      const options = shuffle(Array.from(optionsSet));
      const answerIndex = options.findIndex(
        (o) => o.toLowerCase() === correctRaw.toLowerCase()
      );

      quizQuestions.push({
        question: questionText,
        options,
        answerIndex,
        originalWord,
      });
    }

    if (quizQuestions.length === 0) {
      quizContent.innerHTML =
        "<p>Teks ini sulit dijadikan soal otomatis. Coba teks lain yang lebih informatif.</p>";
      nextQuestionBtn.disabled = true;
      finishQuizBtn.disabled = true;
      return;
    }

    nextQuestionBtn.disabled = false;
    finishQuizBtn.disabled = false;
    renderCurrentQuestion();
  }

  // ===== HOME =====
  startQuizBtn.addEventListener("click", async () => {
    const text = materialInput.value.trim();
    if (!text) {
      alert("Tempel dulu teks yang ingin kamu pelajari.");
      return;
    }
    sourceText = text;
    sourceTitle = makeTitleFromText(text);

    quizContent.innerHTML = "<p>Sebentar, lagi minta soal ke AI...</p>";

    await buildQuizFromText(text);
    setScreen("quiz");
  });

  startHafalanBtn.addEventListener("click", () => {
    const text = materialInput.value.trim();
    if (!text) {
      alert("Tempel dulu teks yang ingin kamu hafalkan.");
      return;
    }
    sourceText = text;
    sourceTitle = makeTitleFromText(text);

    prepareHafalan(text);
    setScreen("hafalan");
  });

  backFromQuizBtn.addEventListener("click", () => {
    setScreen("home");
  });

  backFromHafalanBtn.addEventListener("click", () => {
    setScreen("home");
  });

  // ===== RENDER QUIZ =====
  function renderCurrentQuestion() {
    quizFeedback.textContent = "";
    const q = quizQuestions[currentQuestionIndex];
    if (!q) return;

    quizContent.innerHTML = "";

    const wrapper = document.createElement("div");
    wrapper.className = "quiz-question";

    const title = document.createElement("h3");
    title.className = "quiz-question-title";
    title.textContent = `Soal ${
      currentQuestionIndex + 1
    }: Lengkapi kalimat berikut sesuai teks.`;
    wrapper.appendChild(title);

    const qText = document.createElement("p");
    qText.className = "quiz-question-text";
    qText.textContent = q.question;
    wrapper.appendChild(qText);

    const optionsWrap = document.createElement("div");
    optionsWrap.className = "quiz-options";

    q.options.forEach((opt, idx) => {
      const label = document.createElement("label");
      label.className = "quiz-option";

      const input = document.createElement("input");
      input.type = "radio";
      input.name = "quiz-option";
      input.value = idx;

      const span = document.createElement("span");
      span.className = "quiz-option-text";
      span.textContent = opt;

      label.appendChild(input);
      label.appendChild(span);

      optionsWrap.appendChild(label);
    });

    wrapper.appendChild(optionsWrap);
    quizContent.appendChild(wrapper);

    answeredCurrent = false;
  }

  function checkCurrentAnswer() {
    const q = quizQuestions[currentQuestionIndex];
    if (!q) return;

    const options = quizContent.querySelectorAll(".quiz-option");
    let selectedIndex = -1;

    options.forEach((label, idx) => {
      const input = label.querySelector("input");
      if (input && input.checked) selectedIndex = idx;
    });

    if (selectedIndex === -1) {
      quizFeedback.textContent = "Pilih salah satu jawaban dulu.";
      return false;
    }

    if (answeredCurrent) return true;
    answeredCurrent = true;

    options.forEach((label, idx) => {
      label.classList.remove("correct", "wrong-selected");
      if (idx === q.answerIndex) {
        label.classList.add("correct");
      }
      if (idx === selectedIndex && idx !== q.answerIndex) {
        label.classList.add("wrong-selected");
      }
    });

    if (selectedIndex === q.answerIndex) {
      correctCount++;
      quizFeedback.textContent =
        "Mantap! Jawabanmu tepat. Lanjut ke soal berikutnya. 🎉";
    } else {
      quizFeedback.textContent =
        "Belum tepat, tapi wajar. Coba baca lagi bagian ini dan lanjut pelan-pelan. 💪";
    }

    return true;
  }

  nextQuestionBtn.addEventListener("click", () => {
    const ok = checkCurrentAnswer();
    if (!ok) return;

    if (currentQuestionIndex < quizQuestions.length - 1) {
      currentQuestionIndex++;
      renderCurrentQuestion();
    } else {
      quizFeedback.textContent =
        "Ini soal terakhir. Kamu bisa tekan 'Selesai & Lihat Skor'.";
    }
  });

  finishQuizBtn.addEventListener("click", () => {
    const ok = checkCurrentAnswer();
    if (!ok) return;

    const total = quizQuestions.length;
    quizScoreText.textContent = `Skor kamu: ${correctCount} dari ${total} soal.`;

    if (total > 0) {
      const ratio = correctCount / total;
      if (ratio === 1) {
        quizScoreText.textContent +=
          " Keren. Otakmu lagi mode turbo hari ini. 🚀";
      } else if (ratio >= 0.6) {
        quizScoreText.textContent +=
          " Sudah bagus! Sedikit pengulangan lagi bakal makin nempel. 🙌";
      } else {
        quizScoreText.textContent +=
          " Santai. Ini tanda kamu benar-benar belajar, bukan menebak. 😉";
      }
    }
  });

  // ===== HAFALAN =====
  function prepareHafalan(text) {
    hafalanTextTitle.textContent = `Teks: ${sourceTitle}`;
    hafalanClueText.textContent = "";
    speechResultText.textContent = "";

    let lines = text
      .split(/\n+/)
      .map((l) => l.trim())
      .filter((l) => l.length > 0);

    if (lines.length <= 1) {
      lines = text
        .split(/(?<=[.?!])\s+/)
        .map((l) => l.trim())
        .filter((l) => l.length > 0);
    }

    if (lines.length === 0) {
      hafalanLineLabel.textContent =
        "Teks terlalu pendek untuk latihan hafalan.";
      hafalanOriginalLine.textContent = "";
      hafalanHiddenLine.textContent = "";
      hafalanProgressText.textContent = "";
      prevLineBtn.disabled = true;
      nextLineBtn.disabled = true;
      return;
    }

    hafalanLines = lines;
    currentLineIndex = 0;
    updateHafalanView();
  }

  function renderKalimatAsliWithReveal() {
    const line = hafalanLines[currentLineIndex] || "";
    const words = line.split(/\s+/).filter(Boolean);

    if (words.length === 0) {
      hafalanOriginalLine.textContent = "";
      return;
    }

    if (currentRevealCount <= 0) {
      currentRevealCount = Math.min(3, words.length);
    }

    if (currentRevealCount > words.length) {
      currentRevealCount = words.length;
    }

    const shown = words.slice(0, currentRevealCount).join(" ");
    const withDots = currentRevealCount < words.length ? shown + "…" : shown;

    hafalanOriginalLine.textContent = withDots;
  }

  function updateHafalanView() {
    const total = hafalanLines.length;

    hafalanLineLabel.textContent = `Baris ${currentLineIndex + 1} dari ${total}`;

    currentRevealCount = 3;
    renderKalimatAsliWithReveal();

    hafalanHiddenLine.textContent =
      "(Kalimat lengkap akan muncul jika kamu menekan 'Tampilkan Kalimat'.)";

    hafalanClueText.textContent = "";
    speechResultText.textContent = "";

    hafalanProgressText.textContent = `Progres: ${
      currentLineIndex + 1
    } / ${total} baris`;

    prevLineBtn.disabled = currentLineIndex === 0;
    nextLineBtn.disabled = currentLineIndex === total - 1;
  }

  listenLineBtn.addEventListener("click", () => {
    const line = hafalanLines[currentLineIndex] || "";
    speakText(line);
  });

  showClueBtn.addEventListener("click", () => {
    const line = hafalanLines[currentLineIndex] || "";
    const words = line.split(/\s+/).filter(Boolean);
    if (words.length === 0) return;

    if (currentRevealCount >= words.length) {
      renderKalimatAsliWithReveal();
      return;
    }

    currentRevealCount = Math.min(currentRevealCount + 3, words.length);
    renderKalimatAsliWithReveal();
  });

  showFullBtn.addEventListener("click", () => {
    const line = hafalanLines[currentLineIndex] || "";
    hafalanHiddenLine.textContent = line;
  });

  prevLineBtn.addEventListener("click", () => {
    if (currentLineIndex > 0) {
      currentLineIndex--;
      updateHafalanView();
    }
  });

  nextLineBtn.addEventListener("click", () => {
    if (currentLineIndex < hafalanLines.length - 1) {
      currentLineIndex++;
      updateHafalanView();
    }
  });

  // ===== MIC / SPEECH RECOGNITION =====
  const SpeechRecognition =
    window.SpeechRecognition || window.webkitSpeechRecognition;
  let recognition = null;

  if (SpeechRecognition) {
    recognition = new SpeechRecognition();
    recognition.lang = "id-ID";
    recognition.continuous = false;
    recognition.interimResults = false;

    recordLineBtn.addEventListener("click", () => {
      if (!hafalanLines.length) {
        alert("Mulai mode hafalan dulu sebelum merekam.");
        return;
      }
      speechResultText.textContent =
        "Mendengarkan... silakan ucapkan kalimatnya.";
      recognition.start();
    });

    recognition.onresult = (event) => {
      const transcript = event.results[0][0].transcript;
      const original = hafalanLines[currentLineIndex] || "";

      speechResultText.textContent = `Kamu mengucapkan: "${transcript}"\n`;

      const sim = similarityRatio(
        transcript.toLowerCase(),
        original.toLowerCase()
      );

      let msg = "";
      if (sim > 0.85) {
        msg = "Hampir sama persis! Hafalanmu sudah kuat. ✅";
      } else if (sim > 0.6) {
        msg =
          "Cukup mirip, tapi masih ada bagian yang meleset. Boleh diulang sekali lagi. 🙂";
      } else {
        msg =
          "Masih jauh dari teks aslinya. Coba fokus lagi dan ulangi pelan-pelan. 💪";
      }

      speechResultText.textContent += `Kemiripan: ${(sim * 100).toFixed(
        0
      )}%. ${msg}`;
    };

    recognition.onerror = () => {
      speechResultText.textContent =
        "Gagal menangkap suara. Coba ulangi lagi di tempat yang lebih tenang.";
    };
  } else {
    recordLineBtn.addEventListener("click", () => {
      alert(
        "Browser ini belum mendukung rekam suara (SpeechRecognition). Coba gunakan Chrome desktop."
      );
    });
  }

  function similarityRatio(a, b) {
    if (!a || !b) return 0;
    const arrA = a.split(/\s+/);
    const arrB = b.split(/\s+/);

    const setA = new Set(arrA);
    const setB = new Set(arrB);

    let match = 0;
    setA.forEach((word) => {
      if (setB.has(word)) match++;
    });

    const maxLen = Math.max(setA.size, setB.size) || 1;
    return match / maxLen;
  }
});
